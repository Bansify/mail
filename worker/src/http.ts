// =============================================================================
// Small HTTP helpers: JSON replies, errors, CORS and the CSRF origin check.
//
// Why CSRF check: the session is a cookie. Any site could try to POST to
// /api/mail/send and the browser would attach the cookie. So for every write
// we require the Origin header to be one of our own origins (unless the
// caller sends a Bearer token, which a browser page on another site cannot
// attach on its own).
// =============================================================================

import type { Config } from './config';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
    public extra?: Record<string, unknown>
  ) {
    super(message ?? code);
  }
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      ...headers,
    },
  });
}

export function errorResponse(err: unknown, config: Config): Response {
  if (err instanceof HttpError) {
    return json({ error: err.code, message: err.message, ...(err.extra ?? {}) }, err.status);
  }
  // Never leak internals. Full error goes to the Worker log (no secrets in it).
  console.error('unhandled_error', err instanceof Error ? err.message : String(err));
  return json(
    {
      error: 'internal_error',
      message: 'Something went wrong. Please try again.',
      ...(config.isProduction ? {} : { debug: err instanceof Error ? err.message : String(err) }),
    },
    500
  );
}

export function corsHeaders(origin: string | null, config: Config): Record<string, string> {
  if (!origin || !config.allowedOrigins.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    // The account slot and conditional GET headers are sent by the browser, so a
    // preflight that omits them blocks the real request.
    'access-control-allow-headers':
      'content-type, authorization, x-bansify-authuser, x-gothwad-authuser, if-none-match',
    'access-control-max-age': '600',
    vary: 'Origin',
  };
}

/** Writes must come from our own origin when using cookies (CSRF guard). */
export function assertSafeWrite(request: Request, config: Config): void {
  const auth = request.headers.get('authorization') || '';
  if (/^bearer\s+\S+/i.test(auth)) return; // Only true Bearer tokens bypass browser CSRF
  const origin = request.headers.get('origin');
  if (!origin || !config.allowedOrigins.includes(origin)) {
    throw new HttpError(403, 'bad_origin', 'Write request from an unknown origin.');
  }
  const type = request.headers.get('content-type') || '';
  // A cross-site HTML form cannot send JSON, so this blocks a second class of CSRF.
  if (!type.toLowerCase().startsWith('application/json')) {
    throw new HttpError(415, 'unsupported_media_type', 'Send JSON with content-type application/json.');
  }
}

/**
 * Bodyless writes (DELETE). Only the origin check applies: there is no body to
 * parse, so a content-type requirement would reject a correct request.
 */
export function assertSafeDelete(request: Request, config: Config): void {
  const auth = request.headers.get('authorization') || '';
  if (/^bearer\s+\S+/i.test(auth)) return;
  const origin = request.headers.get('origin');
  if (!origin || !config.allowedOrigins.includes(origin)) {
    throw new HttpError(403, 'bad_origin', 'Write request from an unknown origin.');
  }
}

/**
 * File uploads: the same origin check as `assertSafeWrite`, but multipart or raw
 * bytes instead of JSON. A cross-site HTML form cannot set these content types
 * without a CORS preflight, so the origin check still keeps CSRF out.
 */
export function assertSafeUpload(request: Request, config: Config): void {
  const auth = request.headers.get('authorization') || '';
  if (/^bearer\s+\S+/i.test(auth)) return;
  const origin = request.headers.get('origin');
  if (!origin || !config.allowedOrigins.includes(origin)) {
    throw new HttpError(403, 'bad_origin', 'Write request from an unknown origin.');
  }
  const type = (request.headers.get('content-type') || '').toLowerCase();
  const allowed =
    type.startsWith('multipart/form-data') ||
    type.startsWith('application/octet-stream') ||
    type.startsWith('image/') ||
    type.startsWith('application/pdf');
  if (!allowed) {
    throw new HttpError(415, 'unsupported_media_type', 'Send the file as multipart/form-data.');
  }
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

/** Bounded fixed-window per-isolate rate limiter for sensitive API routes. */
export function checkRateLimit(key: string, maxHits: number, windowMs: number): void {
  const now = Date.now();
  if (rateBuckets.size > 5000) rateBuckets.clear();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (entry.count >= maxHits) {
    throw new HttpError(429, 'rate_limited', 'Too many requests. Please wait a moment and try again.');
  }
  entry.count += 1;
}

/** Reads a JSON body with a size cap so one request cannot exhaust memory. */
export async function readJson<T>(request: Request, maxBytes = 256 * 1024): Promise<T> {
  const declared = Number(request.headers.get('content-length') || '0');
  if (declared > maxBytes) throw new HttpError(413, 'payload_too_large');
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) throw new HttpError(413, 'payload_too_large');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body is not valid JSON.');
  }
}
