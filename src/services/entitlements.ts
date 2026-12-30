// =============================================================================
// Bansify Pay entitlements reader for Mail.
// Caches per authuser slot for at most 60 seconds and fails closed.
// =============================================================================

export interface UserEntitlements {
  hasPlus: boolean;
  hasVerifiedBadge: boolean;
  extraDriveGb: number;
}

export const EMPTY_ENTITLEMENTS: UserEntitlements = {
  hasPlus: false,
  hasVerifiedBadge: false,
  extraDriveGb: 0,
};

const CACHE_TTL_MS = 60_000;
const TIMEOUT_MS = 5_000;
const cache = new Map<string, { at: number; value: UserEntitlements }>();
const inflight = new Map<string, Promise<UserEntitlements>>();

export function resolvePayOrigin(accountsWebOrigin: string): string {
  const candidates = [accountsWebOrigin];
  if (typeof window !== 'undefined') candidates.push(window.location.origin);

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const host = new URL(raw).hostname.toLowerCase();
      if (host === 'bansify.com' || host.endsWith('.bansify.com')) {
        return 'https://pay.bansify.com';
      }
      if (host.startsWith('accounts.')) {
        const domain = host.slice('accounts.'.length);
        if (domain && domain.includes('.') && !domain.endsWith('.test') && !domain.endsWith('.local')) {
          return `https://pay.${domain}`;
        }
      }
    } catch {
      // ignore invalid origin strings
    }
  }
  return '';
}

export function clearEntitlementsCache(): void {
  cache.clear();
  inflight.clear();
}

export async function fetchUserEntitlements(
  accountsWebOrigin: string,
  authuser = 0,
): Promise<UserEntitlements> {
  const payOrigin = resolvePayOrigin(accountsWebOrigin);
  if (!payOrigin || typeof fetch !== 'function') return EMPTY_ENTITLEMENTS;

  const slot = Number.isInteger(authuser) && authuser >= 0 ? authuser : 0;
  const key = `${payOrigin}:${slot}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  const existing = inflight.get(key);
  if (existing) return existing;

  const run = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? globalThis.setTimeout(() => controller.abort(), TIMEOUT_MS) : null;
    try {
      const res = await fetch(`${payOrigin}/api/v1/me/entitlements`, {
        method: 'GET',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'X-Bansify-Authuser': String(slot),
        },
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) return EMPTY_ENTITLEMENTS;
      const body = (await res.json().catch(() => null)) as {
        entitlements?: Record<string, unknown>;
      } | null;
      const ent = body?.entitlements || {};
      const hasVerifiedBadge = Boolean(ent['accounts.verified_badge']);
      const hasPlus = Boolean(ent['bansify.plus']) || hasVerifiedBadge;
      const extraRaw = Number(ent['drive.storage.extra_gb'] ?? 0);
      const value: UserEntitlements = {
        hasPlus,
        hasVerifiedBadge,
        extraDriveGb: Number.isFinite(extraRaw) && extraRaw > 0 ? extraRaw : 0,
      };
      cache.set(key, { at: Date.now(), value });
      return value;
    } catch {
      return EMPTY_ENTITLEMENTS;
    } finally {
      if (timer !== null) globalThis.clearTimeout(timer);
    }
  })();

  inflight.set(key, run);
  try {
    return await run;
  } finally {
    inflight.delete(key);
  }
}
