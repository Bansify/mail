// =============================================================================
// Backblaze B2 attachments: inbound storage, authenticated download, inline
// rules and the honest "not stored" path.
//
// The B2 endpoint is stubbed through the shared harness (`h.stub`), so the real
// SigV4 code in worker/src/b2.ts runs and only the network is replaced.
// =============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Db } from '../src/db.ts';
import { readConfig } from '../src/config.ts';
import { handleInbound } from '../src/inbound.ts';
import { h, inboundMessage, authed, fullStub, type Seen } from './helpers.ts';

const B2_HOST = 's3.eu-central-003.backblazeb2.com';

/** In-memory bucket plus the requests that reached it. */
function b2Stub() {
  const objects = new Map<string, { bytes: Uint8Array; type: string }>();
  const calls: Seen[] = [];

  const stub = (s: Seen): Response => {
    if (s.url.host !== B2_HOST) return fullStub(s);
    calls.push(s);
    const key = decodeURIComponent(s.url.pathname.replace(/^\/[^/]+\//, ''));
    if (s.method === 'PUT') {
      objects.set(key, { bytes: new Uint8Array(), type: s.headers.get('content-type') || 'application/octet-stream' });
      return new Response('', { status: 200, headers: { etag: '"abc"' } });
    }
    if (s.method === 'DELETE') {
      objects.delete(key);
      return new Response(null, { status: 204 });
    }
    const object = objects.get(key);
    if (!object) return new Response('missing', { status: 404 });
    return new Response(object.bytes, { status: 200, headers: { 'content-type': object.type } });
  };

  return { objects, calls, stub };
}

function b2Env() {
  h.env = {
    ...h.env,
    B2_ENDPOINT: B2_HOST,
    B2_REGION: 'eu-central-003',
    B2_BUCKET: 'bansify',
    B2_KEY_ID: 'test-key-id',
    B2_APPLICATION_KEY: 'test-application-key',
  };
  return h.env;
}

async function attachmentRow(username: string): Promise<{ id: string; attachments: string }> {
  const db = await Db.from(h.env);
  const row = await db.first<{ id: string; attachments: string }>(
    'SELECT id, attachments FROM mail_messages WHERE to_username = ? ORDER BY received_at DESC LIMIT 1',
    username,
  );
  assert.ok(row, 'no message row was written');
  return row;
}

test('inbound mail stores attachment bytes under the mailbox prefix', async () => {
  const b2 = b2Stub();
  h.stub = b2.stub;
  const env = b2Env();

  const { msg, rejected } = inboundMessage('pawan@bansify.com');
  await handleInbound(msg, readConfig(env), env);
  assert.equal(rejected(), null, 'the message should not be rejected');

  const row = await attachmentRow('pawan');
  const attachments = JSON.parse(row.attachments) as Array<Record<string, unknown>>;
  assert.equal(attachments.length, 1, 'the PDF part should be recorded');
  const [attachment] = attachments;
  assert.equal(attachment.name, 'invoice.pdf');
  assert.equal(attachment.type, 'application/pdf');
  assert.ok(attachment.id, 'a stored attachment needs an id');
  assert.match(String(attachment.key), new RegExp(`^mail/attachments/pawan/${row.id}/`));
  assert.equal(attachment.skippedReason, undefined);

  // The upload was signed and path-style, and never carried the secret.
  const put = b2.calls.find((call) => call.method === 'PUT');
  assert.ok(put, 'no PUT reached B2');
  assert.equal(put.url.pathname.startsWith('/bansify/mail/attachments/pawan/'), true);
  assert.match(String(put.headers.get('authorization')), /^AWS4-HMAC-SHA256 Credential=test-key-id\//);
  assert.equal(put.url.href.includes('test-application-key'), false);
});

test('a download is authenticated, private and never inline for a PDF', async () => {
  const b2 = b2Stub();
  h.stub = b2.stub;
  const env = b2Env();

  const { msg } = inboundMessage('alice@bansify.com');
  await handleInbound(msg, readConfig(env), env);
  const row = await attachmentRow('alice');
  const [attachment] = JSON.parse(row.attachments) as Array<{ id: string; key: string }>;

  // Store real bytes so the response can be compared.
  b2.objects.set(attachment.key, { bytes: new TextEncoder().encode('%PDF-1.4 test'), type: 'application/pdf' });

  const url = `/api/mail/messages/${encodeURIComponent(row.id)}/attachments/${encodeURIComponent(attachment.id)}`;
  const response = await (await import('../src/index.ts')).default.fetch(authed(url), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-disposition')?.startsWith('attachment;'), true);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('cache-control'), 'private, max-age=3600');
  assert.equal(await response.text(), '%PDF-1.4 test');

  // Even with ?inline=1 a PDF stays a download.
  const inline = await (await import('../src/index.ts')).default.fetch(authed(`${url}?inline=1`), env);
  assert.equal(inline.headers.get('content-disposition')?.startsWith('attachment;'), true);
});

test('only raster images may render inline', async () => {
  const b2 = b2Stub();
  h.stub = b2.stub;
  const env = b2Env();

  const db = await Db.from(env);
  const id = crypto.randomUUID();
  const png = { id: 'png-1', key: 'mail/attachments/alice/msg/png-1_a.png', name: 'a.png', type: 'image/png', size: 4 };
  const svg = { id: 'svg-1', key: 'mail/attachments/alice/msg/svg-1_a.svg', name: 'a.svg', type: 'image/svg+xml', size: 4 };
  await db.run(
    `INSERT INTO mail_messages
       (id, to_username, from_email, from_name, to_email, cc_emails, bcc_emails, subject, snippet,
        body_text, body_html, body_gzip, size_bytes, attachments, folder, is_read, is_starred, provider_id, received_at)
     VALUES (?, 'alice', 's@example.org', 'S', 'alice@bansify.com', '[]', '[]', 'Hi', 'Hi',
             'Hi', NULL, NULL, 2, ?, 'inbox', 0, 0, NULL, ?)`,
    id,
    JSON.stringify([png, svg]),
    new Date().toISOString(),
  );
  b2.objects.set(png.key, { bytes: new Uint8Array([137, 80, 78, 71]), type: 'image/png' });
  b2.objects.set(svg.key, { bytes: new TextEncoder().encode('<svg/>'), type: 'image/svg+xml' });

  const worker = (await import('../src/index.ts')).default;
  const pngResponse = await worker.fetch(
    authed(`/api/mail/messages/${id}/attachments/png-1?inline=1`),
    env,
  );
  assert.equal(pngResponse.headers.get('content-disposition')?.startsWith('inline;'), true);

  const svgResponse = await worker.fetch(
    authed(`/api/mail/messages/${id}/attachments/svg-1?inline=1`),
    env,
  );
  assert.equal(svgResponse.headers.get('content-disposition')?.startsWith('attachment;'), true);
});

test('another mailbox cannot download the attachment', async () => {
  const b2 = b2Stub();
  h.stub = b2.stub;
  const env = b2Env();

  const db = await Db.from(env);
  const id = crypto.randomUUID();
  await db.run(
    `INSERT INTO mail_messages
       (id, to_username, from_email, from_name, to_email, cc_emails, bcc_emails, subject, snippet,
        body_text, body_html, body_gzip, size_bytes, attachments, folder, is_read, is_starred, provider_id, received_at)
     VALUES (?, 'bob', 's@example.org', 'S', 'bob@bansify.com', '[]', '[]', 'Hi', 'Hi',
             'Hi', NULL, NULL, 2, ?, 'inbox', 0, 0, NULL, ?)`,
    id,
    JSON.stringify([{ id: 'a1', key: 'mail/attachments/bob/msg/a1_x.pdf', name: 'x.pdf', type: 'application/pdf', size: 4 }]),
    new Date().toISOString(),
  );

  const worker = (await import('../src/index.ts')).default;
  const response = await worker.fetch(authed(`/api/mail/messages/${id}/attachments/a1`), env);
  assert.equal(response.status, 404);
});

test('without B2 configuration the metadata is kept and downloads say why', async () => {
  h.stub = fullStub;
  const env = h.env; // no B2_* values

  const { msg, rejected } = inboundMessage('alice@bansify.com');
  await handleInbound(msg, readConfig(env), env);
  assert.equal(rejected(), null, 'the body must still be delivered');

  const row = await attachmentRow('alice');
  const [attachment] = JSON.parse(row.attachments) as Array<Record<string, unknown>>;
  assert.equal(attachment.name, 'invoice.pdf');
  assert.equal(attachment.skippedReason, 'storage_off');
  assert.equal(attachment.key, undefined);

  const worker = (await import('../src/index.ts')).default;
  const response = await worker.fetch(
    authed(`/api/mail/messages/${row.id}/attachments/missing`),
    env,
  );
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'storage_unavailable');
});
