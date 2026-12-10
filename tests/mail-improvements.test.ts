// Unit tests for email HTML sanitizer, recipient parser, and bounded LRU mailbox cache.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeEmailHtml,
  buildEmailSrcDoc,
  buildReplyRecipients,
  htmlToReadableText,
  extractEmailAddress,
} from '../src/lib/sanitizeHtml.ts';
import { parseRecipientTokens, isValidEmailAddress } from '../src/lib/addressBook.ts';
import {
  accountMailboxCache,
  clearAllMailboxCaches,
  getCachedDetail,
  MAX_CACHED_DETAILS,
  setCachedDetail,
} from '../src/services/mailboxCache.ts';
import type { EmailMessage } from '../src/types/email.ts';

test('sanitizeEmailHtml strips scripts, handlers, javascript URIs and blocks tracking pixels when enabled', () => {
  const dirty =
    '<div style="position:fixed;top:0"><script>alert(1)</script><p onclick="steal()">Hi <a href="javascript:evil()">bad</a>' +
    '<a href="https://lists.example/unsubscribe?id=1">Unsubscribe</a></p>' +
    '<img src="https://tracker.example/pixel.png" /><img src="cid:inline1" /></div>';

  const blocked = sanitizeEmailHtml(dirty, { blockExternalImages: true });
  assert.ok(!blocked.html.includes('<script'));
  assert.ok(!blocked.html.includes('onclick='));
  assert.ok(!blocked.html.includes('position:fixed'));
  assert.ok(blocked.html.includes('href="#"'));
  assert.equal(blocked.hasBlockedImages, true);
  assert.equal(blocked.unsubscribeUrl, 'https://lists.example/unsubscribe?id=1');
  assert.ok(blocked.html.includes('data-blocked-src="https://tracker.example/pixel.png"'));
  assert.ok(blocked.html.includes('Inline image unavailable without R2 storage'));

  const srcsetBlocked = sanitizeEmailHtml('<img srcset="https://tracker.example/2x.png 2x" />', {
    blockExternalImages: true,
  });
  assert.equal(srcsetBlocked.hasBlockedImages, true);
  assert.ok(!srcsetBlocked.html.includes(' srcset='));
  assert.ok(buildEmailSrcDoc('<p>hi</p>', false, true).includes('img-src data:;'));
  assert.ok(buildEmailSrcDoc('<p>hi</p>', false, false).includes('img-src data: https: http:;'));

  const allowed = sanitizeEmailHtml('<img src="https://cdn.example/banner.png" />', {
    blockExternalImages: false,
  });
  assert.equal(allowed.hasBlockedImages, false);
  assert.ok(allowed.html.includes('src="https://cdn.example/banner.png"'));
});

test('htmlToReadableText and extractEmailAddress normalize email content cleanly', () => {
  assert.equal(extractEmailAddress('Alice <Alice@Bansify.com>'), 'alice@bansify.com');
  assert.equal(
    htmlToReadableText('<p>Hello&nbsp;world</p><br><div>Second line &amp; more</div>'),
    'Hello world\n\nSecond line & more'
  );
});

test('parseRecipientTokens splits comma/semicolon lists and reports invalid addresses', () => {
  assert.equal(isValidEmailAddress('alice@bansify.com'), true);
  assert.equal(isValidEmailAddress('not-an-email'), false);
  const parsed = parseRecipientTokens('Alice <alice@bansify.com>; bob@example.org, bad-token');
  assert.deepEqual(parsed.valid, ['alice@bansify.com', 'bob@example.org']);
  assert.deepEqual(parsed.invalid, ['bad-token']);

  const pastedAngleList = parseRecipientTokens('Alice <alice@example.org> Bob <bob@example.org>');
  assert.deepEqual(pastedAngleList.valid, ['alice@example.org', 'bob@example.org']);
  assert.deepEqual(pastedAngleList.invalid, []);

  const sentReply = buildReplyRecipients(
    {
      folder: 'sent',
      senderEmail: 'me@bansify.com',
      toRecipients: ['friend@example.org'],
      ccRecipients: ['colleague@example.org'],
    },
    'me@bansify.com',
    false
  );
  assert.deepEqual(sentReply.to, ['friend@example.org']);
});

test('mailbox detail cache enforces LRU cap without unbounded growth', () => {
  clearAllMailboxCaches();
  const cache = accountMailboxCache('a');
  const makeMsg = (id: string): EmailMessage => ({
    id,
    senderName: 'Test',
    senderEmail: 'test@example.com',
    toRecipients: ['alice@bansify.com'],
    ccRecipients: [],
    bccRecipients: [],
    subject: id,
    snippet: '',
    bodyHtml: '',
    bodyText: '',
    timestamp: new Date().toISOString(),
    dateFormatted: 'Now',
    isRead: false,
    isStarred: false,
    isDraft: false,
    folder: 'inbox',
    attachments: [],
  });

  for (let i = 0; i < MAX_CACHED_DETAILS + 10; i += 1) {
    setCachedDetail(cache, `id-${i}`, makeMsg(`id-${i}`), `"e-${i}"`);
  }
  assert.equal(cache.details.size, MAX_CACHED_DETAILS);
  assert.equal(getCachedDetail(cache, 'id-0'), undefined);
  assert.ok(getCachedDetail(cache, `id-${MAX_CACHED_DETAILS + 9}`));
  clearAllMailboxCaches();
});
