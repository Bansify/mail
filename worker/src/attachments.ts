// =============================================================================
// Authenticated attachment download.
//
// Bytes live in Backblaze B2 under `mail/attachments/<username>/<messageId>/`.
// They are only ever read here: the bucket stays private and every response is
// streamed through the Worker, so reads qualify for the Cloudflare + Backblaze
// Bandwidth Alliance (zero egress) and never leak a signed B2 URL.
// =============================================================================

import type { Env } from './config';
import { Db } from './db';
import { HttpError } from './http';
import * as mail from './mail';
import { b2Configured, b2GetObject, MAIL_PREFIX } from './b2';
import type { AttachmentMeta } from './mail-types';

/** Attachment rows are JSON; an old or malformed value must never 500 a download. */
export function parseAttachmentList(raw: string | null | undefined): AttachmentMeta[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AttachmentMeta[]) : [];
  } catch {
    return [];
  }
}

/** Matches `/api/mail/messages/:id/attachments/:attId`. */
export const ATTACHMENT_PATH = /^\/api\/mail\/messages\/([^/]+)\/attachments\/([^/]+)$/;

/**
 * Serve one attachment for the signed-in mailbox.
 * `username` comes from the caller's session, so a message owned by another
 * mailbox is a 404 before any storage call happens.
 */
export async function handleAttachmentDownload(
  url: URL,
  env: Env,
  username: string,
  rawMessageId: string,
  rawAttachmentId: string,
): Promise<Response> {
  if (!b2Configured(env)) {
    throw new HttpError(503, 'storage_unavailable', 'Attachment storage is not configured.');
  }

  let messageId: string;
  let attachmentId: string;
  try {
    messageId = decodeURIComponent(rawMessageId);
    attachmentId = decodeURIComponent(rawAttachmentId);
  } catch {
    throw new HttpError(400, 'bad_request', 'Malformed attachment path.');
  }

  const id = mail.parseId(messageId);
  const db = await Db.from(env);
  // getMessageRow already filters on to_username, so another mailbox is a 404.
  const row = await mail.getMessageRow(db, username, id);
  const attachment = parseAttachmentList(row.attachments).find((item) => item.id === attachmentId) ?? null;

  // Defence in depth: a key outside this mailbox's prefix is never read.
  const ownedPrefix = `${MAIL_PREFIX}${username}/`;
  if (!attachment || !attachment.key || !attachment.key.startsWith(ownedPrefix)) {
    throw new HttpError(404, 'not_found', 'Attachment not found.');
  }

  const object = await b2GetObject(env, attachment.key);
  if (!object) throw new HttpError(404, 'not_found', 'Attachment not found.');

  // Inline only for raster images: an inline SVG can run script in the page.
  const inlineSafe = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(attachment.type);
  const inline = url.searchParams.get('inline') === '1' && inlineSafe;
  const filename = String(attachment.name || 'attachment').replace(/["\\\r\n]/g, '_');

  return new Response(object.bytes, {
    headers: {
      'content-type': object.contentType,
      'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${filename}"`,
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
    },
  });
}
