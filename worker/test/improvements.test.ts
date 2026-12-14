// Regression tests for backend security, threading, preferences, retention & search improvements.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.ts';
import { Db } from '../src/db.ts';
import { enforceRetention } from '../src/retention.ts';
import { h, MAIL_ORIGIN, req, authed, writeInit, seedMessage, fullStub, inboundMessage } from './helpers.ts';

function customInbound(from: string, to: string, subject: string, text: string): ForwardableEmailMessage {
  const rawText = [
    `From: Sender <${from}>`,
    `To: ${to}`,
    `Subject: ${subject}`,
    `Message-ID: <${crypto.randomUUID()}@example.org>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    text,
  ].join('\r\n');
  return {
    from,
    to,
    rawSize: rawText.length,
    raw: new Response(rawText).body!,
    headers: new Headers(),
    setReject: () => undefined,
  } as unknown as ForwardableEmailMessage;
}

test('CSRF guard rejects non-Bearer Authorization headers without matching Origin', async () => {
  h.stub = fullStub;
  const id = await seedMessage();
  const res = await worker.fetch(
    req(`/api/mail/messages/${id}`, {
      method: 'PATCH',
      cookie: 'gothwad_at=good',
      origin: 'https://evil.example',
      headers: { authorization: 'Basic Zm9vOmJhcg==', 'content-type': 'application/json' },
      body: JSON.stringify({ isStarred: true }),
    }),
    h.env
  );
  assert.equal(res.status, 403);
});

test('daily send quota cannot be bypassed by deleting Sent messages', async () => {
  h.stub = fullStub;
  for (let i = 0; i < 2; i += 1) {
    const res = await worker.fetch(
      authed('/api/mail/send', writeInit('POST', { to: ['bob@example.com'], subject: `Hi ${i}`, body: 'Hello' })),
      h.env
    );
    assert.equal(res.status, 201);
  }

  // Delete all Sent messages + empty Trash.
  const sentRes = await worker.fetch(authed('/api/mail/messages?folder=sent'), h.env);
  const sentJson = await sentRes.json();
  for (const m of sentJson.messages) {
    await worker.fetch(authed(`/api/mail/messages/${m.id}`, writeInit('PATCH', { moveToTrash: true })), h.env);
  }
  await worker.fetch(authed('/api/mail/trash', writeInit('DELETE', {})), h.env);

  // 3rd send on the same UTC day must still hit 429 daily_limit_reached.
  const third = await worker.fetch(
    authed('/api/mail/send', writeInit('POST', { to: ['bob@example.com'], subject: 'Bypass?', body: 'No' })),
    h.env
  );
  assert.equal(third.status, 429);
  const body = await third.json();
  assert.equal(body.error, 'daily_limit');
});

test('trash retention uses trashed_at rather than original received_at and spares Archive', async () => {
  h.stub = fullStub;

  // Received 45 days ago, trashed RIGHT NOW -> must survive retention.
  const freshTrashId = await seedMessage({ daysAgo: 45, subject: 'Just Trashed' });
  await worker.fetch(authed(`/api/mail/messages/${freshTrashId}`, writeInit('PATCH', { moveToTrash: true })), h.env);

  // Received 45 days ago, Archived -> must survive retention.
  const archivedId = await seedMessage({ daysAgo: 45, subject: 'Kept Archive' });
  await worker.fetch(authed(`/api/mail/messages/${archivedId}`, writeInit('PATCH', { moveToArchive: true })), h.env);

  // Received and trashed 45 days ago -> must be purged.
  const staleTrashId = await seedMessage({ daysAgo: 45, folder: 'trash', subject: 'Expired Trash' });
  const db = await Db.from(h.env);
  await enforceRetention(h.env, db, 'alice');

  const trashRes = await worker.fetch(authed('/api/mail/messages?folder=trash'), h.env);
  const trashIds = (await trashRes.json()).messages.map((m: { id: string }) => m.id);
  assert.ok(trashIds.includes(freshTrashId), 'recently trashed mail stays 30 days');
  assert.ok(!trashIds.includes(staleTrashId), 'stale trash older than 30 days is purged');

  const archRes = await worker.fetch(authed('/api/mail/messages?folder=archive'), h.env);
  const archIds = (await archRes.json()).messages.map((m: { id: string }) => m.id);
  assert.ok(archIds.includes(archivedId), 'archive mail stays even when old');
});

test('subaddressing +tag delivers to base user and blocked senders route to Spam', async () => {
  h.stub = fullStub;
  const prefsRes = await worker.fetch(
    authed(
      '/api/mail/preferences',
      writeInit('PATCH', {
        blockedSenders: ['Blocked@Spam.Example'],
        signature: 'Best, Alice',
        undoSendSeconds: 10,
      })
    ),
    h.env
  );
  assert.equal(prefsRes.status, 200);
  const prefsBody = await prefsRes.json();
  assert.deepEqual(prefsBody.preferences.blockedSenders, ['blocked@spam.example']);
  assert.equal(prefsBody.preferences.signature, 'Best, Alice');
  assert.equal(prefsBody.preferences.undoSendSeconds, 10);

  const tagged = inboundMessage('alice+receipts@bansify.com');
  await worker.email(tagged.msg, h.env);
  assert.equal(tagged.rejected(), null);

  await worker.email(
    customInbound('blocked@spam.example', 'alice@bansify.com', 'Buy Cheap Widgets', 'Spam content'),
    h.env
  );

  const inboxRes = await worker.fetch(authed('/api/mail/messages?folder=inbox'), h.env);
  const inboxSubjects = (await inboxRes.json()).messages.map((m: { subject: string }) => m.subject);
  assert.ok(inboxSubjects.includes('Invoice for October'));
  assert.ok(!inboxSubjects.includes('Buy Cheap Widgets'));

  const spamRes = await worker.fetch(authed('/api/mail/messages?folder=spam'), h.env);
  const spamMessages = (await spamRes.json()).messages;
  assert.equal(spamMessages.length, 1);
  assert.equal(spamMessages[0].subject, 'Buy Cheap Widgets');
  assert.equal(spamMessages[0].folder, 'spam');
});

test('batch endpoint rejects conflicting operations and threads endpoint returns conversation', async () => {
  h.stub = fullStub;
  const id = await seedMessage({ subject: 'Hello Thread' });
  const badBatch = await worker.fetch(
    authed('/api/mail/messages/batch', writeInit('POST', { ids: [id], moveToArchive: true, moveToTrash: true })),
    h.env
  );
  assert.equal(badBatch.status, 400);

  const sendRes = await worker.fetch(
    authed(
      '/api/mail/send',
      writeInit('POST', {
        to: ['alice@bansify.com'],
        subject: 'Re: Hello Thread',
        body: 'Reply body',
        inReplyTo: '<orig@mail.test>',
        references: '<orig@mail.test>',
      })
    ),
    h.env
  );
  assert.equal(sendRes.status, 201);
  const sent = await sendRes.json();
  const detailRes = await worker.fetch(authed(`/api/mail/messages/${sent.id}`), h.env);
  const detail = await detailRes.json();
  assert.ok(detail.message.threadId);

  const threadRes = await worker.fetch(
    authed(`/api/mail/threads/${encodeURIComponent(detail.message.threadId)}`),
    h.env
  );
  assert.equal(threadRes.status, 200);
  const threadBody = await threadRes.json();
  assert.ok(threadBody.messages.some((m: { id: string }) => m.id === sent.id));
  assert.ok(MAIL_ORIGIN.includes('mail.test'));
});

test('isRead PATCH preserves Spam state, emptyTrash spares Spam, and mixed batches protect foreign/surviving rows', async () => {
  h.stub = fullStub;
  const spamId = await seedMessage({ subject: 'Spam Item' });
  const trashId = await seedMessage({ subject: 'Trash Item' });
  const inboxId = await seedMessage({ subject: 'Inbox Survivor' });
  const bobId = await seedMessage({ username: 'bob', subject: 'Bob Mail' });

  await worker.fetch(authed(`/api/mail/messages/${spamId}`, writeInit('PATCH', { moveToSpam: true })), h.env);
  await worker.fetch(authed(`/api/mail/messages/${trashId}`, writeInit('PATCH', { moveToTrash: true })), h.env);
  await worker.fetch(authed(`/api/mail/messages/${inboxId}`, writeInit('PATCH', { isRead: true })), h.env);

  // Toggling read on a spam row must keep it in Spam (is_spam=1, folder=spam).
  const readSpam = await worker.fetch(
    authed(`/api/mail/messages/${spamId}`, writeInit('PATCH', { isRead: true })),
    h.env
  );
  assert.equal(readSpam.status, 200);
  const readSpamBody = await readSpam.json();
  assert.equal(readSpamBody.message.folder, 'spam');
  assert.equal(readSpamBody.message.isSpam, true);

  // Mixed batch with owned trash + owned inbox + foreign Bob ID must not purge inbox or corrupt Bob metadata.
  await worker.fetch(
    authed('/api/mail/messages/batch', writeInit('POST', { ids: [trashId, inboxId, bobId], deleteFromTrash: true })),
    h.env
  );
  const inboxAfter = await worker.fetch(authed(`/api/mail/messages/${inboxId}`), h.env);
  assert.equal(inboxAfter.status, 200);
  const inboxMeta = await (await Db.from(h.env)).first<{ message_id: string }>(
    'SELECT message_id FROM mail_meta WHERE message_id = ?',
    inboxId
  );
  assert.ok(inboxMeta, 'surviving inbox message keeps its mail_meta row');

  // Empty Trash must leave Spam untouched.
  const trashAgain = await seedMessage({ subject: 'Trash Item 2' });
  await worker.fetch(authed(`/api/mail/messages/${trashAgain}`, writeInit('PATCH', { moveToTrash: true })), h.env);
  await worker.fetch(authed('/api/mail/trash', writeInit('DELETE', {})), h.env);

  const spamCheck = await worker.fetch(authed('/api/mail/messages?folder=spam'), h.env);
  const spamIds = (await spamCheck.json()).messages.map((m: { id: string }) => m.id);
  assert.ok(spamIds.includes(spamId), 'emptyTrash must never delete Spam messages');
});
