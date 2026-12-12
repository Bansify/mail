/**
 * =============================================================================
 * DEMO MAILBOX SEED DATA (local preview only)
 * =============================================================================
 * Adds realistic threads across Inbox, Sent, Drafts, Archive and Trash so every
 * folder, attachment chip, unread badge, star and reading pane can be previewed.
 * Never imported by production code (`src/` or `worker/`).
 * =============================================================================
 */

import { insertMessage } from '../worker/src/mail.ts';

/** Seeds extra preview messages across all folders for a local mailbox. */
export async function seedDemoExtras(mailDb, username, appDomain) {
  const selfEmail = `${username}@${appDomain}`;
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;

  const inboxItems = [
    {
      subject: 'Design review: Bansify Mail v2.4 polish',
      fromEmail: 'ananya@bansify.com',
      fromName: 'Ananya Mehta',
      text: 'Hey! Sharing the updated mobile spacing notes and dark-mode contrast checks.\n\nEverything looks crisp on 390px screens. Let me know if we are good to ship today.',
      html: '<p>Hey!</p><p>Sharing the updated mobile spacing notes and dark-mode contrast checks.</p><ul><li>Compact density aligned to 44px tap targets</li><li>Split reading pane divider tuned for dark mode</li><li>Account switcher sheet animations verified</li></ul><p>Let me know if we are good to ship today.</p>',
      isRead: false,
      isStarred: true,
      attachments: [
        { name: 'Mail_v2.4_Redlines.pdf', type: 'application/pdf', size: 148200 },
        { name: 'dark-mode-contrast.png', type: 'image/png', size: 42600 },
      ],
      ageMs: 25 * 60 * 1000,
    },
    {
      subject: 'Your Indigo flight booking confirmation - DEL to BLR',
      fromEmail: 'reservations@goindigo.example',
      fromName: 'IndiGo Airlines',
      text: 'Booking confirmed (PNR: 6E9K4M).\nFlight 6E-2134 departs New Delhi (DEL) T3 at 07:45 AM and arrives Bengaluru (BLR) at 10:30 AM.',
      html: '<div style="font-family:sans-serif"><h3 style="margin:0 0 8px;color:#0494f4">Booking Confirmed · PNR 6E9K4M</h3><p><b>DEL (T3) → BLR (T1)</b></p><p>Flight <b>6E-2134</b> · Departure 07:45 · Arrival 10:30 · Seat 14A</p><p style="color:#666">Web check-in opens 48 hours before departure.</p></div>',
      isRead: false,
      isStarred: false,
      attachments: [{ name: 'eTicket_6E9K4M.pdf', type: 'application/pdf', size: 86400 }],
      ageMs: 2 * hour,
    },
    {
      subject: 'Weekly product sync - notes & action items',
      fromEmail: 'rohan@bansify.com',
      fromName: 'Rohan Kapoor',
      text: 'Quick recap from this morning:\n1. D1 retention cleanup runs under 12ms\n2. Android TWA asset links verified\n3. Next sprint focuses on keyboard navigation.',
      html: '<p>Quick recap from this morning:</p><ol><li><b>D1 retention cleanup</b> runs under 12ms</li><li><b>Android TWA</b> asset links verified</li><li>Next sprint focuses on keyboard navigation</li></ol><p>- Rohan</p>',
      isRead: true,
      isStarred: true,
      attachments: [],
      ageMs: 5 * hour,
    },
    {
      subject: 'Security alert: New sign-in on Chrome (Linux)',
      fromEmail: 'security@bansify.com',
      fromName: 'Bansify Accounts',
      text: 'Your Bansify Account was just signed in from Chrome on Linux (Bengaluru, IN). If this was you, no action is needed.',
      html: '<p>Your <b>Bansify Account</b> was just signed in from <b>Chrome on Linux</b> (Bengaluru, IN).</p><p>If this was you, no action is needed. Otherwise, review your active sessions in Account Settings.</p>',
      isRead: true,
      isStarred: false,
      attachments: [],
      ageMs: 14 * hour,
    },
    {
      subject: 'PR #142 merged: Fast session bootstrap with deferred meta',
      fromEmail: 'notifications@github.example',
      fromName: 'GitHub',
      text: 'Merged #142 into main: split /api/session?meta=0 from /api/session/meta so the inbox paints before unread badges finish.',
      html: '<p>Merged <b>#142</b> into <code>main</code>.</p><p>Split <code>/api/session?meta=0</code> from <code>/api/session/meta</code> so the inbox paints immediately.</p>',
      isRead: true,
      isStarred: false,
      attachments: [],
      ageMs: 2 * day + 3 * hour,
    },
    {
      subject: 'Coffee this Friday in Indiranagar?',
      fromEmail: 'meera.nair@example.com',
      fromName: 'Meera Nair',
      text: 'Hey! Are you around 100ft Road on Friday around 5 PM? Would love to catch up and hear how Bansify Mail is shaping up.',
      html: '<p>Hey! Are you around 100ft Road on Friday around 5 PM? Would love to catch up and hear how <b>Bansify Mail</b> is shaping up.</p>',
      isRead: true,
      isStarred: false,
      attachments: [],
      ageMs: 4 * day,
    },
  ];

  for (const item of inboxItems) {
    await insertMessage(mailDb, {
      username,
      folder: 'inbox',
      fromEmail: item.fromEmail,
      fromName: item.fromName,
      to: [selfEmail],
      subject: item.subject,
      text: item.text,
      html: item.html,
      isRead: item.isRead,
      isStarred: item.isStarred,
      attachments: item.attachments,
      providerId: null,
      receivedAt: new Date(now - item.ageMs).toISOString(),
    });
  }

  // Extra Sent messages
  await insertMessage(mailDb, {
    username,
    folder: 'sent',
    fromEmail: selfEmail,
    fromName: username === 'bob' ? 'Bob Verma' : 'Alice Sharma',
    to: ['ananya@bansify.com'],
    cc: ['rohan@bansify.com'],
    subject: 'Re: Design review: Bansify Mail v2.4 polish',
    text: 'Looks super clean! Approved from my side - let us tag the release after lunch.',
    html: '<p>Looks super clean! Approved from my side - let us tag the release after lunch.</p>',
    isRead: true,
    isStarred: false,
    providerId: 'local_seed_2',
    receivedAt: new Date(now - 18 * 60 * 1000).toISOString(),
  });

  // Drafts so the Drafts folder can be previewed and opened in Compose
  const drafts = [
    {
      to: ['rohan@bansify.com'],
      subject: 'Q4 roadmap thoughts',
      text: 'Hey Rohan,\n\nDrafting a few ideas for next quarter:\n- Offline compose queue\n- Custom keyboard shortcut sheet\n',
      ageMs: 45 * 60 * 1000,
    },
    {
      to: ['meera.nair@example.com'],
      subject: 'Re: Coffee this Friday in Indiranagar?',
      text: 'Friday 5 PM works great! Third Wave Coffee near 12th Main?',
      ageMs: 3 * hour,
    },
  ];
  for (const draft of drafts) {
    await insertMessage(mailDb, {
      username,
      folder: 'drafts',
      fromEmail: selfEmail,
      fromName: null,
      to: draft.to,
      subject: draft.subject,
      text: draft.text,
      html: null,
      isRead: true,
      isStarred: false,
      providerId: null,
      receivedAt: new Date(now - draft.ageMs).toISOString(),
    });
  }

  // Archive items so the Archive folder has realistic content
  const archived = [
    {
      fromEmail: 'finance@bansify.com',
      fromName: 'Bansify Finance',
      subject: 'Q3 expense reimbursement processed',
      text: 'Your Q3 reimbursement of INR 14,850 has been processed and credited to your bank account.',
      html: '<p>Your Q3 reimbursement of <b>INR 14,850</b> has been processed and credited to your bank account.</p>',
      ageMs: 9 * day,
    },
    {
      fromEmail: 'events@jsconf.example',
      fromName: 'JSConf India',
      subject: 'Thank you for attending JSConf India!',
      text: 'Session recordings and speaker slides are now live on the event portal.',
      html: '<p>Session recordings and speaker slides are now live on the event portal.</p>',
      ageMs: 16 * day,
    },
  ];
  for (const item of archived) {
    await insertMessage(mailDb, {
      username,
      folder: 'archive',
      fromEmail: item.fromEmail,
      fromName: item.fromName,
      to: [selfEmail],
      subject: item.subject,
      text: item.text,
      html: item.html,
      isRead: true,
      isStarred: false,
      providerId: null,
      receivedAt: new Date(now - item.ageMs).toISOString(),
    });
  }
}
