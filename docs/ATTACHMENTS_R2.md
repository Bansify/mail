# Attachment Storage Plan (Future Cloudflare R2 Integration)

> **Current status:** Cloudflare R2 is not provisioned for Bansify Mail yet. To remain strictly honest, the UI records attachment metadata (`name`, `type`, `size`) for inbound messages that carried files, does **not** store attachment bytes in D1, and deliberately hides upload/download controls until an R2 bucket is connected.

## Why Attachments Are Not Stored in D1

- Cloudflare D1 Free Tier is capped at **500 MB** total database size and **2 MB** per row.
- Base64-encoded attachments inside SQL rows quickly hit D1 storage limits and slow down backups.

## Planned Architecture When R2 Is Provisioned

1. **Provision Bucket (`mail-attachments`)**
   Add `[[r2_buckets]]` (`binding = "ATTACHMENTS"`, `bucket_name = "mail-attachments"`) to `worker/wrangler.toml` (keeping `[env]` previews isolated with `previews = {}`).
2. **Inbound Storage (`worker/src/inbound.ts`)**
   - Stream/write attachments below an abuse cap (e.g. `<= 25 MB` total per email) into R2 under scoped keys `mail/<username>/<messageId>/<index>_<safeName>`.
   - Persist `{ id, name, type, size, r2Key, contentId }` in `mail_messages.attachments`.
   - Rewrite inline `<img src="cid:...">` references in HTML emails to authenticated `/api/mail/messages/:id/attachments/:attId` URLs.
3. **Authenticated Download Route (`worker/src/index.ts`)**
   - `GET /api/mail/messages/:id/attachments/:attId` verifies the user session + `to_username = session.username`, streams from R2 with `Content-Disposition: attachment` (or `inline` for safe image MIME types + `X-Content-Type-Options: nosniff`).
4. **Outbound Compose (`src/components/ComposeModal.tsx` & `worker/src/send/`)**
   - Add file picker + draft attachment staging in R2, enforce size caps, and pass attachment payloads to `sendViaResend` / `sendViaCloudflare`.
5. **Cleanup on Purge (`worker/src/retention.ts`, `worker/src/mail-actions.ts`)**
   - Delete referenced R2 objects whenever `deleteTrashed`, `emptyTrash`, or `enforceRetention` permanently removes rows.
