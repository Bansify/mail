import { useEffect, useState } from 'react';
import {
  EMPTY_ENTITLEMENTS,
  fetchUserEntitlements,
  type UserEntitlements,
} from '../services/entitlements';

export function useEntitlements(
  accountsWebOrigin: string,
  authuser: number,
  userKey: string,
): UserEntitlements {
  const [entitlements, setEntitlements] = useState<UserEntitlements>(EMPTY_ENTITLEMENTS);

  useEffect(() => {
    if (!userKey) {
      setEntitlements(EMPTY_ENTITLEMENTS);
      return;
    }
    let cancelled = false;
    setEntitlements(EMPTY_ENTITLEMENTS);
    void fetchUserEntitlements(accountsWebOrigin, authuser).then((next) => {
      if (!cancelled) setEntitlements(next);
    });
    return () => {
      cancelled = true;
    };
  }, [accountsWebOrigin, authuser, userKey]);

  return entitlements;
}
