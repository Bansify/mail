// =============================================================================
// The mailbox itself: which folder is open, the list, its caches, the opened
// message, selection and the message actions.
//
// Split out of MailContext.tsx so each file stays small.
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EmailFolder, EmailMessage } from '../types/email';
import { mailApi } from '../services/mailApi';
import { errorText, toEmailMessage } from './mailHelpers';
import { PAGE_SIZE } from './mailContextTypes';
import { folderFromHash, writeFolderToUrl } from '../services/authuser';
import { accountMailboxCache } from '../services/mailboxCache';

/**
 * `accountKey` is the Accounts slot id. Each account's lists, opened messages
 * and ETags live in a module-level cache under that key, so switching back to
 * an account paints its last inbox in the same frame instead of waiting.
 */
export function useMailbox({
  showToast,
  accountKey,
}: {
  showToast: (message: string) => void;
  accountKey: string;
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

  /** Updates both React state and the current folder's memory cache together. */
  const mutateCurrentList = useCallback(
    (updater: (list: EmailMessage[]) => EmailMessage[]) => {
      setEmails((prev) => {
        const next = updater(prev);
        const existing = folderCacheRef.current.get(currentFolder);
        folderCacheRef.current.set(currentFolder, {
          emails: next,
          hasMore: existing?.hasMore ?? false,
          at: Date.now(),
        });
        return next;
      });
    },
    [currentFolder]
  );

  const invalidateFolders = useCallback((folders: EmailFolder[]) => {
    for (const f of folders) {
      folderCacheRef.current.delete(f);
    }
  }, []);

  const loadFolder = useCallback(
    async (folder: EmailFolder, _opts: { force?: boolean } = {}) => {
      const seq = ++loadSeqRef.current;
      const cached = folderCacheRef.current.get(folder);
      if (cached) {
        setEmails(cached.emails);
        setHasMore(cached.hasMore);
        setEmailsError(null);
        setIsLoadingEmails(false);
        setIsRefreshing(true);
      } else {
        setEmails([]);
        setHasMore(false);
        setEmailsError(null);
        setIsLoadingEmails(true);
        setIsRefreshing(false);
      }
      try {
        const res = await mailApi.listMessages(folder, { limit: PAGE_SIZE });
        if (seq !== loadSeqRef.current) return;
        const next = res.messages.map(toEmailMessage);
        setEmails(next);
        setHasMore(res.nextBefore !== null);
        folderCacheRef.current.set(folder, { emails: next, hasMore: res.nextBefore !== null, at: Date.now() });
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

  useEffect(() => {
    void loadFolder(currentFolder);
  }, [currentFolder, loadFolder]);

  const refreshEmails = useCallback(() => {
    folderCacheRef.current.delete(currentFolder);
    void loadFolder(currentFolder, { force: true });
  }, [currentFolder, loadFolder]);

  const loadMore = useCallback(async () => {
    const last = emails[emails.length - 1];
    if (!last || isLoadingEmails) return;
    setIsLoadingEmails(true);
    try {
      const res = await mailApi.listMessages(currentFolder, { limit: PAGE_SIZE, before: last.timestamp });
      const incoming = res.messages.map(toEmailMessage);
      const nextHasMore = res.nextBefore !== null;
      setEmails((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const merged = [...prev, ...incoming.filter((m) => !seen.has(m.id))];
        folderCacheRef.current.set(currentFolder, {
          emails: merged,
          hasMore: nextHasMore,
          at: Date.now(),
        });
        return merged;
      });
      setHasMore(nextHasMore);
    } catch (err) {
      showToast(errorText(err));
    } finally {
      setIsLoadingEmails(false);
    }
  }, [emails, isLoadingEmails, currentFolder, showToast]);

  const setCurrentFolder = useCallback((folder: EmailFolder) => {
    setCurrentFolderState(folder);
    setSelectedEmailId(null);
    setSelectedIds([]);
    writeFolderToUrl(folder);
  }, []);

  // ----- Opening & prefetching a message (with ETag / 304 support) -----------
  const fetchAndCacheMessage = useCallback(async (id: string): Promise<EmailMessage | null> => {
    const cached = detailCacheRef.current.get(id);
    const etag = cached ? etagCacheRef.current.get(id) : undefined;
    const { message, etag: nextEtag, notModified } = await mailApi.getMessage(id, { etag });
    if (nextEtag) etagCacheRef.current.set(id, nextEtag);
    if (notModified && cached) {
      return cached;
    }
    if (message) {
      const full = toEmailMessage(message);
      detailCacheRef.current.set(full.id, full);
      return full;
    }
    return cached ?? null;
  }, []);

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
    const cachedDetail = detailCacheRef.current.get(selectedEmailId);
    setOpenedMessage(cachedDetail ?? null);
    setIsLoadingSelected(!cachedDetail);

    fetchAndCacheMessage(selectedEmailId)
      .then((full) => {
        if (cancelled || !full) return;
        setOpenedMessage(full);
        mutateCurrentList((prev) => prev.map((e) => (e.id === full.id ? { ...e, isRead: full.isRead } : e)));
        if (!full.isRead && full.folder !== 'drafts') {
          mailApi.patchMessage(full.id, { isRead: true }).catch(() => undefined);
          const readCopy = { ...full, isRead: true };
          detailCacheRef.current.set(full.id, readCopy);
          setOpenedMessage(readCopy);
          mutateCurrentList((prev) => prev.map((e) => (e.id === full.id ? { ...e, isRead: true } : e)));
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
  }, [selectedEmailId, fetchAndCacheMessage, mutateCurrentList, showToast]);

  const selectedEmail = useMemo(() => {
    if (!selectedEmailId) return null;
    if (openedMessage && openedMessage.id === selectedEmailId) return openedMessage;
    return emails.find((e) => e.id === selectedEmailId) ?? null;
  }, [selectedEmailId, openedMessage, emails]);

  // ----- Selection -----------------------------------------------------------
  const toggleSelectId = useCallback((id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);

  const selectAllIds = useCallback((ids: string[]) => setSelectedIds(ids), []);
  const clearSelection = useCallback(() => setSelectedIds([]), []);

  // ----- Message actions -----------------------------------------------------
  const removeFromList = useCallback(
    (ids: string[]) => {
      mutateCurrentList((prev) => prev.filter((e) => !ids.includes(e.id)));
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
      setSelectedEmailId((cur) => (cur && ids.includes(cur) ? null : cur));
    },
    [mutateCurrentList]
  );

  const toggleStar = useCallback(
    (id: string) => {
      const current = emails.find((e) => e.id === id) ?? (openedMessage?.id === id ? openedMessage : null);
      if (!current) return;
      const next = !current.isStarred;
      const apply = (value: boolean) => {
        mutateCurrentList((prev) => prev.map((e) => (e.id === id ? { ...e, isStarred: value } : e)));
        setOpenedMessage((prev) => (prev && prev.id === id ? { ...prev, isStarred: value } : prev));
        const cachedDetail = detailCacheRef.current.get(id);
        if (cachedDetail) detailCacheRef.current.set(id, { ...cachedDetail, isStarred: value });
        if (currentFolder !== 'starred') folderCacheRef.current.delete('starred');
      };
      apply(next);
      mailApi.patchMessage(id, { isStarred: next }).catch((err: unknown) => {
        apply(!next);
        showToast(errorText(err));
      });
      if (!next && currentFolder === 'starred') removeFromList([id]);
    },
    [emails, openedMessage, currentFolder, showToast, removeFromList, mutateCurrentList]
  );

  const markAsRead = useCallback(
    (ids: string[], isRead: boolean) => {
      if (ids.length === 0) return;
      mutateCurrentList((prev) => prev.map((e) => (ids.includes(e.id) ? { ...e, isRead } : e)));
      setOpenedMessage((prev) => (prev && ids.includes(prev.id) ? { ...prev, isRead } : prev));
      for (const id of ids) {
        const cached = detailCacheRef.current.get(id);
        if (cached) detailCacheRef.current.set(id, { ...cached, isRead });
      }
      Promise.all(ids.map((id) => mailApi.patchMessage(id, { isRead }))).catch((err: unknown) => {
        showToast(errorText(err));
        void loadFolder(currentFolder);
      });
      setSelectedIds([]);
      showToast(isRead ? 'Marked as read' : 'Marked as unread');
    },
    [currentFolder, loadFolder, mutateCurrentList, showToast]
  );

  const archiveEmails = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      removeFromList(ids);
      folderCacheRef.current.delete('archive');
      Promise.all(ids.map((id) => mailApi.patchMessage(id, { moveToArchive: true }))).catch((err: unknown) => {
        showToast(errorText(err));
        void loadFolder(currentFolder);
      });
      setSelectedIds([]);
      showToast(ids.length > 1 ? `${ids.length} conversations archived` : 'Conversation archived');
    },
    [currentFolder, loadFolder, removeFromList, showToast]
  );

  const restoreEmails = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      removeFromList(ids);
      folderCacheRef.current.delete('inbox');
      Promise.all(ids.map((id) => mailApi.patchMessage(id, { moveToInbox: true }))).catch((err: unknown) => {
        showToast(errorText(err));
        void loadFolder(currentFolder);
      });
      setSelectedIds([]);
      showToast(ids.length > 1 ? `${ids.length} conversations moved to Inbox` : 'Moved to Inbox');
    },
    [currentFolder, loadFolder, removeFromList, showToast]
  );

  const deleteEmails = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      if (currentFolder === 'trash') {
        removeFromList(ids);
        for (const id of ids) {
          detailCacheRef.current.delete(id);
          etagCacheRef.current.delete(id);
        }
        Promise.all(ids.map((id) => mailApi.deleteTrashed(id))).catch((err: unknown) => {
          showToast(errorText(err));
          void loadFolder(currentFolder);
        });
        showToast(ids.length > 1 ? `${ids.length} messages deleted forever` : 'Message deleted forever');
        return;
      }
      removeFromList(ids);
      folderCacheRef.current.delete('trash');
      Promise.all(ids.map((id) => mailApi.patchMessage(id, { moveToTrash: true }))).catch((err: unknown) => {
        showToast(errorText(err));
        void loadFolder(currentFolder);
      });
      showToast(ids.length > 1 ? `${ids.length} conversations moved to Trash` : 'Conversation moved to Trash');
    },
    [currentFolder, loadFolder, removeFromList, showToast]
  );

  const emptyTrash = useCallback(async () => {
    const trashedIds = emails.map((e) => e.id);
    removeFromList(trashedIds);
    for (const id of trashedIds) {
      detailCacheRef.current.delete(id);
      etagCacheRef.current.delete(id);
    }
    try {
      await mailApi.emptyTrash();
      folderCacheRef.current.set('trash', { emails: [], hasMore: false, at: Date.now() });
      showToast('Trash emptied');
    } catch (err) {
      showToast(errorText(err));
      void loadFolder('trash');
    }
  }, [emails, loadFolder, removeFromList, showToast]);

  const unreadInboxCount = useMemo(() => {
    const inbox = currentFolder === 'inbox' ? emails : folderCacheRef.current.get('inbox')?.emails;
    if (!inbox) return -1;
    return inbox.filter((e) => !e.isRead).length;
  }, [currentFolder, emails]);

  const clearCaches = useCallback(() => {
    folderCacheRef.current.clear();
    detailCacheRef.current.clear();
    etagCacheRef.current.clear();
    prefetchingRef.current.clear();
    loadSeqRef.current += 1;
  }, []);

  const resetForAccountSwitch = useCallback(() => {
    clearCaches();
    setEmails([]);
    setHasMore(false);
    setSelectedEmailId(null);
    setOpenedMessage(null);
    setSelectedIds([]);
  }, [clearCaches]);

  const resetForAccountSignOut = useCallback(() => {
    clearCaches();
    setEmails([]);
    setSelectedEmailId(null);
    setOpenedMessage(null);
  }, [clearCaches]);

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
    toggleStar,
    markAsRead,
    deleteEmails,
    archiveEmails,
    restoreEmails,
    emptyTrash,
    fetchAndCacheMessage,
    invalidateFolders,
    loadFolder,
    refreshEmails,
    loadMore,
    prefetchEmail,
    unreadInboxCount,
    resetForAccountSwitch,
    resetForAccountSignOut,
  };
}

export type MailboxStore = ReturnType<typeof useMailbox>;
