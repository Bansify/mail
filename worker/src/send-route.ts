// =============================================================================
// POST /api/mail/send — validate, reserve the daily slot, dispatch, store a copy.
//
// Split out of index.ts to keep the router under the 500-line rule. Behaviour is
// identical: the same validation order, the same reservation, the same errors.
// =============================================================================

import type { Config, Env } from './config';
import { Db } from './db';
import { assertSafeWrite, checkRateLimit, HttpError, json, readJson } from './http';
import * as mail from './mail';
import { enforceRetention } from './retention';
import { deriveEmail, type Session } from './session';
import { requireSendProvider, sendMail } from './send';
import {
  loadOwnedUploads,
  MAX_OUTBOUND_FILES,
  promoteUploads,
  readUploads,
} from './compose-attachments';

export async function handleSend(request: Request, env: Env, config: Config, session: Session): Promise<Response> {
  assertSafeWrite(request, config);
  checkRateLimit(`send:${session.username}`, 20, 60_000);
  const body = await readJson<Record<string, unknown>>(request, 512 * 1024);

  const to = mail.cleanRecipients(body.to, 'to');
  if (to.length === 0) throw new HttpError(400, 'no_recipients', 'Add at least one recipient.');
  const cc = mail.cleanRecipients(body.cc, 'cc');
  const bcc = mail.cleanRecipients(body.bcc, 'bcc');
  mail.checkRecipientCount(to, cc, bcc);
  const subject = mail.cleanSubject(body.subject);
  const rawHtml = typeof body.bodyHtml === 'string' && body.bodyHtml.trim() ? mail.sanitizeOutboundHtml(body.bodyHtml.slice(0, mail.MAX_STORED_HTML_CHARS)) : null;
  const rawText = typeof body.body === 'string' ? body.body : rawHtml ? mail.stripHtmlTagsToText(rawHtml) : '';
  const text = mail.cleanBody(rawText);
  const draftId = body.draftId ? mail.parseId(String(body.draftId)) : null;
  const inReplyTo = mail.cleanMessageId(typeof body.inReplyTo === 'string' ? body.inReplyTo : null);
  const references = mail.cleanMessageId(typeof body.references === 'string' ? body.references : null);
  const explicitThreadId = mail.cleanMessageId(typeof body.threadId === 'string' ? body.threadId : null);
  const attachmentIds = Array.isArray(body.attachmentIds)
    ? body.attachmentIds.filter((id): id is string => typeof id === 'string').slice(0, MAX_OUTBOUND_FILES)
    : [];

  const provider = requireSendProvider(env);

  const db = await Db.from(env);
  // Ownership is checked here, before anything is sent: a staged id from another
  // mailbox is a 404, never a silent empty attachment.
  const uploads = attachmentIds.length ? await loadOwnedUploads(db, session.username, attachmentIds) : [];
  const outboundAttachments = uploads.length ? await readUploads(env, uploads) : [];
  const sentId = crypto.randomUUID();
  const dayKey = mail.utcDayKey();
  const sentRowsToday = await mail.countSentToday(db, session.username);
  const sentBefore = await mail.getEffectiveDailySendCount(db, session.username, sentRowsToday, dayKey);
  if (sentBefore >= config.dailySendLimit) {
    throw new HttpError(429, 'daily_limit', `Daily send limit reached (${config.dailySendLimit} per day).`, {
      limit: config.dailySendLimit,
      remaining: 0,
    });
  }

  // Reserve slot atomically before dispatching to close concurrent TOCTOU + deletion bypass.
  const reservation = await mail.recordDailySend(db, session.username, sentBefore, config.dailySendLimit, dayKey);
  if (!reservation.reserved) {
    throw new HttpError(429, 'daily_limit', `Daily send limit reached (${config.dailySendLimit} per day).`, {
      limit: config.dailySendLimit,
      remaining: 0,
    });
  }
  const reservedCount = reservation.count;
  const fromAddress = deriveEmail(session.username, config.appDomain);
  // A bare address scores worse than a named sender, so send "Name <addr>" when
  // Accounts gave us a name. The stored Sent row keeps the address alone.
  const displayName = String(session.name ?? '').replace(/[<>"\r\n]/g, '').trim().slice(0, 80);
  const from = displayName ? `${displayName} <${fromAddress}>` : fromAddress;
  const html = rawHtml || mail.textToHtml(text);

  let providerId = '';
  try {
    const out = await sendMail(env, provider, {
      from,
      to,
      cc,
      bcc,
      subject,
      text,
      html,
      inReplyTo,
      references,
      attachments: outboundAttachments,
    });
    providerId = out.providerId;
  } catch (err) {
    await mail.releaseDailySend(db, session.username, dayKey).catch(() => {});
    throw err;
  }

  let savedId: string | null = null;
  let savedMessage: mail.MessageDto | null = null;
  let storedAttachments: Awaited<ReturnType<typeof promoteUploads>> = [];
  if (uploads.length) {
    try {
      storedAttachments = await promoteUploads(env, db, session.username, sentId, uploads);
    } catch {
      console.error('attachment_promote_failed');
    }
  }

  try {
    const stored = await mail.insertMessage(db, {
      id: sentId,
      attachments: storedAttachments,
      username: session.username,
      folder: 'sent',
      fromEmail: fromAddress,
      fromName: session.name,
      to,
      cc,
      bcc,
      subject,
      text,
      html,
      isRead: true,
      providerId: providerId || null,
      inReplyTo,
      references,
      threadId: explicitThreadId,
    });
    savedId = stored.id;
    savedMessage = stored;
  } catch {
    console.error('sent_copy_not_saved');
  }

  if (draftId) {
    try {
      await mail.deleteDraft(env, db, session.username, draftId);
    } catch {
      console.error('draft_cleanup_failed');
    }
  }

  try {
    await enforceRetention(env, db, session.username);
  } catch {
    console.error('send_retention_failed');
  }

  return json(
    {
      id: savedId,
      threadId: savedMessage?.threadId ?? explicitThreadId ?? null,
      sent: true,
      saved: savedId !== null,
      remainingToday: Math.max(config.dailySendLimit - reservedCount, 0),
      provider,
    },
    201
  );
}
