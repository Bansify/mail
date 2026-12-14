// =============================================================================
// Mail bugfix handoff: the bulk update must survive 100 ids, and the Files
// filter must reach the server instead of filtering the loaded page.
// =============================================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Db } from '../src/db.ts';
import { h, authed, accountsStub, seedMessage, writeInit, type Seen } from './helpers.ts';

function stub() {
  return (s: Seen): Response => {
    const accounts = accountsStub(s);
    if (accounts) return accounts;
    return new Response('unexpected', { status: 599 });
  };
}

/** Bug 3.5 — 100 ids used to bind 102-103 parameters and D1 rejected the statement. */
test('a 100-id bulk update succeeds and touches every row', async () => {
  h.stub = stub();
  const db = await Db.from(h.env);

  const ids: string[] = [];
  for (let i = 0; i < 100; i += 1) {
    ids.push(await seedMessage({ subject: `bulk-${i}`, folder: 'inbox' }));
  }

  const worker = (await import('../src/index.ts')).default;
  const response = await worker.fetch(
    authed('/api/mail/messages/batch', writeInit('POST', { ids, isRead: true })),
    h.env,
  );
  assert.equal(response.status, 200, `batch failed: ${await response.clone().text()}`);
  const body = (await response.json()) as { updated: number };
  assert.equal(body.updated, 100, 'every id must be updated, not just the first chunk');

  const unread = await db.first<{ n: number }>(
    "SELECT COUNT(*) AS n FROM mail_messages WHERE to_username = 'alice' AND is_read = 0 AND id IN (" +
      ids.map(() => '?').join(',') + ')',
    ...ids,
  );
  assert.equal(Number(unread?.n ?? 0), 0, 'some rows were left unread');
});

/** Bug 3.4 — `hasAttachment=1` must be a server filter, not a client-side page filter. */
test('the Files filter is applied by the server', async () => {
  h.stub = stub();
  const db = await Db.from(h.env);

  const withFile = await seedMessage({ subject: 'has a file', folder: 'inbox' });
  await seedMessage({ subject: 'no file', folder: 'inbox' });
  await db.run(
    "UPDATE mail_messages SET attachments = ? WHERE id = ?",
    JSON.stringify([{ id: 'a1', name: 'x.pdf', type: 'application/pdf', size: 10, key: 'mail/attachments/alice/x/a1_x.pdf' }]),
    withFile,
  );

  const worker = (await import('../src/index.ts')).default;
  const response = await worker.fetch(
    authed('/api/mail/messages?folder=inbox&hasAttachment=1&limit=50'),
    h.env,
  );
  assert.equal(response.status, 200);
  const body = (await response.json()) as { messages: Array<{ id: string; subject: string }> };
  assert.equal(body.messages.length, 1, 'the filter must drop messages without attachments');
  assert.equal(body.messages[0].id, withFile);
});
