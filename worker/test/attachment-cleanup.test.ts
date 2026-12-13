// =============================================================================
// Deleting a message must delete its stored files.
//
// The B2 endpoint is stubbed through the shared harness; the real cleanup code in
// worker/src/attachment-cleanup.ts runs, so a missing hook shows up here.
// =============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Db } from '../src/db.ts';
import { emptyTrash } from '../src/mail-actions.ts';
import { enforceRetention } from '../src/retention.ts';
import { h, authed, accountsStub, writeInit, type Seen } from './helpers.ts';

const B2_HOST = 's3.eu-central-003.backblazeb2.com';

function stubWithBucket() {
  const objects = new Map<string, { bytes: Uint8Array; type: string }>();
  const stub = (s: Seen): Response => {
    if (s.url.host === B2_HOST) {
      const key = decodeURIComponent(s.url.pathname.replace(/^\/[^/]+\//, ''));
      if (s.method === 'DELETE') {
        objects.delete(key);
        return new Response(null, { status: 204 });
      }
      if (s.method === 'PUT') {
        objects.set(key, { bytes: new Uint8Array(), type: 'application/octet-stream' });
        return new Response('', { status: 200 });
      }
      const object = objects.get(key);
      return object
        ? new Response(object.bytes, { status: 200, headers: { 'content-type': object.type } })
        : new Response('missing', { status: 404 });
    }
    if (s.url.host === 'api.resend.com') return Response.json({ id: 're_1' });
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

/** Insert one message with a stored attachment under `folder`. */
async function seedWithAttachment(folder: 'trash' | 'inbox', daysAgo: number): Promise<{ id: string; key: string }> {
  const db = await Db.from(h.env);
  const id = crypto.randomUUID();
  const key = `mail/attachments/alice/${id}/att-1_file.pdf`;
  const receivedAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
  await db.run(
    `INSERT INTO mail_messages
       (id, to_username, from_email, from_name, to_email, cc_emails, bcc_emails, subject, snippet,
        body_text, body_html, body_gzip, size_bytes, attachments, folder, is_read, is_starred, provider_id, received_at)
     VALUES (?, 'alice', 's@example.org', 'S', 'alice@bansify.com', '[]', '[]', 'Hi', 'Hi',
             'Hi', NULL, NULL, 2, ?, ?, 0, 0, NULL, ?)`,
    id,
    JSON.stringify([{ id: 'att-1', name: 'file.pdf', type: 'application/pdf', size: 4, key }]),
    folder,
    receivedAt,
  );
  if (folder === 'trash') {
    await db.run(
      'INSERT INTO mail_meta (message_id, to_username, thread_id, is_spam, trashed_at) VALUES (?, ?, ?, 0, ?)',
      id,
      'alice',
      id,
      receivedAt,
    );
  }
  return { id, key };
}

test('emptying Trash deletes the stored files too', async () => {
  const b2 = stubWithBucket();
  h.stub = b2.stub;
  const env = b2Env();

  const { key } = await seedWithAttachment('trash', 1);
  b2.objects.set(key, { bytes: new Uint8Array([1, 2, 3, 4]), type: 'application/pdf' });

  const db = await Db.from(env);
  const result = await emptyTrash(env, db, 'alice');
  assert.equal(result.deleted, 1);
  assert.equal(b2.objects.has(key), false, 'the object outlived the message');

  const left = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM mail_messages WHERE to_username = ?', 'alice');
  assert.equal(Number(left?.n ?? 0), 0);
});

test('retention purge deletes the stored files of old Trash mail', async () => {
  const b2 = stubWithBucket();
  h.stub = b2.stub;
  const env = b2Env();

  const stale = await seedWithAttachment('trash', 45);
  const fresh = await seedWithAttachment('inbox', 1);
  b2.objects.set(stale.key, { bytes: new Uint8Array([9]), type: 'application/pdf' });
  b2.objects.set(fresh.key, { bytes: new Uint8Array([8]), type: 'application/pdf' });

  const db = await Db.from(env);
  const result = await enforceRetention(env, db, 'alice');
  assert.equal(result.trashPurged, 1);
  assert.equal(b2.objects.has(stale.key), false, 'the purged message kept its file');
  assert.equal(b2.objects.has(fresh.key), true, 'an inbox message lost its file');
});

test('a batch permanent delete clears the files for its ids', async () => {
  const b2 = stubWithBucket();
  h.stub = b2.stub;
  const env = b2Env();

  const { id, key } = await seedWithAttachment('trash', 1);
  b2.objects.set(key, { bytes: new Uint8Array([7]), type: 'application/pdf' });

  const worker = (await import('../src/index.ts')).default;
  const response = await worker.fetch(
    authed('/api/mail/messages/batch', writeInit('POST', { ids: [id], deleteFromTrash: true })),
    env,
  );
  assert.equal(response.status, 200);
  assert.equal(b2.objects.has(key), false, 'the object outlived the deleted row');
});
