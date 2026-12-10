// =============================================================================
// Extended message metadata, threading, daily send counters & user preferences.
//
// Stored in companion D1 tables (`mail_meta`, `mail_daily_sends`,
// `mail_user_prefs`) so existing production `mail_messages` rows and CHECK
// constraints continue working with zero table rebuilds or PRAGMA statements.
// =============================================================================

import type { Db } from './db';

export type AuthStatus = 'pass' | 'warn' | 'fail' | 'unknown';

export interface UserPreferences {
  signature: string;
  blockExternalImages: boolean;
  splitView: 'none' | 'vertical' | 'horizontal';
  blockedSenders: string[];
  undoSendSeconds: number;
  updatedAt: string;
}

export function cleanMessageId(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 500);
  return trimmed || null;
}

export function stripHtmlTagsToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/tr|\/h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function parseAuthenticationResults(
  authResultsHeader: string | null,
  spfHeader: string | null,
  dkimSignatureHeader: string | null
): AuthStatus {
  const combined = `${authResultsHeader || ''} ${spfHeader || ''}`.toLowerCase();
  if (!combined.trim() && !dkimSignatureHeader) return 'unknown';
  const spfFail = /spf=(fail|softfail|permerror)/i.test(combined);
  const dkimFail = /dkim=(fail|permerror)/i.test(combined);
  const dmarcFail = /dmarc=(fail|permerror)/i.test(combined);
  if (dmarcFail || (spfFail && dkimFail)) return 'fail';
  if (spfFail || dkimFail) return 'warn';
  if (/dmarc=pass/i.test(combined) || (/spf=pass/i.test(combined) && /dkim=pass/i.test(combined))) {
    return 'pass';
  }
  if (/spf=pass|dkim=pass/i.test(combined)) return 'pass';
  return 'unknown';
}

export async function resolveThreadId(
  db: Db,
  username: string,
  opts: { inReplyTo?: string | null; references?: string | null; subject?: string; explicitThreadId?: string | null }
): Promise<string> {
  if (opts.explicitThreadId && /^[a-zA-Z0-9_.:@<>-]{6,128}$/.test(opts.explicitThreadId.trim())) {
    return opts.explicitThreadId.trim();
  }
  const refTokens = (opts.references || '')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const candidates = [opts.inReplyTo?.trim(), ...refTokens].filter(Boolean) as string[];

  for (const cand of candidates.slice(0, 6)) {
    const existing = await db.first<{ thread_id: string | null }>(
      `SELECT COALESCE(mm.thread_id, m.id) AS thread_id
         FROM mail_messages m
         LEFT JOIN mail_meta mm ON mm.message_id = m.id
        WHERE m.to_username = ?
          AND (m.provider_id = ? OR mm.in_reply_to = ?)
        LIMIT 1`,
      username,
      cand,
      cand
    );
    if (existing?.thread_id) return existing.thread_id;
  }

  return candidates[0]?.slice(0, 120) || crypto.randomUUID();
}

export async function upsertMailMeta(
  db: Db,
  username: string,
  messageId: string,
  patch: {
    threadId?: string | null;
    inReplyTo?: string | null;
    references?: string | null;
    replyTo?: string | null;
    authStatus?: AuthStatus | null;
    trashedAt?: string | null;
    clearTrashedAt?: boolean;
    updatedAt?: string | null;
    isSpam?: boolean;
    labels?: string[];
  }
): Promise<void> {
  const existing = await db.first<{
    thread_id: string | null;
    in_reply_to: string | null;
    references_header: string | null;
    reply_to: string | null;
    auth_status: string | null;
    trashed_at: string | null;
    updated_at: string | null;
    is_spam: number;
    labels_json: string;
  }>('SELECT * FROM mail_meta WHERE message_id = ? AND to_username = ? LIMIT 1', messageId, username);

  const threadId = patch.threadId !== undefined ? patch.threadId : existing?.thread_id ?? null;
  const inReplyTo = patch.inReplyTo !== undefined ? patch.inReplyTo : existing?.in_reply_to ?? null;
  const refs = patch.references !== undefined ? patch.references : existing?.references_header ?? null;
  const replyTo = patch.replyTo !== undefined ? patch.replyTo : existing?.reply_to ?? null;
  const authStatus = patch.authStatus !== undefined ? patch.authStatus : existing?.auth_status ?? null;
  const trashedAt = patch.clearTrashedAt
    ? null
    : patch.trashedAt !== undefined
      ? patch.trashedAt
      : existing?.trashed_at ?? null;
  const updatedAt = patch.updatedAt !== undefined ? patch.updatedAt : existing?.updated_at ?? new Date().toISOString();
  const isSpam = patch.isSpam !== undefined ? (patch.isSpam ? 1 : 0) : existing?.is_spam ?? 0;
  const labelsJson = patch.labels !== undefined ? JSON.stringify(patch.labels) : existing?.labels_json ?? '[]';

  await db.run(
    `INSERT INTO mail_meta (
       message_id, to_username, thread_id, in_reply_to, references_header,
       reply_to, auth_status, trashed_at, updated_at, is_spam, labels_json
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(message_id) DO UPDATE SET
       thread_id = excluded.thread_id,
       in_reply_to = excluded.in_reply_to,
       references_header = excluded.references_header,
       reply_to = excluded.reply_to,
       auth_status = excluded.auth_status,
       trashed_at = excluded.trashed_at,
       updated_at = excluded.updated_at,
       is_spam = excluded.is_spam,
       labels_json = excluded.labels_json`,
    messageId,
    username,
    threadId,
    inReplyTo,
    refs,
    replyTo,
    authStatus,
    trashedAt,
    updatedAt,
    isSpam,
    labelsJson
  );
}

export async function setBatchMetaState(
  db: Db,
  username: string,
  ids: string[],
  opts: { isTrashed?: boolean; isSpam?: boolean }
): Promise<void> {
  if (ids.length === 0) return;
  const nowIso = new Date().toISOString();
  const trashedAt = opts.isTrashed ? nowIso : null;
  const isSpam = opts.isSpam ? 1 : 0;

  for (const id of ids) {
    await db.run(
      `INSERT INTO mail_meta (message_id, to_username, trashed_at, updated_at, is_spam)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(message_id) DO UPDATE SET
         trashed_at = excluded.trashed_at,
         updated_at = excluded.updated_at,
         is_spam = excluded.is_spam`,
      id,
      username,
      trashedAt,
      nowIso,
      isSpam
    );
  }
}

export async function deleteMetaForIds(db: Db, username: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const placeholders = ids.map(() => '?').join(', ');
  await db.run(`DELETE FROM mail_meta WHERE to_username = ? AND message_id IN (${placeholders})`, username, ...ids);
}

export function utcDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export async function getEffectiveDailySendCount(db: Db, username: string, sentRowsCount: number, now?: Date): Promise<number> {
  const dayKey = utcDayKey(now);
  const row = await db.first<{ count: number }>(
    'SELECT count FROM mail_daily_sends WHERE username = ? AND day_key = ? LIMIT 1',
    username,
    dayKey
  );
  return Math.max(Number(row?.count ?? 0), sentRowsCount);
}

export async function recordDailySend(db: Db, username: string, seededBase: number, now?: Date): Promise<number> {
  const dayKey = utcDayKey(now);
  await db.run(
    `INSERT INTO mail_daily_sends (username, day_key, count)
     VALUES (?, ?, ?)
     ON CONFLICT(username, day_key) DO UPDATE SET
       count = MAX(mail_daily_sends.count + 1, excluded.count)`,
    username,
    dayKey,
    seededBase + 1
  );
  const row = await db.first<{ count: number }>(
    'SELECT count FROM mail_daily_sends WHERE username = ? AND day_key = ? LIMIT 1',
    username,
    dayKey
  );
  return Number(row?.count ?? seededBase + 1);
}

export async function releaseDailySend(db: Db, username: string, now?: Date): Promise<void> {
  const dayKey = utcDayKey(now);
  await db.run(
    'UPDATE mail_daily_sends SET count = MAX(count - 1, 0) WHERE username = ? AND day_key = ?',
    username,
    dayKey
  );
}

export async function getUserPreferences(db: Db, username: string): Promise<UserPreferences> {
  const row = await db.first<{
    signature: string;
    block_external_images: number;
    split_view: string;
    blocked_senders: string;
    undo_send_seconds: number;
    updated_at: string;
  }>('SELECT * FROM mail_user_prefs WHERE username = ? LIMIT 1', username);

  let blockedSenders: string[] = [];
  if (row?.blocked_senders) {
    try {
      const parsed = JSON.parse(row.blocked_senders);
      if (Array.isArray(parsed)) blockedSenders = parsed.filter((s) => typeof s === 'string');
    } catch {
      blockedSenders = [];
    }
  }
  const split = row?.split_view === 'vertical' || row?.split_view === 'horizontal' ? row.split_view : 'none';
  return {
    signature: row?.signature ?? '',
    blockExternalImages: row ? row.block_external_images !== 0 : true,
    splitView: split,
    blockedSenders,
    undoSendSeconds: row ? Math.min(Math.max(Number(row.undo_send_seconds) || 0, 0), 15) : 5,
    updatedAt: row?.updated_at ?? new Date().toISOString(),
  };
}

export async function updateUserPreferences(
  db: Db,
  username: string,
  patch: Partial<Omit<UserPreferences, 'updatedAt'>>
): Promise<UserPreferences> {
  const current = await getUserPreferences(db, username);
  const signature =
    typeof patch.signature === 'string' ? patch.signature.slice(0, 2000) : current.signature;
  const blockExternalImages =
    typeof patch.blockExternalImages === 'boolean' ? patch.blockExternalImages : current.blockExternalImages;
  const splitView =
    patch.splitView === 'none' || patch.splitView === 'vertical' || patch.splitView === 'horizontal'
      ? patch.splitView
      : current.splitView;
  const blockedSenders = Array.isArray(patch.blockedSenders)
    ? Array.from(new Set(patch.blockedSenders.map((s) => String(s).trim().toLowerCase()).filter(Boolean))).slice(0, 200)
    : current.blockedSenders;
  const undoSendSeconds =
    typeof patch.undoSendSeconds === 'number' && Number.isFinite(patch.undoSendSeconds)
      ? Math.min(Math.max(Math.round(patch.undoSendSeconds), 0), 15)
      : current.undoSendSeconds;
  const nowIso = new Date().toISOString();

  await db.run(
    `INSERT INTO mail_user_prefs (
       username, signature, block_external_images, split_view, blocked_senders, undo_send_seconds, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(username) DO UPDATE SET
       signature = excluded.signature,
       block_external_images = excluded.block_external_images,
       split_view = excluded.split_view,
       blocked_senders = excluded.blocked_senders,
       undo_send_seconds = excluded.undo_send_seconds,
       updated_at = excluded.updated_at`,
    username,
    signature,
    blockExternalImages ? 1 : 0,
    splitView,
    JSON.stringify(blockedSenders),
    undoSendSeconds,
    nowIso
  );

  return getUserPreferences(db, username);
}

export function sanitizeOutboundHtml(raw: string): string {
  return raw
    .replace(/<(script|iframe|object|embed|form|base|meta)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed|form|base|meta)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
}
