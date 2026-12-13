// =============================================================================
// Outbound mail through Brevo (https://api.brevo.com/v3/smtp/email).
//
// The Brevo API key lives ONLY in the Worker (wrangler secret). The browser
// never talks to Brevo. The sender domain must be authenticated in Brevo
// (SPF/DKIM records on APP_DOMAIN's zone, see docs/SETUP.md).
//
// This adapter is one of several: `send/index.ts` picks it when the key is the
// configured provider, so switching providers never touches the route.
// =============================================================================

import { HttpError } from '../http';
import type { OutboundMail } from './types';

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/** Brevo wants the sender and every recipient as a { name?, email } object. */
function contact(address: string): { name?: string; email: string } {
  const match = address.match(/^\s*(.*?)\s*<([^<>\s]+)>\s*$/);
  if (!match) return { email: address };
  const name = match[1].replace(/^"|"$/g, '');
  return name ? { name, email: match[2] } : { email: match[2] };
}

export async function sendViaBrevo(apiKey: string, mail: OutboundMail): Promise<string> {
  const headers: Record<string, string> = {};
  if (mail.inReplyTo) headers['In-Reply-To'] = mail.inReplyTo;
  if (mail.references) headers.References = mail.references;

  const payload: Record<string, unknown> = {
    sender: contact(mail.from),
    to: mail.to.map(contact),
    subject: mail.subject || '(no subject)',
    textContent: mail.text,
    htmlContent: mail.html,
  };
  if (mail.cc.length) payload.cc = mail.cc.map(contact);
  if (mail.bcc.length) payload.bcc = mail.bcc.map(contact);
  if (Object.keys(headers).length) payload.headers = headers;

  let res: Response;
  try {
    res = await fetch(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new HttpError(502, 'send_failed', 'Could not reach the mail provider. Please try again.');
  }

  if (!res.ok) {
    // Log the status only. The body can contain account hints, so keep it out of logs.
    console.error('brevo_error', res.status);
    if (res.status === 429) {
      throw new HttpError(429, 'provider_rate_limited', 'Mail provider is busy. Please try again later.');
    }
    throw new HttpError(502, 'send_failed', 'The mail provider rejected this message.');
  }

  const body = (await res.json().catch(() => null)) as { messageId?: string } | null;
  return body?.messageId ?? '';
}
