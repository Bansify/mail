# AGENT_NOTES.md — live decisions and open questions

This file is not history (that is `TASK.md`). It holds the decisions that are
still in force, the checks that must pass before anything is called done, and
the questions that are still open. Read it with `AGENTS.md` at the start of
every session, then update it in the same session you change a decision.

Last updated: 2026-12-13

## Storage: Backblaze B2, not R2

- **Decision:** attachments and avatars live in Backblaze B2. R2 is not used.
- **Why:** R2 cannot be enabled without a payment card (subscription checkout).
  B2 works with a private bucket and no card, and costs $0.00695 per GB-month
  against R2's $0.0185 — about 2.7x cheaper at every size.
- **Shared bucket:** `bansify` (mixed case, so every request must use a
  path-style URL). Endpoint `s3.eu-central-003.backblazeb2.com`, region
  `eu-central-003`. The region is fixed at account creation.
- **Prefixes:** `accounts/avatars/<userId>` (Accounts Worker) and
  `mail/attachments/<username>/<messageId>/` (this Worker).
- **Egress:** free when the traffic goes through Cloudflare (Bandwidth
  Alliance). The bucket stays private and every byte is served by a Worker, so
  B2's 3x egress allowance is never the limit.
- **Card rule:** a public B2 bucket needs payment history. Private buckets do
  not. Never make the bucket public to work around a problem.

## Attachments

- Caps live in `worker/src/b2.ts`: 15 MB per file, 25 MB per message, 10 files.
  They sit under the Email Routing 25 MiB inbound limit on purpose.
- Bytes never go into D1. Only `{ id, name, type, size, key, contentId?,
  skippedReason? }` is stored in `mail_messages.attachments`.
- A skipped attachment must never reject the message. The body arrives and the
  reader says why the file is missing (`too_large`, `too_many`,
  `upload_failed`, `storage_off`).
- Downloads are authenticated, proxied through the Worker, `attachment` by
  default. `inline` only for `image/png`, `image/jpeg`, `image/webp`,
  `image/gif` — never `image/svg+xml`.

## Outbound email

- **Today:** Resend for Accounts security mail; Mail uses the provider in
  `worker/src/send/` (Resend or the Cloudflare binding).
- **Resend Free:** 3,000/month with a hard 100/day cap, no overage, and inbound
  mail counts toward the same quota. A 429 means sending stops.
- **Agreed direction:** split by workload so one quota cannot block the other —
  Resend for security mail, Brevo (300/day, no card) for user mail, plus a
  429 fallback from Resend to Brevo. Not implemented yet.

## Checks that must pass before "done"

Run these and paste the result; do not call a change finished without them:

| Gate | Command | Runs in this sandbox? |
|---|---|---|
| File sizes | `npm run check:sizes` | yes |
| Types | `npm run lint` | yes |
| Worker config guard | `npm run test:config` | yes |
| English only | `npm run test:language` | yes |
| Worker tests | `npm run test:worker` | only with a Node 22 runtime, or a temporary `sql.js` shim (never committed) |
| D1 adapter | `npm run test:d1` | same as above |
| UI smoke | `npm run test:ui` | needs `npm run preview:api` running |
| Production build | `npm run build` | **no** — Vite dies with a WebAssembly out-of-memory error in a 1.6 GB sandbox |

If a gate could not run, say so plainly in the reply and in the PR. Never write
"done" or "verified" for a gate that did not run.

## Open questions

1. **Attachment quota:** should stored attachment bytes count toward the
   mailbox `usedBytes` quota? Current behaviour: no — the quota still measures
   D1 rows only. Decide before PR 3, because a second counter changes the
   settings screen.
2. **Orphan cleanup:** done. Batch delete, empty Trash and all three retention
   paths remove the stored objects (`worker/src/attachment-cleanup.ts`). Keys are
   read before the rows are deleted.
3. **Legacy rows:** attachments received before B2 have no `id`/`key`. The
   reader labels them honestly. No backfill is planned.
4. **Draft attachments:** answered. A draft stores its staged ids in
   `attachments` (with `id`, no `key`), reopening it restores the chips, and
   discarding or sending the draft deletes the staged objects. Staged uploads
   older than 24 hours are purged by retention.

## Working agreement with the owner

- Read `AGENTS.md`, this file, and the files being changed before writing code.
- One repository, one branch, one PR at a time. No three-repo sweeps.
- Say which gates ran and which did not, every time.
- When a check fails, find the cause before patching. If a test is wrong and
  the code is right, fix the test and say so.
- Never guess a business decision (rule changes, quota, provider choice). Ask,
  then write the answer down here.
