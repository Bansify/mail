# Attachments on Backblaze B2

Mail stores attachment bytes in Backblaze B2, in the bucket shared with the
Accounts Worker. D1 keeps metadata only. Nothing in this design needs a paid
plan: a private bucket, a Worker, and the Cloudflare + Backblaze Bandwidth
Alliance cover it.

This document replaces `docs/ATTACHMENTS_R2.md`. R2 is not used, because it
cannot be enabled on this account without a payment card.

## Layout

| What | Where |
|---|---|
| Inbound attachment | `mail/attachments/<username>/<messageId>/<attId>_<safeName>` |
| Outbound staging | `mail/staging/<username>/<uploadId>_<safeName>` |
| Accounts avatars (other Worker) | `accounts/avatars/<userId>` |

`safeName` keeps only `[A-Za-z0-9._-]`. The `attId` / `uploadId` is a UUID, so a
name can never collide or need re-encoding.

## Caps

| Limit | Value | Where |
|---|---|---|
| Per inbound file | 15 MB | `worker/src/b2.ts` |
| Per inbound message | 25 MB | `worker/src/b2.ts` |
| Inbound files per message | 10 | `worker/src/b2.ts` |
| Per outbound file | 10 MB | `worker/src/compose-attachments.ts` |
| Per outbound draft | 18 MB | `worker/src/compose-attachments.ts` |
| Outbound files per message | 10 | `worker/src/compose-attachments.ts` |

The inbound caps sit under the Email Routing 25 MiB ceiling on purpose.

## What D1 stores

Only JSON metadata in `mail_messages.attachments`:

```json
{ "id": "uuid", "name": "invoice.pdf", "type": "application/pdf", "size": 41233, "key": "mail/attachments/...", "contentId": "..." }
```

`id`, `key`, `contentId` and `skippedReason` are optional so rows written before
B2 still parse. `skippedReason` is one of `too_large`, `too_many`,
`upload_failed`, `storage_off`.

## Routes

| Route | Method | Notes |
|---|---|---|
| `/api/mail/messages/:id/attachments/:attId` | GET | Authenticated. `attachment` by default; `?inline=1` renders only PNG, JPEG, WebP or GIF. Sends `nosniff`, `private, max-age=3600`, `default-src 'none'`. |
| `/api/mail/attachments` | POST | Multipart (`file`) or raw bytes. Stages one file. |
| `/api/mail/attachments/:id` | DELETE | Removes a staged file the caller owns. |

Ownership is checked twice on download: the row must belong to the signed-in
mailbox, and the stored key must start with `mail/attachments/<username>/`.

## Cleanup

Files are deleted whenever their message leaves D1:

- batch permanent delete from Trash (`batchMessages`)
- empty Trash (`emptyTrash`)
- retention: 30-day Trash purge, count cap, and the storage-quota trim
  (`worker/src/retention.ts`)

`worker/src/attachment-cleanup.ts` reads the keys from the rows **before** the
rows are deleted. Deleting objects after the rows would lose the keys.

Staged outbound files are promoted to `mail/attachments/...` on a successful
send, and the staging object plus its row are removed at the same time.

## Configuration

`worker/wrangler.toml` `[vars]`:

```toml
B2_BUCKET = "bansify"
B2_ENDPOINT = "s3.eu-central-003.backblazeb2.com"
B2_REGION = "eu-central-003"
```

Worker secrets:

```bash
npx wrangler secret put B2_KEY_ID --config worker/wrangler.toml
npx wrangler secret put B2_APPLICATION_KEY --config worker/wrangler.toml
```

With any of the five values missing, `b2Configured()` is false: inbound mail is
still delivered (attachments marked `storage_off`), and the attachment routes
answer `503 storage_unavailable`. That keeps local development and the test
suite working without credentials.

The B2 application key must be restricted to the `bansify` bucket with read,
write, delete and list.

## Bucket settings that matter

- **Private.** A public bucket needs payment history; a private bucket does not.
- **Bucket Info:** `{"Cache-Control":"public, max-age=31536000"}`. Without it,
  Cloudflare will not cache a response that carries an `Authorization` header.
- Never hand a browser a signed B2 URL. Every byte goes through the Worker.

## Tests

```bash
npm run test:worker
```

- `worker/test/attachments-b2.test.ts` — inbound storage, download headers,
  inline allowlist, cross-mailbox 404, the no-B2 fallback.
- `worker/test/compose-attachments.test.ts` — staging, caps, ownership, the send
  handoff, and the unknown-id stop.
- `worker/test/attachment-cleanup.test.ts` — files removed on empty Trash and on
  retention.

The suite needs Node 22 (`node:sqlite`). On an older Node, run it against a
temporary `sql.js` shim; never commit that shim.
