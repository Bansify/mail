// =============================================================================
// Mailbox store hook: folder loading, server search, bounded detail LRU cache,
// pagination cursor, selection & delegation to useMailboxActions.
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EmailFolder, EmailMessage } from '../types/email';
import { mailApi } from '../services/mailApi';
import { errorText, toEmailMessage } from './mailHelpers';
import { PAGE_SIZE, type SearchFilterOptions } from './mailContextTypes';
import { currentAuthUser, folderFromHash, onUrlFolderChange, writeFolderToUrl } from '../services/authuser';
import { accountMailboxCache, getCachedDetail, setCachedDetail } from '../services/mailboxCache';
import { useMailboxActions } from './useMailboxActions';

const ALL_CACHED_FOLDERS: readonly EmailFolder[] = ['inbox', 'starred', 'sent', 'drafts', 'archive', 'spam', 'trash'];

export function hasServerSearchCriteria(query: string, filter: SearchFilterOptions): boolean {
  return Boolean(
    query.trim() ||
      filter.from.trim() ||
      filter.to.trim() ||
      filter.subject.trim() ||
      filter.hasAttachment ||
      filter.unreadOnly ||
      filter.starredOnly
  );
}

export function useMailbox({
  showToast,
  accountKey,
  onClearSearch,
}: {
  showToast: (message: string, action?: { label: string; onClick: () => void }) => void;
  accountKey: string;
  /** Called when the user opens a folder, so search state can be reset. */
  onClearSearch?: () => void;
}) {
  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [isLoadingEmails, setIsLoadingEmails] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [emailsError, setEmailsError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const accountCache = accountMailboxCache(accountKey);
  const folderCacheRef = useRef(accountCache.folders);
  const detailCacheRef = useRef(accountCache.details);
  const etagCacheRef = useRef(accountCache.etags);
  const prefetchingRef = useRef(accountCache.prefetching);

  const [currentFolder, setCurrentFolderState] = useState<EmailFolder>(() => folderFromHash());
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [openedMessage, setOpenedMessage] = useState<EmailMessage | null>(null);
  const [isLoadingSelected, setIsLoadingSelected] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const loadSeqRef = useRef(0);
  const nextCursorRef = useRef<string | null>(null);
  const activeSearchRef = useRef<{ query: string; filter: SearchFilterOptions } | null>(null);
  const manualUnreadAtRef = useRef<Map<string, number>>(new Map());

  const mutateCurrentList = useCallback(
    (updater: (list: EmailMessage[]) => EmailMessage[]) => {
      setEmails((prev) => {
        const next = updater(prev);
        if (!activeSearchRef.current) {
          const existing = folderCacheRef.current.get(currentFolder);
          folderCacheRef.current.set(currentFolder, {
            emails: next,
            hasMore: existing?.hasMore ?? false,
            nextCursor: existing?.nextCursor ?? nextCursorRef.current,
            at: Date.now(),
          });
        }
        return next;
      });
    },
    [currentFolder]
  );

  const updateAcrossCaches = useCallback(
    (updater: (list: EmailMessage[]) => EmailMessage[]) => {
      for (const f of ALL_CACHED_FOLDERS) {
        if (f === currentFolder && !activeSearchRef.current) continue;
        const entry = folderCacheRef.current.get(f);
        if (entry) {
          folderCacheRef.current.set(f, { ...entry, emails: updater(entry.emails) });
        }
      }
    },
    [currentFolder]
  );

  const invalidateFolders = useCallback((folders: EmailFolder[]) => {
    for (const f of folders) folderCacheRef.current.delete(f);
  }, []);

  const loadFolder = useCallback(
    async (folder: EmailFolder, _opts: { force?: boolean } = {}) => {
      const seq = ++loadSeqRef.current;
      activeSearchRef.current = null;
      const cached = folderCacheRef.current.get(folder);
      if (cached) {
        setEmails(cached.emails);
        setHasMore(cached.hasMore);
        nextCursorRef.current = cached.nextCursor ?? null;
        setEmailsError(null);
        setIsLoadingEmails(false);
        setIsRefreshing(true);
      } else {
        setEmails([]);
        setHasMore(false);
        nextCursorRef.current = null;
        setEmailsError(null);
        setIsLoadingEmails(true);
        setIsRefreshing(false);
      }
      try {
        const res = await mailApi.listMessages(folder, { limit: PAGE_SIZE });
        if (seq !== loadSeqRef.current) return;
        const next = res.messages.map(toEmailMessage);
        nextCursorRef.current = res.nextBefore;
        setEmails(next);
        setHasMore(res.nextBefore !== null);
        folderCacheRef.current.set(folder, {
          emails: next,
          hasMore: res.nextBefore !== null,
          nextCursor: res.nextBefore,
          at: Date.now(),
        });
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        if (!cached) {
          setEmails([]);
          setHasMore(false);
          setEmailsError(errorText(err));
        } else {
          showToast(errorText(err));
        }
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoadingEmails(false);
          setIsRefreshing(false);
        }
      }
    },
    [showToast]
  );

  const runServerSearch = useCallback(
    async (query: string, filter: SearchFilterOptions) => {
      if (!hasServerSearchCriteria(query, filter)) {
        if (activeSearchRef.current) await loadFolder(currentFolder);
        return;
      }
      const seq = ++loadSeqRef.current;
      activeSearchRef.current = { query, filter };
      setIsRefreshing(true);
      setEmailsError(null);
      try {
        const res = await mailApi.listMessages('all', {
          limit: PAGE_SIZE,
          q: query,
          from: filter.from,
          to: filter.to,
          subject: filter.subject,
          unread: filter.unreadOnly,
          starred: filter.starredOnly,
          hasAttachment: filter.hasAttachment,
        });
        if (seq !== loadSeqRef.current) return;
        nextCursorRef.current = res.nextBefore;
        setEmails(res.messages.map(toEmailMessage));
        setHasMore(res.nextBefore !== null);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        showToast(errorText(err));
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoadingEmails(false);
          setIsRefreshing(false);
        }
      }
    },
    [currentFolder, loadFolder, showToast]
  );

  useEffect(() => {
    void loadFolder(currentFolder);
  }, [currentFolder, loadFolder]);

  const mountedAuthuserRef = useRef(currentAuthUser());
  useEffect(() => {
    return onUrlFolderChange((nextFolder) => {
      if (currentAuthUser() !== mountedAuthuserRef.current) return;
      setCurrentFolderState((prev) => (prev === nextFolder ? prev : nextFolder));
      setSelectedEmailId(null);
      setSelectedIds([]);
    });
  }, []);

  const refreshEmails = useCallback(() => {
    if (activeSearchRef.current) {
      const { query, filter } = activeSearchRef.current;
      void runServerSearch(query, filter);
      return;
    }
    folderCacheRef.current.delete(currentFolder);
    void loadFolder(currentFolder, { force: true });
  }, [currentFolder, loadFolder, runServerSearch]);

  const loadMore = useCallback(async () => {
    const cursor = nextCursorRef.current ?? (emails.length > 0 ? emails[emails.length - 1].timestamp : null);
    if (!cursor || isLoadingEmails || !hasMore) return;
    const seq = loadSeqRef.current;
    const search = activeSearchRef.current;
    setIsLoadingEmails(true);
    try {
      const res = search
        ? await mailApi.listMessages('all', {
            limit: PAGE_SIZE,
            before: cursor,
            q: search.query,
            from: search.filter.from,
            to: search.filter.to,
            subject: search.filter.subject,
            unread: search.filter.unreadOnly,
            starred: search.filter.starredOnly,
            hasAttachment: search.filter.hasAttachment,
          })
        : await mailApi.listMessages(currentFolder, { limit: PAGE_SIZE, before: cursor });
      if (seq !== loadSeqRef.current) return;
      const incoming = res.messages.map(toEmailMessage);
      const nextHasMore = res.nextBefore !== null;
      nextCursorRef.current = res.nextBefore;
      setEmails((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const merged = [...prev, ...incoming.filter((m) => !seen.has(m.id))];
        if (!search) {
          folderCacheRef.current.set(currentFolder, {
            emails: merged,
            hasMore: nextHasMore,
            nextCursor: res.nextBefore,
            at: Date.now(),
          });
        }
        return merged;
      });
      setHasMore(nextHasMore);
    } catch (err) {
      if (seq === loadSeqRef.current) showToast(errorText(err));
    } finally {
      if (seq === loadSeqRef.current) setIsLoadingEmails(false);
    }
  }, [emails, isLoadingEmails, hasMore, currentFolder, showToast]);

  const setCurrentFolder = useCallback((folder: EmailFolder) => {
    // Clearing the ref alone was not enough: the search text stayed in context,
    // so the debounced search effect fired again and replaced the folder view
    // with `folder=all` results about 240 ms later.
    activeSearchRef.current = null;
    onClearSearch?.();
    setCurrentFolderState(folder);
    setSelectedEmailId(null);
    setSelectedIds([]);
    writeFolderToUrl(folder);
  }, [onClearSearch]);

  const fetchAndCacheMessage = useCallback(
    async (id: string): Promise<EmailMessage | null> => {
      const cached = getCachedDetail(accountCache, id);
      const etag = cached ? etagCacheRef.current.get(id) : undefined;
      const { message, etag: nextEtag, notModified } = await mailApi.getMessage(id, { etag });
      if (nextEtag) etagCacheRef.current.set(id, nextEtag);
      if (notModified && cached) return cached;
      if (message) {
        const full = toEmailMessage(message);
        setCachedDetail(accountCache, full.id, full, nextEtag);
        return full;
      }
      return cached ?? null;
    },
    [accountCache]
  );

  const prefetchEmail = useCallback(
    (id: string) => {
      if (detailCacheRef.current.has(id) || prefetchingRef.current.has(id)) return;
      prefetchingRef.current.add(id);
      fetchAndCacheMessage(id)
        .catch(() => undefined)
        .finally(() => prefetchingRef.current.delete(id));
    },
    [fetchAndCacheMessage]
  );

  useEffect(() => {
    if (!selectedEmailId) {
      setOpenedMessage(null);
      setIsLoadingSelected(false);
      return;
    }
    let cancelled = false;
    const cachedDetail = getCachedDetail(accountCache, selectedEmailId);
    setOpenedMessage(cachedDetail ?? null);
    setIsLoadingSelected(!cachedDetail);

    fetchAndCacheMessage(selectedEmailId)
      .then((full) => {
        if (cancelled || !full) return;
        const markedUnreadAt = manualUnreadAtRef.current.get(full.id) ?? 0;
        const recentlyMarkedUnread = Date.now() - markedUnreadAt < 4000;
        if (!full.isRead && full.folder !== 'drafts' && !recentlyMarkedUnread) {
          mailApi.patchMessage(full.id, { isRead: true }).catch(() => undefined);
          const readCopy = { ...full, isRead: true };
          setCachedDetail(accountCache, full.id, readCopy);
          setOpenedMessage(readCopy);
          mutateCurrentList((prev) => prev.map((e) => (e.id === full.id ? { ...e, isRead: true } : e)));
          updateAcrossCaches((prev) => prev.map((e) => (e.id === full.id ? { ...e, isRead: true } : e)));
        } else {
          setOpenedMessage(full);
          mutateCurrentList((prev) => prev.map((e) => (e.id === full.id ? { ...e, isRead: full.isRead } : e)));
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) showToast(errorText(err));
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSelected(false);
      });

    return () => {
      cancelled = true;
    };
  }, [accountCache, selectedEmailId, fetchAndCacheMessage, mutateCurrentList, updateAcrossCaches, showToast]);

  const selectedEmail = useMemo(() => {
    if (!selectedEmailId) return null;
    if (openedMessage && openedMessage.id === selectedEmailId) return openedMessage;
    return emails.find((e) => e.id === selectedEmailId) ?? null;
  }, [selectedEmailId, openedMessage, emails]);

  const toggleSelectId = useCallback((id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);

  const selectAllIds = useCallback((ids: string[]) => setSelectedIds(ids), []);
  const clearSelection = useCallback(() => setSelectedIds([]), []);

  const actions = useMailboxActions({
    accountCache,
    emails,
    openedMessage,
    setOpenedMessage,
    setSelectedEmailId,
    setSelectedIds,
    currentFolder,
    mutateCurrentList,
    updateAcrossCaches,
    loadFolder,
    showToast,
    manualUnreadAtRef,
  });

  const unreadInboxCount = useMemo(() => {
    if (currentFolder === 'inbox' && !activeSearchRef.current) {
      return emails.filter((e) => !e.isRead).length;
    }
    const inbox = folderCacheRef.current.get('inbox')?.emails;
    if (!inbox) return -1;
    return inbox.filter((e) => !e.isRead).length;
  }, [currentFolder, emails]);

  const clearCaches = useCallback(() => {
    folderCacheRef.current.clear();
    detailCacheRef.current.clear();
    etagCacheRef.current.clear();
    prefetchingRef.current.clear();
    nextCursorRef.current = null;
    activeSearchRef.current = null;
    loadSeqRef.current += 1;
  }, []);

  const resetForAccountSwitch = useCallback(() => {
    clearCaches();
    setEmails([]);
    setHasMore(false);
    setSelectedEmailId(null);
    setOpenedMessage(null);
    setSelectedIds([]);
    actions.setPendingDeleteConfirm(null);
  }, [actions, clearCaches]);

  const resetForAccountSignOut = useCallback(() => {
    clearCaches();
    setEmails([]);
    setSelectedEmailId(null);
    setOpenedMessage(null);
    actions.setPendingDeleteConfirm(null);
  }, [actions, clearCaches]);

  return {
    emails,
    isLoadingEmails,
    isRefreshing,
    emailsError,
    hasMore,
    currentFolder,
    setCurrentFolder,
    selectedEmailId,
    setSelectedEmailId,
    selectedEmail,
    isLoadingSelected,
    selectedIds,
    toggleSelectId,
    selectAllIds,
    clearSelection,
    ...actions,
    fetchAndCacheMessage,
    invalidateFolders,
    loadFolder,
    runServerSearch,
    refreshEmails,
    loadMore,
    prefetchEmail,
    unreadInboxCount,
    resetForAccountSwitch,
    resetForAccountSignOut,
  };
}

export type MailboxStore = ReturnType<typeof useMailbox>;
