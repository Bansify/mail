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

function stripHtmlBlocksAndTagsLinear(
  input: string,
  opts: { stripBlocks: readonly string[]; replaceAllTags?: string }
): string {
  const lower = input.toLowerCase();
  let out = '';
  let i = 0;

  while (i < input.length) {
    const lt = input.indexOf('<', i);
    if (lt === -1) {
      out += input.slice(i);
      break;
    }
    out += input.slice(i, lt);

    const gt = input.indexOf('>', lt + 1);
    if (gt === -1) {
      // Unclosed '<' tail: treat as literal text if stripping tags to remain O(n).
      out += opts.replaceAllTags !== undefined ? ' ' : input.slice(lt);
      break;
    }

    const inner = lower.slice(lt + 1, gt).trim();
    const tagMatch = /^([a-z0-9]+)/.exec(inner);
    const tag = tagMatch ? tagMatch[1] : '';

    if (tag && opts.stripBlocks.includes(tag) && !inner.endsWith('/')) {
      const closeNeedle = `</${tag}>`;
      const closeIdx = lower.indexOf(closeNeedle, gt + 1);
      if (closeIdx !== -1) {
        out += opts.replaceAllTags !== undefined ? ' ' : '';
        i = closeIdx + closeNeedle.length;
        continue;
      }
      // Unclosed block tag (<style> without </style>): drop just the open tag, O(n).
      i = gt + 1;
      continue;
    }

    if (opts.replaceAllTags !== undefined) {
      if (
        inner === 'br' ||
        inner === 'br/' ||
        inner === '/p' ||
        inner === '/div' ||
        inner === '/li' ||
        inner === '/tr' ||
        /^\/h[1-6]$/.test(inner)
      ) {
        out += '\n';
      } else {
        out += opts.replaceAllTags;
      }
    } else {
      out += input.slice(lt, gt + 1);
    }
    i = gt + 1;
  }

  return out;
}

export function stripHtmlTagsToText(html: string): string {
  return stripHtmlBlocksAndTagsLinear(html, { stripBlocks: ['style', 'script'], replaceAllTags: ' ' })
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
  const hasThreadId = patch.threadId !== undefined ? 1 : 0;
  const hasInReplyTo = patch.inReplyTo !== undefined ? 1 : 0;
  const hasRefs = patch.references !== undefined ? 1 : 0;
  const hasReplyTo = patch.replyTo !== undefined ? 1 : 0;
  const hasAuthStatus = patch.authStatus !== undefined ? 1 : 0;
  const hasTrashedAt = patch.clearTrashedAt || patch.trashedAt !== undefined ? 1 : 0;
  const hasIsSpam = patch.isSpam !== undefined ? 1 : 0;
  const hasLabels = patch.labels !== undefined ? 1 : 0;

  const trashedAtVal = patch.clearTrashedAt ? null : patch.trashedAt ?? null;
  const updatedAt = patch.updatedAt ?? new Date().toISOString();

  await db.run(
    `INSERT INTO mail_meta (
       message_id, to_username, thread_id, in_reply_to, references_header,
       reply_to, auth_status, trashed_at, updated_at, is_spam, labels_json
     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
     ON CONFLICT(message_id) DO UPDATE SET
       thread_id = CASE WHEN ?12 THEN ?3 ELSE mail_meta.thread_id END,
       in_reply_to = CASE WHEN ?13 THEN ?4 ELSE mail_meta.in_reply_to END,
       references_header = CASE WHEN ?14 THEN ?5 ELSE mail_meta.references_header END,
       reply_to = CASE WHEN ?15 THEN ?6 ELSE mail_meta.reply_to END,
       auth_status = CASE WHEN ?16 THEN ?7 ELSE mail_meta.auth_status END,
       trashed_at = CASE WHEN ?17 THEN ?8 ELSE mail_meta.trashed_at END,
       updated_at = ?9,
       is_spam = CASE WHEN ?18 THEN ?10 ELSE mail_meta.is_spam END,
       labels_json = CASE WHEN ?19 THEN ?11 ELSE mail_meta.labels_json END
     WHERE mail_meta.to_username = ?2`,
    messageId,
    username,
    patch.threadId ?? null,
    patch.inReplyTo ?? null,
    patch.references ?? null,
    patch.replyTo ?? null,
    patch.authStatus ?? null,
    trashedAtVal,
    updatedAt,
    patch.isSpam ? 1 : 0,
    patch.labels !== undefined ? JSON.stringify(patch.labels) : '[]',
    hasThreadId,
    hasInReplyTo,
    hasRefs,
    hasReplyTo,
    hasAuthStatus,
    hasTrashedAt,
    hasIsSpam,
    hasLabels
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

  for (let start = 0; start < ids.length; start += 95) {
    const chunk = ids.slice(start, start + 95);
    const placeholders = chunk.map(() => '?').join(', ');
    await db.run(
      `INSERT INTO mail_meta (message_id, to_username, trashed_at, updated_at, is_spam)
       SELECT id, to_username, ?, ?, ?
         FROM mail_messages
        WHERE to_username = ? AND id IN (${placeholders})
       ON CONFLICT(message_id) DO UPDATE SET
         trashed_at = excluded.trashed_at,
         updated_at = excluded.updated_at,
         is_spam = excluded.is_spam
       WHERE mail_meta.to_username = excluded.to_username`,
      trashedAt,
      nowIso,
      isSpam,
      username,
      ...chunk
    );
  }
}

export async function deleteMetaForIds(db: Db, username: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  for (let start = 0; start < ids.length; start += 95) {
    const chunk = ids.slice(start, start + 95);
    const placeholders = chunk.map(() => '?').join(', ');
    await db.run(
      `DELETE FROM mail_meta
        WHERE to_username = ?
          AND message_id IN (${placeholders})
          AND NOT EXISTS (SELECT 1 FROM mail_messages m WHERE m.id = mail_meta.message_id AND m.to_username = mail_meta.to_username)`,
      username,
      ...chunk
    );
  }
}

export function utcDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export async function getEffectiveDailySendCount(
  db: Db,
  username: string,
  sentRowsCount: number,
  dayKey: string = utcDayKey()
): Promise<number> {
  const row = await db.first<{ count: number }>(
    'SELECT count FROM mail_daily_sends WHERE username = ? AND day_key = ? LIMIT 1',
    username,
    dayKey
  );
  return Math.max(Number(row?.count ?? 0), sentRowsCount);
}

export async function recordDailySend(
  db: Db,
  username: string,
  seededBase: number,
  limit: number,
  dayKey: string = utcDayKey()
): Promise<{ reserved: boolean; count: number }> {
  await db.run(
    `INSERT INTO mail_daily_sends (username, day_key, count)
     VALUES (?, ?, ?)
     ON CONFLICT(username, day_key) DO UPDATE SET
       count = MAX(mail_daily_sends.count, excluded.count)`,
    username,
    dayKey,
    seededBase
  );
  const changed = await db.runCount(
    'UPDATE mail_daily_sends SET count = count + 1 WHERE username = ? AND day_key = ? AND count < ?',
    username,
    dayKey,
    limit
  );
  const row = await db.first<{ count: number }>(
    'SELECT count FROM mail_daily_sends WHERE username = ? AND day_key = ? LIMIT 1',
    username,
    dayKey
  );
  return { reserved: changed > 0, count: Number(row?.count ?? seededBase) };
}

export async function releaseDailySend(
  db: Db,
  username: string,
  dayKey: string = utcDayKey()
): Promise<void> {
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
  return stripHtmlBlocksAndTagsLinear(raw, {
    stripBlocks: ['script', 'iframe', 'object', 'embed', 'form', 'base', 'meta'],
  })
    .replace(/<(script|iframe|object|embed|form|base|meta)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
}
