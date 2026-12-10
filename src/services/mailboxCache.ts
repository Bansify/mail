// =============================================================================
// Per-account in-memory mailbox cache with bounded detail LRU eviction.
//
// Why module level: switching accounts remounts the provider (keyed by slot), so
// a cache inside React state would die exactly when we want it. Keeping it here
// lets the new account paint its last inbox in the same frame, then revalidate.
//
// Rules:
//   - keyed by Accounts slot id ("a".."f"), never by username-derived data
//   - dies with the tab (a page reload starts clean)
//   - dropped immediately when that account signs out
//   - NEVER holds tokens, only message data the tab already displayed
// =============================================================================

import type { EmailFolder, EmailMessage } from '../types/email';

export const MAX_CACHED_DETAILS = 150;

export interface CachedFolder {
  emails: EmailMessage[];
  hasMore: boolean;
  nextCursor?: string | null;
  at: number;
}

export interface AccountMailboxCache {
  folders: Map<EmailFolder, CachedFolder>;
  details: Map<string, EmailMessage>;
  /** Message ID -> last ETag from GET /api/mail/messages/:id for 304 revalidation. */
  etags: Map<string, string>;
  prefetching: Set<string>;
}

const caches = new Map<string, AccountMailboxCache>();

/** The cache for one account, created on first use. */
export function accountMailboxCache(key: string): AccountMailboxCache {
  let cache = caches.get(key);
  if (!cache) {
    cache = {
      folders: new Map(),
      details: new Map(),
      etags: new Map(),
      prefetching: new Set(),
    };
    caches.set(key, cache);
  }
  return cache;
}

/** Reads a cached detail entry and bumps it to most-recently-used. */
export function getCachedDetail(cache: AccountMailboxCache, id: string): EmailMessage | undefined {
  const entry = cache.details.get(id);
  if (!entry) return undefined;
  cache.details.delete(id);
  cache.details.set(id, entry);
  return entry;
}

/** Writes a cached detail entry and evicts the oldest entry past `MAX_CACHED_DETAILS`. */
export function setCachedDetail(
  cache: AccountMailboxCache,
  id: string,
  msg: EmailMessage,
  etag?: string
): void {
  if (cache.details.has(id)) cache.details.delete(id);
  cache.details.set(id, msg);
  if (etag) cache.etags.set(id, etag);
  while (cache.details.size > MAX_CACHED_DETAILS) {
    const oldest = cache.details.keys().next().value;
    if (oldest === undefined) break;
    cache.details.delete(oldest);
    cache.etags.delete(oldest);
  }
}

/** Sign-out: that account's mailbox must not survive in memory. */
export function dropAccountMailboxCache(key: string): void {
  caches.delete(key);
}

/** Test helper / full reset on a hard sign-out. */
export function clearAllMailboxCaches(): void {
  caches.clear();
}
