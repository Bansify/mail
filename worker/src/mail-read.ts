// =============================================================================
// Mail reads: the folder list, one message, and the ETag used for 304s.
//
// Every query filters on `username` from the VERIFIED session, so one user can
// never see another user's rows.
//
// Listing also carries the server-side search the native clients need:
//
//   folder     inbox | starred | sent | drafts | trash | all
//              `all` = inbox + sent + drafts (never Trash), and it is what you
//              get when `q` or a filter is present and no folder was named.
//   q          1..200 chars, case-insensitive over subject, from, to, snippet
//   unread     1/true   -> is_read = 0
//   starred    1/true   -> is_starred = 1
//   hasAttachment 1/true -> attachments is not the empty list
//   limit, before      unchanged (1..100, ISO cursor)
//
// Filters combine with AND, and every one of them is applied inside the same
// `to_username = ?` scope, so search can never reach into another mailbox.
// =============================================================================

import { type Db, type DbParam } from './db';
import { HttpError } from './http';
import {
  type Folder,
  type MailRow,
  type MessageDto,
  parseFolder,
  parseId,
  toDto,
  toDetailDto,
  LIST_COLUMNS,
  DETAIL_COLUMNS,
} from './mail-types';

// ---------------------------------------------------------------------------
// Query parsing
// ---------------------------------------------------------------------------

/** `all` is a view, not a stored folder: it spans inbox + sent + drafts + archive. */
export type ListFolder = Folder | 'all';

export interface ListOptions {
  folder: ListFolder;
  limit: number;
  before: string | null;
  beforeId: string | null;
  /** Trimmed search text, or null when this is a plain folder listing. */
  q: string | null;
  from: string | null;
  to: string | null;
  subject: string | null;
  threadId: string | null;
  unread: boolean;
  starred: boolean;
  hasAttachment: boolean;
}

export const MAX_QUERY_CHARS = 200;

/** `1`/`true` = on, `0`/`false`/absent = off, anything else is a client bug. */
function parseFlag(raw: string | null, name: string): boolean {
  if (raw === null || raw === '') return false;
  const value = raw.trim().toLowerCase();
  if (value === '1' || value === 'true') return true;
  if (value === '0' || value === 'false') return false;
  throw new HttpError(400, 'bad_filter', `${name} must be 1, true, 0 or false.`);
}

function parseQuery(raw: string | null): string | null {
  if (raw === null) return null;
  const q = raw.trim();
  if (q === '') return null;
  if (q.length > MAX_QUERY_CHARS) {
    throw new HttpError(400, 'bad_query', `q must be at most ${MAX_QUERY_CHARS} characters.`);
  }
  return q;
}

export function parseListOptions(url: URL): ListOptions {
  const params = url.searchParams;
  const q = parseQuery(params.get('q'));
  const from = parseQuery(params.get('from'));
  const to = parseQuery(params.get('to'));
  const subject = parseQuery(params.get('subject'));
  const threadId = parseQuery(params.get('threadId'));
  const unread = parseFlag(params.get('unread'), 'unread');
  const starred = parseFlag(params.get('starred'), 'starred');
  const hasAttachment = parseFlag(params.get('hasAttachment'), 'hasAttachment');

  const rawFolder = (params.get('folder') ?? '').trim();
  const hasAnyFilter = Boolean(q || from || to || subject || threadId || unread || starred || hasAttachment);
  const folder: ListFolder =
    rawFolder === 'all'
      ? 'all'
      : rawFolder !== ''
        ? parseFolder(rawFolder)
        : hasAnyFilter
          ? 'all'
          : 'inbox';

  const rawLimit = Number.parseInt(params.get('limit') || '50', 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;
  const rawBefore = params.get('before');
  let before: string | null = null;
  let beforeId: string | null = null;
  if (rawBefore !== null && rawBefore !== '') {
    const sep = rawBefore.indexOf('|');
    const isoPart = sep === -1 ? rawBefore : rawBefore.slice(0, sep);
    const idPart = sep === -1 ? null : rawBefore.slice(sep + 1);
    if (Number.isNaN(Date.parse(isoPart))) {
      throw new HttpError(400, 'bad_before', 'before must be an ISO date.');
    }
    before = new Date(isoPart).toISOString();
    if (idPart) beforeId = parseId(idPart);
  }
  return { folder, limit, before, beforeId, q, from, to, subject, threadId, unread, starred, hasAttachment };
}

function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

// ---------------------------------------------------------------------------
// Scoped queries
// ---------------------------------------------------------------------------

export async function listMessages(db: Db, username: string, opts: ListOptions): Promise<MessageDto[]> {
  const params: DbParam[] = [username];
  let sql = `SELECT ${LIST_COLUMNS}
               FROM mail_messages m
               LEFT JOIN mail_meta mm ON mm.message_id = m.id
              WHERE m.to_username = ?`;

  if (opts.folder === 'starred') {
    sql += ` AND m.is_starred = 1 AND m.folder IN ('inbox', 'sent', 'archive')`;
  } else if (opts.folder === 'spam') {
    sql += ` AND m.folder = 'trash' AND COALESCE(mm.is_spam, 0) = 1`;
  } else if (opts.folder === 'trash') {
    sql += ` AND m.folder = 'trash' AND COALESCE(mm.is_spam, 0) = 0`;
  } else if (opts.folder === 'all') {
    sql += ` AND m.folder IN ('inbox', 'sent', 'drafts', 'archive')`;
  } else {
    sql += ' AND m.folder = ?';
    params.push(opts.folder);
  }

  if (opts.q) {
    const pattern = likePattern(opts.q);
    const likes = ['m.subject', 'm.from_email', 'm.from_name', 'm.to_email', 'm.cc_emails', 'm.snippet']
      .map((column) => `${column} LIKE ? ESCAPE '\\'`)
      .join(' OR ');
    sql += ` AND (${likes})`;
    params.push(pattern, pattern, pattern, pattern, pattern, pattern);
  }
  if (opts.from) {
    const pat = likePattern(opts.from);
    sql += " AND (m.from_email LIKE ? ESCAPE '\\' OR m.from_name LIKE ? ESCAPE '\\')";
    params.push(pat, pat);
  }
  if (opts.to) {
    const pat = likePattern(opts.to);
    sql += " AND (m.to_email LIKE ? ESCAPE '\\' OR m.cc_emails LIKE ? ESCAPE '\\')";
    params.push(pat, pat);
  }
  if (opts.subject) {
    sql += " AND m.subject LIKE ? ESCAPE '\\'";
    params.push(likePattern(opts.subject));
  }
  if (opts.threadId) {
    sql += ' AND COALESCE(mm.thread_id, m.id) = ?';
    params.push(opts.threadId);
  }
  if (opts.unread) sql += ' AND m.is_read = 0';
  if (opts.starred) sql += ' AND m.is_starred = 1';
  if (opts.hasAttachment) sql += " AND m.attachments != '[]' AND m.attachments != ''";

  if (opts.before) {
    if (opts.beforeId) {
      sql += ' AND (m.received_at < ? OR (m.received_at = ? AND m.id < ?))';
      params.push(opts.before, opts.before, opts.beforeId);
    } else {
      sql += ' AND m.received_at < ?';
      params.push(opts.before);
    }
  }
  sql += ' ORDER BY m.received_at DESC, m.id DESC LIMIT ?';
  params.push(opts.limit);

  const rows = await db.all<MailRow>(sql, ...params);
  return rows.map(toDto);
}

/** The raw row, without decompressing the body. */
export async function getMessageRow(db: Db, username: string, id: string): Promise<MailRow> {
  const row = await db.first<MailRow>(
    `SELECT ${DETAIL_COLUMNS}
       FROM mail_messages m
       LEFT JOIN mail_meta mm ON mm.message_id = m.id
      WHERE m.id = ? AND m.to_username = ?
      LIMIT 1`,
    id,
    username
  );
  if (!row) throw new HttpError(404, 'not_found', 'Message not found.');
  return row;
}

export async function getThreadMessages(db: Db, username: string, threadId: string): Promise<MessageDto[]> {
  const rows = await db.all<MailRow>(
    `SELECT ${DETAIL_COLUMNS}
       FROM mail_messages m
       LEFT JOIN mail_meta mm ON mm.message_id = m.id
      WHERE m.to_username = ?
        AND (mm.thread_id = ? OR m.id = ?)
      ORDER BY m.received_at ASC, m.id ASC
      LIMIT 50`,
    username,
    threadId,
    threadId
  );
  return Promise.all(rows.map(toDetailDto));
}

export function messageEtag(row: MailRow): string {
  const rev = row.meta_updated_at || row.received_at;
  const spam = Number(row.meta_is_spam ?? 0);
  return `"m-${row.id}-${row.folder}-${spam}-${row.is_read}-${row.is_starred}-${row.size_bytes}-${rev}"`;
}

export function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  return ifNoneMatch
    .split(',')
    .map((part) => part.trim().replace(/^W\//, ''))
    .some((part) => part === '*' || part === etag);
}

export async function getMessage(db: Db, username: string, id: string): Promise<MessageDto> {
  return toDetailDto(await getMessageRow(db, username, id));
}
