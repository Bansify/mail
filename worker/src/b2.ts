// =============================================================================
// Backblaze B2 (S3-compatible) client for the Mail Worker.
//
// Zero dependencies: AWS Signature Version 4 over WebCrypto. Requests always use
// path-style URLs (`https://<endpoint>/<bucket>/<key>`) because the shared bucket
// name is mixed case and virtual-hosted URLs break TLS or get lowercased by URL
// parsers.
//
// Attachment bytes never leave the Worker: the browser downloads through
// `mail.bansify.com/api/...`, so every read qualifies for the Cloudflare +
// Backblaze Bandwidth Alliance (zero egress).
// =============================================================================

import type { Env } from './config.ts';

const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const encoder = new TextEncoder();

/** Per-file and per-message caps. Kept well under the Email Routing 25 MiB limit. */
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
export const MAX_ATTACHMENTS_TOTAL_BYTES = 25 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_MESSAGE = 10;

/** Prefix every Mail object lives under, inside the shared bucket. */
export const MAIL_PREFIX = 'mail/attachments/';

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

function exactBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer as ArrayBuffer;
}

async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? encoder.encode(data) : new Uint8Array(data);
  return toHex(await crypto.subtle.digest('SHA-256', exactBuffer(bytes)));
}

async function hmac(key: Uint8Array | string, data: string): Promise<Uint8Array> {
  const raw = typeof key === 'string' ? exactBuffer(encoder.encode(key)) : exactBuffer(key);
  const cryptoKey = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(data)));
}

async function signingKey(secret: string, datestamp: string, region: string): Promise<Uint8Array> {
  const kDate = await hmac(`AWS4${secret}`, datestamp);
  const kRegion = await hmac(kDate, region);
  const kService = await hmac(kRegion, 's3');
  return hmac(kService, 'aws4_request');
}

/** True only when every B2 value is present, so local dev and tests keep working. */
export function b2Configured(env: Env): boolean {
  return Boolean(env.B2_ENDPOINT && env.B2_REGION && env.B2_BUCKET && env.B2_KEY_ID && env.B2_APPLICATION_KEY);
}

/** RFC 3986 encoding for the SigV4 canonical URI: encode each segment, keep slashes. */
function encodePath(path: string): string {
  return path
    .split('/')
    .map((segment) =>
      encodeURIComponent(segment).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`),
    )
    .join('/');
}

function endpointHost(env: Env): string {
  return String(env.B2_ENDPOINT || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

function objectUrl(env: Env, key: string): string {
  return `https://${endpointHost(env)}/${encodePath(String(env.B2_BUCKET))}/${encodePath(key)}`;
}

async function signedHeaders(
  env: Env,
  method: string,
  key: string,
  payloadHash: string,
  contentType?: string,
): Promise<Record<string, string>> {
  const host = endpointHost(env);
  const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const datestamp = amzDate.slice(0, 8);

  const headers: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) headers['content-type'] = contentType;

  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((name) => `${name}:${headers[name]}\n`).join('');
  const signed = names.join(';');
  const canonicalRequest = [
    method,
    encodePath(`/${env.B2_BUCKET}/${key}`),
    '',
    canonicalHeaders,
    signed,
    payloadHash,
  ].join('\n');

  const scope = `${datestamp}/${env.B2_REGION}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonicalRequest)].join('\n');
  const signature = toHex(await hmac(await signingKey(String(env.B2_APPLICATION_KEY), datestamp, String(env.B2_REGION)), stringToSign));

  const out: Record<string, string> = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    Authorization: `AWS4-HMAC-SHA256 Credential=${env.B2_KEY_ID}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
  };
  if (contentType) out['content-type'] = contentType;
  return out;
}

/** Upload one object. Throws with the B2 status when it fails. */
export async function b2PutObject(env: Env, key: string, bytes: Uint8Array, contentType: string): Promise<void> {
  const headers = await signedHeaders(env, 'PUT', key, await sha256Hex(bytes), contentType);
  const response = await fetch(objectUrl(env, key), { method: 'PUT', headers, body: exactBuffer(bytes) });
  if (!response.ok) {
    // Status only: the object key holds the recipient username, so never log the body.
    throw new Error(`b2_put_failed:${response.status}`);
  }
}

/** Read one object, or null when it does not exist. */
export async function b2GetObject(
  env: Env,
  key: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const headers = await signedHeaders(env, 'GET', key, EMPTY_SHA256);
  const response = await fetch(objectUrl(env, key), { method: 'GET', headers });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`b2_get_failed:${response.status}`);
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get('content-type') || 'application/octet-stream',
  };
}

/** Delete one object. A missing object counts as success. */
export async function b2DeleteObject(env: Env, key: string): Promise<void> {
  const headers = await signedHeaders(env, 'DELETE', key, EMPTY_SHA256);
  const response = await fetch(objectUrl(env, key), { method: 'DELETE', headers });
  if (!response.ok && response.status !== 404) throw new Error(`b2_delete_failed:${response.status}`);
}
