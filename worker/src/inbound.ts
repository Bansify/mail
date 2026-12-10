// =============================================================================
// Inbound mail: Cloudflare Email Routing -> this Worker's email() handler.
//
// Flow:
//   someone -> username@APP_DOMAIN
//   -> Cloudflare Email Routing (catch-all *@APP_DOMAIN -> this Worker)
//   -> domain check, size check, and username shape check
//   -> ask Accounts whether the username exists
//   -> parse MIME (postal-mime)
//   -> gzip the bodies and insert one row into D1 mail_messages (folder = 'inbox')
//   -> run retention so a flooded mailbox trims itself right away
//
// Why the Accounts API: Mail has its own database and must not read Accounts'
// profiles table. The email arrives from the internet, so this Worker decides
// which mailbox it belongs to.
//
// Free-tier guards:
//   - Messages above MAX_INBOUND_BYTES are rejected (SMTP 552).
//   - Attachment BYTES are never stored. We keep only name/type/size metadata.
//   - Body text and HTML are truncated to fixed limits BEFORE gzip, so no row
//     can ever approach Cloudflare D1's 2 MB row ceiling.
// =============================================================================

import PostalMime from 'postal-mime';
import type { Config, Env } from './config';
import { Db } from './db';
import { HttpError } from './http';
import {
  cleanMessageId,
  getUserPreferences,
  insertMessage,
  MAX_BODY_CHARS as MAX_STORED_TEXT_CHARS,
  MAX_STORED_HTML_CHARS,
  parseAuthenticationResults,
  stripHtmlTagsToText,
  type AttachmentMeta,
} from './mail';
import { enforceRetention, getSettings, usedBytes } from './retention';
import { normalizeUsername } from './session';

const MAX_SUBJECT_CHARS = 998;

function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function attachmentSize(content: string | ArrayBuffer | Uint8Array | undefined): number {
  if (!content) return 0;
  if (typeof content === 'string') return new TextEncoder().encode(content).byteLength;
  return content.byteLength;
}

function sanitizeFilename(name: string | undefined | null): string {
  const base = (name || 'attachment').replace(/[\r\n\\/]+/g, '_').trim();
  return truncate(base || 'attachment', 255);
}

/** Split "local@domain" and return the local part only when the domain is ours. */
export function localPartForDomain(address: string, appDomain: string): string | null {
  const at = address.lastIndexOf('@');
  if (at <= 0) return null;
  const local = address.slice(0, at).toLowerCase();
  const domain = address.slice(at + 1).toLowerCase();
  if (domain !== appDomain) return null;
  return local;
}

function stripPlusSubaddress(local: string): string {
  const plus = local.indexOf('+');
  return plus > 0 ? local.slice(0, plus) : local;
}

function extractAddressList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const addr =
      item && typeof item === 'object' && typeof (item as { address?: unknown }).address === 'string'
        ? (item as { address: string }).address.trim().toLowerCase()
        : '';
    if (addr && !out.includes(addr)) out.push(addr);
  }
  return out;
}

function isBlockedSender(fromEmail: string, blockedList: string[]): boolean {
  if (!fromEmail || blockedList.length === 0) return false;
  const domain = fromEmail.split('@')[1] || '';
  return blockedList.some((rule) => {
    const clean = rule.trim().toLowerCase();
    if (!clean) return false;
    if (clean.startsWith('@')) return domain === clean.slice(1);
    return fromEmail === clean || domain === clean;
  });
}

const ACCOUNTS_LOOKUP_TIMEOUT_MS = 5000;

/**
 * Ask Accounts, not its database, whether this mailbox name is registered.
 * Server-to-server call, so it goes to AUTH_HUB_URL like every other Accounts
 * fetch — never to AUTH_SIGNIN_URL, which is only for browser links.
 */
async function accountExists(username: string, config: Config): Promise<boolean> {
  const token = config.accountsInternalToken;
  if (!token) throw new Error('Accounts internal token is not configured');

  let response: Response;
  try {
    response = await fetch(`${config.authHubUrl}/api/internal/usernames/${encodeURIComponent(username)}`, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(ACCOUNTS_LOOKUP_TIMEOUT_MS),
    });
  } catch {
    // Network failures have no status code to log. Never log the address or token.
    console.error('inbound_account_lookup_failed');
    throw new Error('Accounts username lookup failed');
  }

  if (response.status !== 200) {
    console.error('inbound_account_lookup_failed', response.status);
    throw new Error('Accounts username lookup failed');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    console.error('inbound_account_lookup_failed', response.status);
    throw new Error('Accounts username lookup failed');
  }

  if (!body || typeof body !== 'object' || typeof (body as { exists?: unknown }).exists !== 'boolean') {
    console.error('inbound_account_lookup_failed', response.status);
    throw new Error('Accounts username lookup failed');
  }

  return (body as { exists: boolean }).exists;
}

export async function handleInbound(message: ForwardableEmailMessage, config: Config, env: Env): Promise<void> {
  const local = localPartForDomain(message.to, config.appDomain);
  if (!local) {
    message.setReject('550 5.1.1 Unknown recipient');
    return;
  }

  // Check the size cap before making any network request.
  if (message.rawSize > config.maxInboundBytes) {
    message.setReject('552 5.3.4 Message too large');
    return;
  }

  // Bad name shapes are rejected before calling Accounts (allow user+tag subaddressing).
  const username = normalizeUsername(stripPlusSubaddress(local));
  if (!username) {
    message.setReject('550 5.1.1 Unknown recipient');
    return;
  }

  let exists: boolean;
  try {
    exists = await accountExists(username, config);
  } catch {
    // A failed lookup must be retried, never treated as proof that the name exists.
    message.setReject('451 4.3.0 Temporary failure, please retry later');
    return;
  }
  if (!exists) {
    message.setReject('550 5.1.1 Unknown recipient');
    return;
  }

  let parsed: Awaited<ReturnType<typeof PostalMime.parse>>;
  try {
    const raw = await new Response(message.raw).arrayBuffer();
    parsed = await PostalMime.parse(raw);
  } catch {
    message.setReject('550 5.6.0 Malformed MIME message');
    return;
  }

  const attachments: AttachmentMeta[] = (parsed.attachments || []).map((a) => ({
    name: sanitizeFilename(a.filename),
    type: a.mimeType || 'application/octet-stream',
    size: attachmentSize(a.content),
  }));

  const rawText = truncate((parsed.text || '').trimEnd(), MAX_STORED_TEXT_CHARS);
  const bodyHtml = parsed.html ? truncate(parsed.html, MAX_STORED_HTML_CHARS) : null;
  const derivedText = rawText || (bodyHtml ? truncate(stripHtmlTagsToText(bodyHtml), MAX_STORED_TEXT_CHARS) || '(HTML message)' : '');
  const fromEmail = (parsed.from?.address || message.from || '').toLowerCase() || 'unknown@invalid';
  const toList = extractAddressList(parsed.to);
  if (!toList.includes(message.to.toLowerCase())) toList.unshift(message.to.toLowerCase());
  const ccList = extractAddressList(parsed.cc);
  const replyToList = extractAddressList(parsed.replyTo);

  const authStatus = parseAuthenticationResults(
    message.headers.get('authentication-results'),
    message.headers.get('received-spf'),
    message.headers.get('dkim-signature')
  );
  const inReplyTo = cleanMessageId(parsed.inReplyTo || message.headers.get('in-reply-to'));
  const references = cleanMessageId(
    Array.isArray(parsed.references) ? parsed.references.join(' ') : parsed.references || message.headers.get('references')
  );

  try {
    const db = await Db.from(env);
    const prefs = await getUserPreferences(db, username);
    const isBlocked = isBlockedSender(fromEmail, prefs.blockedSenders);
    const isSpoofedOwnDomain = authStatus === 'fail' && fromEmail.endsWith(`@${config.appDomain}`);
    const deliverAsSpam = isBlocked || isSpoofedOwnDomain;

    const settings = await getSettings(db, username);
    if (!deliverAsSpam && (await usedBytes(db, username)) > settings.quotaBytes * 1.25) {
      await enforceRetention(db, username);
    }

    await insertMessage(db, {
      username,
      folder: deliverAsSpam ? 'trash' : 'inbox',
      fromEmail,
      fromName: parsed.from?.name || null,
      to: toList,
      toEmail: toList.join(', '),
      cc: ccList,
      subject: truncate(parsed.subject || '(no subject)', MAX_SUBJECT_CHARS),
      text: derivedText,
      html: bodyHtml,
      attachments,
      isRead: false,
      isStarred: false,
      providerId: cleanMessageId(parsed.messageId || message.headers.get('message-id')),
      inReplyTo,
      references,
      replyTo: replyToList[0] ?? null,
      authStatus,
      isSpam: deliverAsSpam,
    });

    try {
      await enforceRetention(db, username);
    } catch {
      console.error('inbound_retention_failed');
    }
  } catch (err) {
    if (err instanceof HttpError && err.status === 503) {
      message.setReject('451 4.3.0 Temporary mailbox failure, please retry later');
      return;
    }
    console.error('inbound_store_failed');
    message.setReject('451 4.3.0 Temporary mailbox failure, please retry later');
  }
}
