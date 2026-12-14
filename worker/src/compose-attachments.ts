// =============================================================================
// Outbound attachment staging.
//
// A file is uploaded before the message is sent, so the compose box can show it
// and the user can remove it. Staged bytes live in B2 under
// `mail/staging/<username>/` and a D1 row records who owns each upload. On send
// the bytes are promoted to `mail/attachments/<username>/<messageId>/` and the
// staging row is removed. One user can never attach another user's upload.
// =============================================================================

import type { Config, Env } from './config';
import { Db } from './db';
import { assertSafeDelete, assertSafeUpload, checkRateLimit, HttpError } from './http';
import { b2Configured, b2DeleteObject, b2GetObject, b2PutObject, MAIL_PREFIX } from './b2';
import type { AttachmentMeta } from './mail-types';

/** Per-file, per-draft and per-message limits for outbound mail. */
export const MAX_OUTBOUND_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_OUTBOUND_TOTAL_BYTES = 18 * 1024 * 1024;
export const MAX_OUTBOUND_FILES = 10;
export const STAGING_PREFIX = 'mail/staging/';

export interface StagedUpload {
  id: string;
  name: string;
  type: string;
  size: number;
  object_key: string;
}

/** Bytes plus metadata, ready for a provider adapter. */
export interface OutboundAttachment {
  filename: string;
  type: string;
  content: Uint8Array;
}

function safeName(name: string): string {
  const cleaned = String(name || 'file')
    .replace(/[\r\n\\/]+/g, '_')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'file').slice(0, 120);
}

function cleanFilename(name: string | null | undefined): string {
  const base = String(name || 'attachment').replace(/[\r\n\\/]+/g, '_').trim();
  return (base || 'attachment').slice(0, 255);
}

async function readUpload(request: Request): Promise<{ name: string; type: string; bytes: Uint8Array }> {
  const contentType = request.headers.get('content-type') || '';

  if (contentType.toLowerCase().startsWith('multipart/form-data')) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new HttpError(400, 'bad_upload', 'Could not read the uploaded file.');
    }
    // Workers types narrow FormData.get() to string | null, so widen it first.
    const entry: unknown = form.get('file');
    if (!(entry instanceof File)) throw new HttpError(400, 'bad_upload', 'Attach the file as the "file" field.');
    const file = entry;
    return {
      name: cleanFilename(file.name),
      type: file.type || 'application/octet-stream',
      bytes: new Uint8Array(await file.arrayBuffer()),
    };
  }

  // Raw body: the browser sends the bytes and names the file in a header.
  const bytes = new Uint8Array(await request.arrayBuffer());
  return {
    name: cleanFilename(request.headers.get('x-file-name')),
    type: contentType || 'application/octet-stream',
    bytes,
  };
}

/** `POST /api/mail/attachments` — stage one file for the signed-in mailbox. */
export async function handleAttachmentUpload(request: Request, env: Env, username: string): Promise<Response> {
  if (!b2Configured(env)) {
    throw new HttpError(503, 'storage_unavailable', 'Attachment storage is not configured.');
  }

  const upload = await readUpload(request);
  if (upload.bytes.byteLength === 0) throw new HttpError(400, 'empty_file', 'That file is empty.');
  if (upload.bytes.byteLength > MAX_OUTBOUND_FILE_BYTES) {
    throw new HttpError(413, 'file_too_large', 'Each file must be 10 MB or smaller.');
  }

  const db = await Db.from(env);
  const existing = await db.first<{ n: number; total: number }>(
    'SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS total FROM mail_attachment_uploads WHERE username = ?',
    username,
  );
  const count = Number(existing?.n ?? 0);
  const total = Number(existing?.total ?? 0);

  if (count >= MAX_OUTBOUND_FILES) {
    throw new HttpError(413, 'too_many_attachments', `Attach at most ${MAX_OUTBOUND_FILES} files.`);
  }
  if (total + upload.bytes.byteLength > MAX_OUTBOUND_TOTAL_BYTES) {
    throw new HttpError(413, 'attachments_too_large', 'Attachments for one message must total 18 MB or less.');
  }

  const id = crypto.randomUUID();
  const key = `${STAGING_PREFIX}${username}/${id}_${safeName(upload.name)}`;
  await b2PutObject(env, key, upload.bytes, upload.type);

  await db.run(
    `INSERT INTO mail_attachment_uploads (id, username, name, type, size, object_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    username,
    upload.name,
    upload.type,
    upload.bytes.byteLength,
    key,
    new Date().toISOString(),
  );

  return new Response(
    JSON.stringify({ attachment: { id, name: upload.name, type: upload.type, size: upload.bytes.byteLength } }),
    { status: 201, headers: { 'content-type': 'application/json; charset=utf-8' } },
  );
}

/** `DELETE /api/mail/attachments/:id` — drop a staged file before sending. */
export async function handleAttachmentDelete(env: Env, username: string, uploadId: string): Promise<Response> {
  const db = await Db.from(env);
  const row = await db.first<StagedUpload>(
    'SELECT id, name, type, size, object_key FROM mail_attachment_uploads WHERE id = ? AND username = ?',
    uploadId,
    username,
  );
  if (!row) throw new HttpError(404, 'not_found', 'That attachment is not yours.');

  if (b2Configured(env)) {
    await b2DeleteObject(env, row.object_key).catch(() => console.error('staging_delete_failed'));
  }
  await db.run('DELETE FROM mail_attachment_uploads WHERE id = ? AND username = ?', uploadId, username);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

/** Load the caller's staged uploads for the ids a send asked for. */
export async function loadOwnedUploads(db: Db, username: string, ids: string[]): Promise<StagedUpload[]> {
  if (ids.length === 0) return [];
  if (ids.length > MAX_OUTBOUND_FILES) {
    throw new HttpError(413, 'too_many_attachments', `Attach at most ${MAX_OUTBOUND_FILES} files.`);
  }

  const placeholders = ids.map(() => '?').join(',');
  const rows = await db.all<StagedUpload>(
    `SELECT id, name, type, size, object_key FROM mail_attachment_uploads
      WHERE username = ? AND id IN (${placeholders})`,
    username,
    ...ids,
  );
  if (rows.length !== ids.length) {
    throw new HttpError(404, 'attachment_not_found', 'One of those attachments is no longer available.');
  }
  return rows;
}

/** Read the staged bytes for a provider payload. */
export async function readUploads(env: Env, uploads: StagedUpload[]): Promise<OutboundAttachment[]> {
  const out: OutboundAttachment[] = [];
  for (const upload of uploads) {
    const object = await b2GetObject(env, upload.object_key);
    if (!object) throw new HttpError(404, 'attachment_not_found', 'One of those attachments is no longer available.');
    out.push({ filename: upload.name, type: upload.type, content: object.bytes });
  }
  return out;
}

/**
 * Move staged files to their permanent place under the sent message, then drop
 * the staging rows. Returns the metadata written into the Sent row.
 */
export async function promoteUploads(
  env: Env,
  db: Db,
  username: string,
  messageId: string,
  uploads: StagedUpload[],
): Promise<AttachmentMeta[]> {
  const stored: AttachmentMeta[] = [];
  for (const upload of uploads) {
    const key = `${MAIL_PREFIX}${username}/${messageId}/${upload.id}_${safeName(upload.name)}`;
    try {
      const object = await b2GetObject(env, upload.object_key);
      if (!object) continue;
      await b2PutObject(env, key, object.bytes, upload.type);
      await b2DeleteObject(env, upload.object_key).catch(() => console.error('staging_cleanup_failed'));
      stored.push({
        id: upload.id,
        name: upload.name,
        type: upload.type,
        size: upload.size,
        key,
      });
    } catch {
      console.error('promote_failed');
    }
  }
  if (uploads.length > 0) {
    const placeholders = uploads.map(() => '?').join(',');
    await db
      .run(`DELETE FROM mail_attachment_uploads WHERE username = ? AND id IN (${placeholders})`, username, ...uploads.map((u) => u.id))
      .catch(() => console.error('staging_rows_cleanup_failed'));
  }
  return stored;
}

/** Base64 for provider payloads, without Node's Buffer. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * One entry point for `/api/mail/attachments`, so the router in index.ts stays a
 * single line. The session is already resolved by the caller.
 */
export async function handleComposeAttachments(
  request: Request,
  path: string,
  env: Env,
  config: Config,
  username: string,
): Promise<Response> {
  if (path === '/api/mail/attachments' && request.method === 'POST') {
    assertSafeUpload(request, config);
    checkRateLimit(`attach:${username}`, 20, 60_000);
    return handleAttachmentUpload(request, env, username);
  }

  const match = path.match(/^\/api\/mail\/attachments\/([^/]+)$/);
  if (match && request.method === 'DELETE') {
    assertSafeDelete(request, config);
    let uploadId: string;
    try {
      uploadId = decodeURIComponent(match[1]);
    } catch {
      throw new HttpError(400, 'bad_request', 'Malformed attachment id.');
    }
    return handleAttachmentDelete(env, username, uploadId);
  }

  throw new HttpError(405, 'method_not_allowed', 'Use POST to upload or DELETE to remove an attachment.');
}

/**
 * Drafts keep their staged files, so a draft left alone would pin bytes in the
 * bucket forever. Drop staging rows older than `hours` on the next retention run.
 */
export async function purgeStaleStaging(env: Env, db: Db, username: string, hours = 24): Promise<number> {
  const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  const rows = await db.all<StagedUpload>(
    'SELECT id, name, type, size, object_key FROM mail_attachment_uploads WHERE username = ? AND created_at < ?',
    username,
    cutoff,
  );
  if (rows.length === 0) return 0;

  if (b2Configured(env)) {
    for (const row of rows) {
      await b2DeleteObject(env, row.object_key).catch(() => console.error('staging_purge_failed'));
    }
  }
  const placeholders = rows.map(() => '?').join(',');
  await db.run(
    `DELETE FROM mail_attachment_uploads WHERE username = ? AND id IN (${placeholders})`,
    username,
    ...rows.map((row) => row.id),
  );
  return rows.length;
}

/** Metadata for a draft's attachments: the bytes stay in staging until the send. */
export async function draftAttachmentMeta(db: Db, username: string, ids: string[]): Promise<AttachmentMeta[]> {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => '?').join(',');
  const rows = await db.all<StagedUpload>(
    `SELECT id, name, type, size, object_key FROM mail_attachment_uploads
      WHERE username = ? AND id IN (${placeholders})`,
    username,
    ...ids,
  );
  return rows.map((row) => ({ id: row.id, name: row.name, type: row.type, size: row.size }));
}

/** Drop the staged bytes behind a draft that is being discarded or sent. */
export async function deleteStagedByIds(env: Env, db: Db, username: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const placeholders = ids.map(() => '?').join(',');
  const rows = await db.all<StagedUpload>(
    `SELECT id, name, type, size, object_key FROM mail_attachment_uploads
      WHERE username = ? AND id IN (${placeholders})`,
    username,
    ...ids,
  );
  if (b2Configured(env)) {
    for (const row of rows) {
      await b2DeleteObject(env, row.object_key).catch(() => console.error('staging_delete_failed'));
    }
  }
  if (rows.length > 0) {
    await db.run(
      `DELETE FROM mail_attachment_uploads WHERE username = ? AND id IN (${placeholders})`,
      username,
      ...ids,
    );
  }
}
