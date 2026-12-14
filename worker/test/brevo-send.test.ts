// =============================================================================
// Brevo adapter: payload shape, error mapping, and the send route using it.
//
// The Brevo endpoint is stubbed, so the real adapter code runs and only the
// network is replaced.
// =============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendViaBrevo } from '../src/send/brevo.ts';
import { configuredSendProvider } from '../src/send/index.ts';
import { h, authed, accountsStub, writeInit, type Seen } from './helpers.ts';

const BREVO_HOST = 'api.brevo.com';

function stubBrevo(status = 201, body: unknown = { messageId: '<msg-1@brevo>' }) {
  return (s: Seen): Response => {
    if (s.url.host === BREVO_HOST) {
      return new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    }
    const accounts = accountsStub(s);
    if (accounts) return accounts;
    return new Response('unexpected', { status: 599 });
  };
}

const baseMail = {
  from: 'Alice <alice@bansify.com>',
  to: ['bob@example.org'],
  cc: [],
  bcc: [],
  subject: 'Invoice',
  text: 'See attached',
  html: '<p>See attached</p>',
};

test('the payload uses Brevo field names and the api-key header', async () => {
  h.stub = stubBrevo();
  await sendViaBrevo('xkeysib-test', baseMail);

  const call = h.seen.find((c) => c.url.host === BREVO_HOST);
  assert.ok(call, 'Brevo was not called');
  assert.equal(call.url.pathname, '/v3/smtp/email');
  assert.equal(call.headers.get('api-key'), 'xkeysib-test', 'Brevo authenticates with api-key, not bearer');

  const payload = JSON.parse(String(call.body)) as Record<string, any>;
  assert.deepEqual(payload.sender, { email: 'alice@bansify.com', name: 'Alice' });
  assert.deepEqual(payload.to, [{ email: 'bob@example.org' }]);
  assert.equal(payload.subject, 'Invoice');
  assert.equal(payload.htmlContent, '<p>See attached</p>');
  assert.equal(payload.textContent, 'See attached');
  assert.equal(payload.cc, undefined, 'empty cc must be omitted');
});

test('attachments travel as base64 with their filename', async () => {
  h.stub = stubBrevo();
  await sendViaBrevo('xkeysib-test', {
    ...baseMail,
    attachments: [
      { filename: 'invoice.txt', type: 'text/plain', content: new TextEncoder().encode('amount 42') },
    ],
  });

  const payload = JSON.parse(String(h.seen.find((c) => c.url.host === BREVO_HOST)?.body)) as Record<string, any>;
  assert.equal(payload.attachment.length, 1);
  assert.equal(payload.attachment[0].name, 'invoice.txt');
  assert.equal(payload.attachment[0].content, Buffer.from('amount 42').toString('base64'));
});

test('threading headers are forwarded', async () => {
  h.stub = stubBrevo();
  await sendViaBrevo('xkeysib-test', { ...baseMail, inReplyTo: '<a@b>', references: '<a@b>' });

  const payload = JSON.parse(String(h.seen.find((c) => c.url.host === BREVO_HOST)?.body)) as Record<string, any>;
  assert.deepEqual(payload.headers, { 'In-Reply-To': '<a@b>', References: '<a@b>' });
});

test('429 becomes provider_rate_limited and 401 becomes send_failed', async () => {
  h.stub = stubBrevo(429, { message: 'daily limit' });
  await assert.rejects(() => sendViaBrevo('xkeysib-test', baseMail), (err: any) => err.status === 429 && err.code === 'provider_rate_limited');

  h.stub = stubBrevo(401, { message: 'Key not found' });
  await assert.rejects(() => sendViaBrevo('bad-key', baseMail), (err: any) => err.status === 502 && err.code === 'send_failed');
});

test('the provider is chosen from config, and a missing key is not a silent fallback', () => {
  assert.equal(configuredSendProvider({ ...h.env, MAIL_SEND_PROVIDER: 'brevo', BREVO_API_KEY: 'xkeysib-1' }), 'brevo');
  assert.equal(configuredSendProvider({ ...h.env, MAIL_SEND_PROVIDER: 'brevo' }), null);
  // Auto-detection prefers Resend, then Brevo.
  assert.equal(configuredSendProvider({ ...h.env, RESEND_API_KEY: 're_1', BREVO_API_KEY: 'xkeysib-1' }), 'resend');
  assert.equal(configuredSendProvider({ ...h.env, RESEND_API_KEY: undefined, BREVO_API_KEY: 'xkeysib-1' }), 'brevo');
});

test('POST /api/mail/send goes through Brevo when it is the configured provider', async () => {
  h.stub = stubBrevo();
  h.env = { ...h.env, MAIL_SEND_PROVIDER: 'brevo', BREVO_API_KEY: 'xkeysib-test', RESEND_API_KEY: undefined };

  const worker = (await import('../src/index.ts')).default;
  const response = await worker.fetch(
    authed('/api/mail/send', writeInit('POST', {
      to: ['bob@example.org'],
      subject: 'Hello',
      body: 'Body text',
    })),
    h.env,
  );

  assert.equal(response.status, 201, `send failed: ${await response.clone().text()}`);
  const body = (await response.json()) as { provider: string; sent: boolean };
  assert.equal(body.provider, 'brevo');
  assert.equal(body.sent, true);

  const brevoCall = h.seen.find((c) => c.url.host === BREVO_HOST);
  assert.ok(brevoCall, 'the mail did not reach Brevo');
  assert.equal(h.seen.some((c) => c.url.host === 'api.resend.com'), false, 'Resend must not be called');
});
