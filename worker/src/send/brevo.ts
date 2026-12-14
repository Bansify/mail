// =============================================================================
// Outbound mail through Brevo's transactional API.
//
// Endpoint: POST https://api.brevo.com/v3/smtp/email
// Auth:     `api-key` header (NOT bearer). Use the xkeysib- API key, never the
//           xsmtpsib- SMTP key: SMTP keys only work over SMTP.
//
// Free plan: 300 emails/day, up to 1,000 held in a retry queue when the daily
// limit is crossed. There is no monthly cap.
//
// Like the other adapters, this file only turns `OutboundMail` into Brevo's JSON
// and maps failures onto Mail's own error codes; the route stays provider-blind.
// =============================================================================

import { HttpError } from '../http';
import { toBase64 } from '../compose-attachments';
import type { OutboundMail } from './types';

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

interface BrevoAddress {
  email: string;
  name?: string;
}

/** "Ada Lovelace <ada@example.com>" or a bare address. */
function toAddress(raw: string): BrevoAddress {
  const text = String(raw ?? '').trim();
  const angled = text.match(/^(.*)<([^>]+)>$/);
  if (angled) {
    const name = angled[1].trim().replace(/^"|"$/g, '');
    const email = angled[2].trim();
    return name ? { email, name } : { email };
  }
  return { email: text };
}

export async function sendViaBrevo(apiKey: string, mail: OutboundMail): Promise<string> {
  const payload: Record<string, unknown> = {
    sender: toAddress(mail.from),
    to: mail.to.map(toAddress),
    subject: mail.subject || '(no subject)',
    htmlContent: mail.html,
    textContent: mail.text,
  };
  if (mail.cc.length) payload.cc = mail.cc.map(toAddress);
  if (mail.bcc.length) payload.bcc = mail.bcc.map(toAddress);

  const headers: Record<string, string> = {};
  if (mail.inReplyTo) headers['In-Reply-To'] = mail.inReplyTo;
  if (mail.references) headers.References = mail.references;
  if (Object.keys(headers).length) payload.headers = headers;

  if (mail.attachments?.length) {
    payload.attachment = mail.attachments.map((file) => ({
      name: file.filename,
      content: toBase64(file.content),
    }));
  }

  let res: Response;
  try {
    res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new HttpError(502, 'send_failed', 'Could not reach the mail provider. Please try again.');
  }

  if (!res.ok) {
    // Status only: the body can echo the recipient address back.
    console.error('brevo_error', res.status);
    if (res.status === 429) {
      throw new HttpError(429, 'provider_rate_limited', 'Mail provider is busy. Please try again later.');
    }
    if (res.status === 401 || res.status === 403) {
      // A rejected key is a deployment problem, not the sender's fault.
      throw new HttpError(502, 'send_failed', 'The mail provider rejected this message.');
    }
    throw new HttpError(502, 'send_failed', 'The mail provider rejected this message.');
  }

  const body = (await res.json().catch(() => null)) as { messageId?: string } | null;
  return body?.messageId ?? '';
}
