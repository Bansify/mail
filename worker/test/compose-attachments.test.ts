// =============================================================================
// Compose attachments: staging upload, caps, ownership and the send handoff.
//
// B2 and Resend are stubbed through the shared harness, so the real SigV4 code
// and the real send path run; only the network is replaced.
// =============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Db } from '../src/db.ts';
import { h, authed, accountsStub, writeInit, type Seen } from './helpers.ts';

const B2_HOST = 's3.eu-central-003.backblazeb2.com';

function stubWithBucket() {
  const objects = new Map<string, { bytes: Uint8Array; type: string }>();

  const stub = (s: Seen): Response => {
    if (s.url.host === B2_HOST) {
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
    }
    if (s.url.host === 'api.resend.com') return Response.json({ id: 're_msg_1' });
    const accounts = accountsStub(s);
    if (accounts) return accounts;
    return new Response('unexpected', { status: 599 });
  };

  return { objects, stub };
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

function uploadRequest(name: string, bytes: Uint8Array, type = 'text/plain'): Request {
  const form = new FormData();
  form.append('file', new File([bytes], name, { type }));
  return authed('/api/mail/attachments', {
    method: 'POST',
    origin: 'https://mail.test',
    body: form,
  });
}

async function stageFile(name: string, bytes: Uint8Array, type = 'text/plain'): Promise<string> {
  const worker = (await import('../src/index.ts')).default;
  const response = await worker.fetch(uploadRequest(name, bytes, type), h.env);
  assert.equal(response.status, 201, `upload failed: ${await response.clone().text()}`);
  const body = (await response.json()) as { attachment: { id: string } };
  return body.attachment.id;
}

test('staging an attachment stores the bytes and a row for the owner', async () => {
  const b2 = stubWithBucket();
  h.stub = b2.stub;
  const env = b2Env();

  const id = await stageFile('notes.txt', new TextEncoder().encode('hello'), 'text/plain');

  const db = await Db.from(env);
  const row = await db.first<{ name: string; size: number; object_key: string }>(
    'SELECT name, size, object_key FROM mail_attachment_uploads WHERE id = ?',
    id,
  );
  assert.ok(row, 'the upload row was not written');
  assert.equal(row.name, 'notes.txt');
  assert.equal(row.size, 5);
  assert.match(row.object_key, /^mail\/staging\/alice\//);
  assert.ok(b2.objects.has(row.object_key), 'the object was not written to staging');
});

test('a file over 10 MB is refused before any upload', async () => {
  const b2 = stubWithBucket();
  h.stub = b2.stub;
  b2Env();

  const worker = (await import('../src/index.ts')).default;
  const big = new Uint8Array(10 * 1024 * 1024 + 1);
  const response = await worker.fetch(uploadRequest('big.bin', big), h.env);
  assert.equal(response.status, 413);
  assert.equal(((await response.json()) as { error: string }).error, 'file_too_large');
  assert.equal(b2.objects.size, 0, 'nothing should reach storage');
});

test('only the owner can delete a staged attachment', async () => {
  const b2 = stubWithBucket();
  h.stub = b2.stub;
  const env = b2Env();

  const id = await stageFile('mine.txt', new TextEncoder().encode('x'));
  const db = await Db.from(env);

  // Another mailbox's id is a 404, and the row survives.
  const worker = (await import('../src/index.ts')).default;
  const foreign = await worker.fetch(
    authed(`/api/mail/attachments/${encodeURIComponent('00000000-0000-4000-8000-000000000000')}`, {
      method: 'DELETE',
      origin: 'https://mail.test',
    }),
    env,
  );
  assert.equal(foreign.status, 404);
  const stillThere = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM mail_attachment_uploads WHERE id = ?', id);
  assert.equal(Number(stillThere?.n ?? 0), 1);

  const own = await worker.fetch(
    authed(`/api/mail/attachments/${encodeURIComponent(id)}`, { method: 'DELETE', origin: 'https://mail.test' }),
    env,
  );
  assert.equal(own.status, 200);
  const gone = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM mail_attachment_uploads WHERE id = ?', id);
  assert.equal(Number(gone?.n ?? 0), 0);
});

test('sending promotes the file, base64s it for the provider and clears staging', async () => {
  const b2 = stubWithBucket();
  h.stub = b2.stub;
  const env = b2Env();

  const id = await stageFile('invoice.txt', new TextEncoder().encode('amount 42'));
  const db = await Db.from(env);
  const staged = await db.first<{ object_key: string }>(
    'SELECT object_key FROM mail_attachment_uploads WHERE id = ?',
    id,
  );
  assert.ok(staged);
  // Give the staged object real bytes: the send reads them back.
  b2.objects.set(staged.object_key, { bytes: new TextEncoder().encode('amount 42'), type: 'text/plain' });

  const worker = (await import('../src/index.ts')).default;
  const response = await worker.fetch(
    authed('/api/mail/send', writeInit('POST', {
      to: ['bob@example.org'],
      subject: 'Invoice',
      body: 'See attached',
      attachmentIds: [id],
    })),
    env,
  );
  assert.equal(response.status, 201, `send failed: ${await response.clone().text()}`);
  const sent = (await response.json()) as { id: string };

  // The provider payload carried the bytes as base64.
  const resend = h.seen.find((call) => call.url.host === 'api.resend.com');
  assert.ok(resend?.body, 'no Resend call was made');
  const payload = JSON.parse(resend.body) as { attachments?: Array<{ filename: string; content: string }> };
  assert.equal(payload.attachments?.length, 1);
  assert.equal(payload.attachments?.[0].filename, 'invoice.txt');
  assert.equal(payload.attachments?.[0].content, Buffer.from('amount 42').toString('base64'));

  // The object moved to the sent message's prefix and staging is empty.
  assert.equal(b2.objects.has(staged.object_key), false, 'the staging object survived the send');
  const promoted = `mail/attachments/alice/${sent.id}/`;
  assert.equal([...b2.objects.keys()].some((key) => key.startsWith(promoted)), true);

  const row = await db.first<{ attachments: string }>(
    'SELECT attachments FROM mail_messages WHERE id = ?',
    sent.id,
  );
  const list = JSON.parse(String(row?.attachments)) as Array<{ key: string; name: string }>;
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'invoice.txt');
  assert.equal(list[0].key.startsWith(promoted), true);

  const remaining = await db.first<{ n: number }>(
    'SELECT COUNT(*) AS n FROM mail_attachment_uploads WHERE username = ?',
    'alice',
  );
  assert.equal(Number(remaining?.n ?? 0), 0);
});

test('an unknown attachment id stops the send with 404', async () => {
  const b2 = stubWithBucket();
  h.stub = b2.stub;
  b2Env();

  const worker = (await import('../src/index.ts')).default;
  const response = await worker.fetch(
    authed('/api/mail/send', writeInit('POST', {
      to: ['bob@example.org'],
      subject: 'Hi',
      body: 'Body',
      attachmentIds: ['00000000-0000-4000-8000-000000000000'],
    })),
    h.env,
  );
  assert.equal(response.status, 404);
  assert.equal(((await response.json()) as { error: string }).error, 'attachment_not_found');
  assert.equal(h.seen.some((call) => call.url.host === 'api.resend.com'), false, 'nothing should be sent');
});
