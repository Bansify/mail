// =============================================================================
// Mail writes: patch, delete, drafts, sending a copy, and the daily send count.
//
// Same rule as the reads: `username` comes from the verified session and is
// part of every WHERE clause.
// =============================================================================

import { type Db, type DbParam, compressBodies, storedSize } from './db';
import { HttpError } from './http';
import type { Env } from './config';
import {
  type StoredFolder,
  type AttachmentMeta,
  type MailRow,
  type MessageDto,
  MAX_BODY_CHARS,
  MAX_STORED_HTML_CHARS,
  parseId,
  cleanRecipients,
  cleanSubject,
  cleanBody,
  checkRecipientCount,
  textToHtml,
  makeSnippet,
  toDto,
  toDetailDto,
  DETAIL_COLUMNS,
} from './mail-types';
import {
  cleanMessageId,
  deleteMetaForIds,
  resolveThreadId,
  stripHtmlTagsToText,
  upsertMailMeta,
  type AuthStatus,
} from './mail-meta';
import { getSettings, usedBytes } from './retention';
import { deleteStagedByIds, draftAttachmentMeta } from './compose-attachments';

export interface PatchInput {
  isRead?: boolean;
  isStarred?: boolean;
  moveToTrash?: boolean;
  moveToArchive?: boolean;
  moveToInbox?: boolean;
  moveToSpam?: boolean;
  labels?: string[];
}

/** Fields the web client has always sent, plus restore/spam/label controls. */
const PATCH_FIELDS = ['isRead', 'isStarred', 'moveToTrash', 'moveToInbox', 'moveToArchive', 'moveToSpam', 'folder', 'labels'];

export function parsePatch(body: unknown): PatchInput {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'bad_body', 'Body must be an object.');
  const b = body as Record<string, unknown>;
  const out: PatchInput = {};
  for (const key of Object.keys(b)) {
    if (!PATCH_FIELDS.includes(key)) {
      throw new HttpError(400, 'bad_field', `Field "${key}" cannot be changed.`);
    }
  }
  if (b.isRead !== undefined) {
    if (typeof b.isRead !== 'boolean') throw new HttpError(400, 'bad_field', 'isRead must be boolean.');
    out.isRead = b.isRead;
  }
  if (b.isStarred !== undefined) {
    if (typeof b.isStarred !== 'boolean') throw new HttpError(400, 'bad_field', 'isStarred must be boolean.');
    out.isStarred = b.isStarred;
  }
  if (b.moveToTrash !== undefined) {
    if (b.moveToTrash !== true) throw new HttpError(400, 'bad_field', 'moveToTrash can only be true.');
    out.moveToTrash = true;
  }
  if (b.moveToInbox !== undefined) {
    if (b.moveToInbox !== true) throw new HttpError(400, 'bad_field', 'moveToInbox can only be true.');
    out.moveToInbox = true;
  }
  if (b.moveToArchive !== undefined) {
    if (b.moveToArchive !== true) throw new HttpError(400, 'bad_field', 'moveToArchive can only be true.');
    out.moveToArchive = true;
  }
  if (b.moveToSpam !== undefined) {
    if (b.moveToSpam !== true) throw new HttpError(400, 'bad_field', 'moveToSpam can only be true.');
    out.moveToSpam = true;
  }
  if (b.folder !== undefined) {
    if (b.folder === 'inbox') out.moveToInbox = true;
    else if (b.folder === 'trash') out.moveToTrash = true;
    else if (b.folder === 'archive') out.moveToArchive = true;
    else if (b.folder === 'spam') out.moveToSpam = true;
    else throw new HttpError(400, 'bad_folder', 'folder can only be "inbox", "archive", "spam" or "trash" here.');
  }
  if (b.labels !== undefined) {
    if (!Array.isArray(b.labels) || b.labels.some((l) => typeof l !== 'string')) {
      throw new HttpError(400, 'bad_field', 'labels must be a list of strings.');
    }
    out.labels = Array.from(new Set(b.labels.map((l) => l.trim().slice(0, 32)).filter(Boolean))).slice(0, 10);
  }
  const targets = [out.moveToTrash, out.moveToInbox, out.moveToArchive, out.moveToSpam].filter(Boolean).length;
  if (targets > 1) {
    throw new HttpError(400, 'bad_field', 'A message can only move to one folder at a time.');
  }
  if (Object.keys(out).length === 0) throw new HttpError(400, 'empty_patch', 'Nothing to change.');
  return out;
}

async function selectJoinedRow(db: Db, username: string, id: string): Promise<MailRow> {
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

export async function patchMessage(db: Db, username: string, id: string, patch: PatchInput): Promise<MessageDto> {
  const sets: string[] = [];
  const params: DbParam[] = [];
  if (patch.isRead !== undefined) {
    sets.push('is_read = ?');
    params.push(patch.isRead ? 1 : 0);
  }
  if (patch.isStarred !== undefined) {
    sets.push('is_starred = ?');
    params.push(patch.isStarred ? 1 : 0);
  }
  if (patch.moveToTrash || patch.moveToSpam) sets.push("folder = 'trash'");
  if (patch.moveToInbox) sets.push("folder = 'inbox'");
  if (patch.moveToArchive) sets.push("folder = 'archive'");

  if (sets.length > 0) {
    const changes = await db.runCount(
      `UPDATE mail_messages SET ${sets.join(', ')} WHERE id = ? AND to_username = ?`,
      ...params,
      id,
      username
    );
    if (changes === 0) throw new HttpError(404, 'not_found', 'Message not found.');
  } else {
    await selectJoinedRow(db, username, id);
  }

  const nowIso = new Date().toISOString();
  await upsertMailMeta(db, username, id, {
    ...(patch.moveToTrash ? { trashedAt: nowIso, isSpam: false } : {}),
    ...(patch.moveToSpam ? { trashedAt: nowIso, isSpam: true } : {}),
    ...(patch.moveToInbox || patch.moveToArchive ? { clearTrashedAt: true, isSpam: false } : {}),
    ...(patch.labels !== undefined ? { labels: patch.labels } : {}),
    updatedAt: nowIso,
  });

  return toDto(await selectJoinedRow(db, username, id));
}

/** Permanent delete. Only allowed for items already in Trash/Spam (safety net). */
export async function deleteTrashed(db: Db, username: string, id: string): Promise<void> {
  const changes = await db.runCount(
    "DELETE FROM mail_messages WHERE id = ? AND to_username = ? AND folder = 'trash'",
    id,
    username
  );
  if (changes === 0) throw new HttpError(404, 'not_found', 'Message not found in Trash.');
  await deleteMetaForIds(db, username, [id]);
}

export interface DraftInput {
  id: string | null;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  bodyHtml?: string | null;
  inReplyTo?: string | null;
  references?: string | null;
  threadId?: string | null;
  /** Staged upload ids that belong to this draft. */
  attachmentIds?: string[];
}

export function parseDraft(body: unknown): DraftInput {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'bad_body', 'Body must be an object.');
  const b = body as Record<string, unknown>;
  const id = b.id === undefined || b.id === null || b.id === '' ? null : parseId(String(b.id));
  const to = cleanRecipients(b.to, 'to');
  const cc = cleanRecipients(b.cc, 'cc');
  const bcc = cleanRecipients(b.bcc, 'bcc');
  checkRecipientCount(to, cc, bcc);
  const bodyText = cleanBody(b.body);
  const rawHtml = typeof b.bodyHtml === 'string' ? b.bodyHtml.slice(0, MAX_STORED_HTML_CHARS) : null;
  return {
    id,
    to,
    cc,
    bcc,
    subject: cleanSubject(b.subject),
    body: bodyText || (rawHtml ? stripHtmlTagsToText(rawHtml) : ''),
    bodyHtml: rawHtml,
    inReplyTo: cleanMessageId(typeof b.inReplyTo === 'string' ? b.inReplyTo : null),
    references: cleanMessageId(typeof b.references === 'string' ? b.references : null),
    threadId: cleanMessageId(typeof b.threadId === 'string' ? b.threadId : null),
    attachmentIds: Array.isArray(b.attachmentIds)
      ? b.attachmentIds.filter((id): id is string => typeof id === 'string').slice(0, 10)
      : [],
  };
}

interface StoredPayload {
  bodyGzip: Uint8Array;
  sizeBytes: number;
  snippet: string;
}

/** Caps bodies, gzips them, and measures the real footprint in one place. */
async function buildPayload(text: string, html: string | null, sizeMeta: unknown): Promise<StoredPayload> {
  const safeText = text.length > MAX_BODY_CHARS ? text.slice(0, MAX_BODY_CHARS) : text;
  const safeHtml = html === null ? null : html.length > MAX_STORED_HTML_CHARS ? html.slice(0, MAX_STORED_HTML_CHARS) : html;
  const bodyGzip = await compressBodies(safeText, safeHtml);
  return {
    bodyGzip,
    sizeBytes: storedSize(bodyGzip, sizeMeta),
    snippet: makeSnippet(safeText),
  };
}

export async function saveDraft(
  db: Db,
  username: string,
  senderEmail: string,
  senderName: string | null,
  draft: DraftInput
): Promise<MessageDto> {
  const toEmail = draft.to.join(', ') || null;
  const html = draft.bodyHtml ? draft.bodyHtml : draft.body ? textToHtml(draft.body) : null;
  const payload = await buildPayload(draft.body, html, {
    from: senderEmail,
    name: senderName,
    to: draft.to,
    cc: draft.cc,
    bcc: draft.bcc,
    subject: draft.subject,
  });

  const nowIso = new Date().toISOString();
  // A draft keeps its staged files: the bytes stay in B2 until the send.
  const draftAttachments = await draftAttachmentMeta(db, username, draft.attachmentIds ?? []);
  const attachmentsJson = JSON.stringify(draftAttachments);

  if (draft.id) {
    const changes = await db.runCount(
      `UPDATE mail_messages
          SET to_email = ?, cc_emails = ?, bcc_emails = ?, subject = ?, snippet = ?,
              body_text = NULL, body_html = NULL, body_gzip = ?, size_bytes = ?, received_at = ?,
              attachments = ?
        WHERE id = ? AND to_username = ? AND folder = 'drafts'`,
      toEmail,
      JSON.stringify(draft.cc),
      JSON.stringify(draft.bcc),
      draft.subject,
      payload.snippet,
      payload.bodyGzip,
      payload.sizeBytes,
      nowIso,
      attachmentsJson,
      draft.id,
      username
    );
    if (changes === 0) throw new HttpError(404, 'not_found', 'Draft not found.');
    await upsertMailMeta(db, username, draft.id, {
      inReplyTo: draft.inReplyTo ?? undefined,
      references: draft.references ?? undefined,
      threadId: draft.threadId ?? undefined,
      updatedAt: nowIso,
    });
    return toDetailDto(await selectJoinedRow(db, username, draft.id));
  }

  const settings = await getSettings(db, username);
  const currentUsed = await usedBytes(db, username);
  if (currentUsed + payload.sizeBytes > settings.quotaBytes) {
    throw new HttpError(507, 'quota_exceeded', 'Mailbox storage quota reached. Delete older emails or empty Trash.');
  }

  const id = crypto.randomUUID();
  await db.run(
    `INSERT INTO mail_messages
       (id, to_username, folder, from_email, from_name, to_email, cc_emails, bcc_emails,
        subject, snippet, body_text, body_html, body_gzip, size_bytes, attachments,
        is_read, is_starred, provider_id, received_at)
     VALUES (?, ?, 'drafts', ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, 1, 0, NULL, ?)`,
    id,
    username,
    senderEmail,
    senderName,
    toEmail,
    JSON.stringify(draft.cc),
    JSON.stringify(draft.bcc),
    draft.subject,
    payload.snippet,
    payload.bodyGzip,
    payload.sizeBytes,
    attachmentsJson,
    nowIso
  );
  const threadId = await resolveThreadId(db, username, {
    inReplyTo: draft.inReplyTo,
    references: draft.references,
    explicitThreadId: draft.threadId,
  });
  await upsertMailMeta(db, username, id, {
    threadId,
    inReplyTo: draft.inReplyTo ?? null,
    references: draft.references ?? null,
    updatedAt: nowIso,
  });
  return toDetailDto(await selectJoinedRow(db, username, id));
}

export async function deleteDraft(env: Env, db: Db, username: string, id: string): Promise<void> {
  // Read the staged ids first: after the row is gone they cannot be found.
  const row = await db.first<{ attachments: string }>(
    "SELECT attachments FROM mail_messages WHERE id = ? AND to_username = ? AND folder = 'drafts'",
    id,
    username,
  );
  let draftAttachments: Array<{ id?: string; key?: string }> = [];
  try {
    const parsed = JSON.parse(row?.attachments ?? '[]');
    if (Array.isArray(parsed)) draftAttachments = parsed;
  } catch {
    draftAttachments = [];
  }
  const stagedIds = draftAttachments
    .filter((item) => Boolean(item?.id) && !item?.key)
    .map((item) => String(item.id));

  const deleted = await db.runCount("DELETE FROM mail_messages WHERE id = ? AND to_username = ? AND folder = 'drafts'", id, username);
  if (deleted > 0) await deleteMetaForIds(db, username, [id]);
  if (stagedIds.length > 0) await deleteStagedByIds(env, db, username, stagedIds);
}

export interface NewMessageInput {
  id?: string;
  username: string;
  folder: StoredFolder;
  fromEmail: string;
  fromName: string | null;
  to: string[];
  toEmail?: string | null;
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  html: string | null;
  attachments?: AttachmentMeta[];
  isRead: boolean;
  isStarred?: boolean;
  providerId: string | null;
  receivedAt?: string;
  inReplyTo?: string | null;
  references?: string | null;
  threadId?: string | null;
  replyTo?: string | null;
  authStatus?: AuthStatus | null;
  isSpam?: boolean;
  trashedAt?: string | null;
}

/**
 * Inserts one message and returns the stored DTO. Used by inbound SMTP and by
 * the "save a copy in Sent" path, so both share the gzip + size_bytes logic.
 */
export async function insertMessage(db: Db, input: NewMessageInput): Promise<MessageDto> {
  const cc = input.cc ?? [];
  const bcc = input.bcc ?? [];
  const attachments = input.attachments ?? [];
  const toEmail = input.toEmail ?? (input.to.join(', ') || null);

  const payload = await buildPayload(input.text, input.html, {
    from: input.fromEmail,
    name: input.fromName,
    to: input.to,
    cc,
    bcc,
    subject: input.subject,
    attachments,
  });

  const id = input.id ?? crypto.randomUUID();
  const receivedAt = input.receivedAt ?? new Date().toISOString();
  const threadId = await resolveThreadId(db, input.username, {
    inReplyTo: input.inReplyTo,
    references: input.references,
    explicitThreadId: input.threadId,
  });
  const trashedAtVal = input.trashedAt ?? (input.folder === 'trash' ? receivedAt : null);

  await db.batch([
    {
      sql: `INSERT INTO mail_messages
         (id, to_username, from_email, from_name, to_email, cc_emails, bcc_emails,
          subject, snippet, body_text, body_html, body_gzip, size_bytes, attachments,
          folder, is_read, is_starred, provider_id, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        id,
        input.username,
        input.fromEmail,
        input.fromName,
        toEmail,
        JSON.stringify(cc),
        JSON.stringify(bcc),
        input.subject,
        payload.snippet,
        payload.bodyGzip,
        payload.sizeBytes,
        JSON.stringify(attachments),
        input.folder,
        input.isRead ? 1 : 0,
        input.isStarred ? 1 : 0,
        input.providerId,
        receivedAt,
      ],
    },
    {
      sql: `INSERT INTO mail_meta (
         message_id, to_username, thread_id, in_reply_to, references_header,
         reply_to, auth_status, trashed_at, updated_at, is_spam, labels_json
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]')`,
      params: [
        id,
        input.username,
        threadId,
        input.inReplyTo ?? null,
        input.references ?? null,
        input.replyTo ?? null,
        input.authStatus ?? null,
        trashedAtVal,
        receivedAt,
        input.isSpam ? 1 : 0,
      ],
    },
  ]);
  return toDetailDto(await selectJoinedRow(db, input.username, id));
}

export function startOfUtcDayIso(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

export async function countSentToday(db: Db, username: string, now?: Date): Promise<number> {
  const row = await db.first<{ n: number }>(
    "SELECT COUNT(*) AS n FROM mail_messages WHERE to_username = ? AND folder = 'sent' AND received_at >= ?",
    username,
    startOfUtcDayIso(now)
  );
  return Number(row?.n ?? 0);
}
