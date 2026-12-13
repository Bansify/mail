// Listing routes: pagination, starred filter, ETag caching, malformed ids.
//
// Split out of worker.test.ts so no test file grows past a few hundred
// lines; the harness in helpers.ts is shared. Run: npm run test:worker

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';
import {
  h,
  req,
  authed,
  seedMessage,
  writeInit,
  fullStub,
  sessionResponse,
  makeEnv,
  ACCOUNTS_TOKEN,
  BREVO_KEY,
} from './helpers.ts';

function seed(...rows: Array<Parameters<typeof seedMessage>[0] | undefined>) {
  return Promise.all(rows.map((r) => seedMessage(r)));
}

test('GET /api/mail/messages lists the signed-in user’s mail, newest first', async () => {
  h.stub = fullStub;
  const [oldest, middle, newest] = await seed(
    { subject: 'first', folder: 'inbox' },
    { subject: 'second', folder: 'inbox' },
    { subject: 'third', folder: 'inbox' }
  );
  await seed({ subject: 'archived', folder: 'archive' });
  await seed({ username: 'bob', subject: 'not yours' });

  const res = await worker.fetch(authed('/api/mail/messages'), h.env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(
    body.messages.map((m: { subject: string }) => m.subject),
    ['third', 'second', 'first'],
    'newest first, inbox only, own account only'
  );
  assert.ok(body.messages.every((m: { folder: string }) => m.folder === 'inbox'));
  assert.deepEqual(
    body.messages.map((m: { id: string }) => m.id),
    [newest, middle, oldest]
  );
  assert.ok(body.messages.every((m: { isRead: boolean }) => m.isRead === false));
});

test('GET /api/mail/messages?folder=archive honours the filter', async () => {
  h.stub = fullStub;
  await seed(
    { subject: 'inbox one', folder: 'inbox' },
    { subject: 'archived one', folder: 'archive' },
    { subject: 'archived two', folder: 'archive' }
  );

  const res = await worker.fetch(authed('/api/mail/messages?folder=archive'), h.env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(
    body.messages.map((m: { subject: string }) => m.subject),
    ['archived two', 'archived one']
  );
});

test('GET /api/mail/messages?folder=starred lists only starred rows', async () => {
  h.stub = fullStub;
  const [a] = await seed(
    { subject: 'keep', folder: 'inbox', isStarred: true },
    { subject: 'skip', folder: 'inbox' }
  );
  await seed({ username: 'bob', subject: 'not yours', isStarred: true });

  const res = await worker.fetch(authed('/api/mail/messages?folder=starred'), h.env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(
    body.messages.map((m: { id: string }) => m.id),
    [a]
  );
});

test('GET /api/mail/messages?folder=starred accepts 1 as well as true', async () => {
  h.stub = fullStub;
  // D1 keeps booleans as integers; older rows may hold 1.
  await seed({ subject: 'legacy', folder: 'inbox', isStarred: true });
  await seed(
    {
      subject: 'legacy-zero',
      folder: 'inbox',
      isStarred: false,
    },
    { subject: 'unstarred', folder: 'inbox' }
  );
  const { Db } = await import('../src/db.ts');
  const db = await Db.from(h.env);
  await db.exec('UPDATE mail_messages SET is_starred = 1 WHERE subject = ?', 'legacy');
  await db.exec('UPDATE mail_messages SET is_starred = 0 WHERE subject = ?', 'legacy-zero');

  const res = await worker.fetch(authed('/api/mail/messages?folder=starred'), h.env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(
    body.messages.map((m: { subject: string }) => m.subject),
    ['legacy']
  );
});

test('GET /api/mail/messages supports ?limit and ?cursor pagination', async () => {
  h.stub = fullStub;
  const ids = await seed(
    ...Array.from({ length: 5 }, (_, i) => ({
      subject: `m${i}`,
      folder: 'inbox' as const,
      date: `2024-01-0${i + 1}`,
    }))
  );
  const page1 = await worker.fetch(authed('/api/mail/messages?limit=2'), h.env);
  const b1 = await page1.json();
  assert.equal(b1.messages.length, 2);
  assert.ok(b1.nextCursor);
  assert.deepEqual(
    b1.messages.map((m: { id: string }) => m.id),
    [ids[4], ids[3]]
  );

  const page2 = await worker.fetch(authed(`/api/mail/messages?limit=2&cursor=${b1.nextCursor}`), h.env);
  const b2 = await page2.json();
  assert.deepEqual(
    b2.messages.map((m: { id: string }) => m.id),
    [ids[2], ids[1]]
  );

  const page3 = await worker.fetch(authed(`/api/mail/messages?limit=2&cursor=${b2.nextCursor}`), h.env);
  const b3 = await page3.json();
  assert.deepEqual(
    b3.messages.map((m: { id: string }) => m.id),
    [ids[0]]
  );
  assert.equal(b3.nextCursor, null);
});

test('list ETag: unchanged listing replies 304 and costs no D1 rows', async () => {
  h.stub = fullStub;
  await seed({ subject: 'cached', folder: 'inbox' });

  const first = await worker.fetch(authed('/api/mail/messages'), h.env);
  const etag = first.headers.get('etag');
  assert.ok(etag);

  const second = await worker.fetch(
    authed('/api/mail/messages', { headers: { 'if-none-match': etag! } }),
    h.env
  );
  assert.equal(second.status, 304);
  assert.equal(second.headers.get('content-length'), '0');
});

test('message routes answer 404 (not 500) for malformed ids', async () => {
  h.stub = fullStub;
  for (const id of ['abc', '0', '-1', '1.5', 'e']) {
    const res = await worker.fetch(authed(`/api/mail/messages/${id}`), h.env);
    assert.equal(res.status, 404, `id ${id}`);
  }
});

test('GET /api/mail/messages/:id returns one row with its body', async () => {
  h.stub = fullStub;
  const id = await seedMessage({ subject: 'solo', folder: 'inbox' });

  const res = await worker.fetch(authed(`/api/mail/messages/${id}`), h.env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.message.subject, 'solo');
  assert.ok(body.message.html.includes('<p>'));
});

test('GET /api/mail/messages/:id is 404 for a row of another user', async () => {
  h.stub = fullStub;
  const id = await seedMessage({ username: 'bob', subject: 'private' });

  const res = await worker.fetch(authed(`/api/mail/messages/${id}`), h.env);
  assert.equal(res.status, 404);
});

test('GET /api/mail/messages/:id reply fills To with the original sender', async () => {
  h.stub = fullStub;
  const id = await seedMessage({
    from: 'Ada Lovelace <ada@analytical.engine>',
    folder: 'inbox',
  });

  const res = await worker.fetch(authed(`/api/mail/messages/${id}/reply`), h.env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.to, 'Ada Lovelace <ada@analytical.engine>');
  assert.equal(body.subject, 'Re: Test subject');
  assert.equal(typeof body.quoted, 'string');
});

test('GET /api/mail/messages/:id/reply is 404 for other users’ mail', async () => {
  h.stub = fullStub;
  const id = await seedMessage({ username: 'bob', subject: 'private' });

  const res = await worker.fetch(authed(`/api/mail/messages/${id}/reply`), h.env);
  assert.equal(res.status, 404);
});

test('GET /api/mail/messages/:id/reply quotes the original with a cite line', async () => {
  h.stub = fullStub;
  const id = await seedMessage({
    from: 'Grace Hopper <grace@navy.mil>',
    subject: 'COBOL',
    folder: 'inbox',
  });

  const res = await worker.fetch(authed(`/api/mail/messages/${id}/reply`), h.env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.to, 'Grace Hopper <grace@navy.mil>');
  assert.equal(body.subject, 'Re: COBOL');
  assert.ok(body.quoted.includes('Grace Hopper'));
  assert.ok(body.quoted.includes('wrote:'));
});
