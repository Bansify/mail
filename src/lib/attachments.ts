// Helpers for attachments in the reader: human sizes, honest notes when the
// bytes are missing, the account suffix for same-origin downloads, and the
// rewrite that turns `cid:` placeholders into Worker-proxied image URLs.

import type { EmailAttachment, EmailMessage } from '../types/email';

/** "1.2 MB" style size. Accepts the Worker's byte count or a legacy string. */
export function formatBytes(size: number | string): string {
  if (typeof size === 'string') return size;
  if (!Number.isFinite(size) || size <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = size;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value >= 10 || unit === 0 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[unit]}`;
}

/** Plain words for `skippedReason`, so the reader never shows a raw code. */
export function skippedReasonText(reason: string | undefined): string {
  switch (reason) {
    case 'too_large':
      return 'too large to store';
    case 'too_many':
      return 'over the per-message limit';
    case 'upload_failed':
      return 'upload failed';
    case 'storage_off':
      return 'storage not configured';
    default:
      return 'not stored';
  }
}

/** `/u/<n>/` pages carry the account slot; the Worker reads it for the right mailbox. */
export function authuserSuffix(): string {
  if (typeof window === 'undefined') return '';
  const match = window.location.pathname.match(/^\/u\/(\d)(?:\/|$)/);
  return match ? `&authuser=${match[1]}` : '';
}

/** Build the same-origin URL that streams one attachment back through the Worker. */
export function attachmentUrl(messageId: string, attachmentId: string, inline = false): string {
  const base = `/api/mail/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`;
  return inline ? `${base}?inline=1${authuserSuffix()}` : `${base}${authuserSuffix().replace('&', '?')}`;
}

function bareContentId(value: string): string {
  return value.replace(/^cid:/i, '').replace(/[<>\s]/g, '');
}

/**
 * Replace `data-cid-src="cid:..."` placeholders (left by the sanitizer) with the
 * proxied URL of the matching inline part. Anything unmatched keeps the
 * placeholder, so no image silently points at the internet.
 */
export function resolveInlineImages(html: string, email: EmailMessage): string {
  if (!html || !email.attachments.length) return html;

  const byContentId = new Map<string, EmailAttachment>();
  for (const attachment of email.attachments) {
    if (attachment.id && attachment.key && attachment.contentId) {
      byContentId.set(bareContentId(attachment.contentId), attachment);
    }
  }
  if (byContentId.size === 0) return html;

  return html.replace(/data-cid-src=(["'])([\s\S]*?)\1/gi, (whole, quote: string, raw: string) => {
    const attachment = byContentId.get(bareContentId(raw.trim()));
    if (!attachment?.id) return whole;
    return `src=${quote}${attachmentUrl(email.id, attachment.id, true)}${quote}`;
  });
}
