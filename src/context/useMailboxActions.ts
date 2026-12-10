// =============================================================================
// Bulk and single-message mutations for useMailbox (split to stay < 500 lines).
// =============================================================================

import { useCallback, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { EmailFolder, EmailMessage } from '../types/email';
import { mailApi } from '../services/mailApi';
import { errorText } from './mailHelpers';
import type { PendingDeleteConfirm } from './mailContextTypes';
import { type AccountMailboxCache, setCachedDetail } from '../services/mailboxCache';

async function runBatches(
  ids: string[],
  payload: Omit<Parameters<typeof mailApi.batchMessages>[0], 'ids'>
): Promise<void> {
  for (let i = 0; i < ids.length; i += 100) {
    await mailApi.batchMessages({ ids: ids.slice(i, i + 100), ...payload });
  }
}

export function useMailboxActions({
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
}: {
  accountCache: AccountMailboxCache;
  emails: EmailMessage[];
  openedMessage: EmailMessage | null;
  setOpenedMessage: Dispatch<SetStateAction<EmailMessage | null>>;
  setSelectedEmailId: Dispatch<SetStateAction<string | null>>;
  setSelectedIds: Dispatch<SetStateAction<string[]>>;
  currentFolder: EmailFolder;
  mutateCurrentList: (updater: (list: EmailMessage[]) => EmailMessage[]) => void;
  updateAcrossCaches: (updater: (list: EmailMessage[]) => EmailMessage[]) => void;
  loadFolder: (folder: EmailFolder, opts?: { force?: boolean }) => Promise<void>;
  showToast: (message: string, action?: { label: string; onClick: () => void }) => void;
  manualUnreadAtRef: MutableRefObject<Map<string, number>>;
}) {
  const [pendingDeleteConfirm, setPendingDeleteConfirm] = useState<PendingDeleteConfirm>(null);
  const folderCacheRef = useRef(accountCache.folders);
  const detailCacheRef = useRef(accountCache.details);
  const etagCacheRef = useRef(accountCache.etags);

  // Keep refs pointed at the active account cache when switching accounts.
  folderCacheRef.current = accountCache.folders;
  detailCacheRef.current = accountCache.details;
  etagCacheRef.current = accountCache.etags;

  const removeFromList = useCallback(
    (ids: string[]) => {
      mutateCurrentList((prev) => prev.filter((e) => !ids.includes(e.id)));
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
      setSelectedEmailId((cur) => (cur && ids.includes(cur) ? null : cur));
    },
    [mutateCurrentList, setSelectedEmailId, setSelectedIds]
  );

  const toggleStar = useCallback(
    (id: string) => {
      const current = emails.find((e) => e.id === id) ?? (openedMessage?.id === id ? openedMessage : null);
      if (!current) return;
      const next = !current.isStarred;
      const apply = (value: boolean) => {
        mutateCurrentList((prev) => prev.map((e) => (e.id === id ? { ...e, isStarred: value } : e)));
        updateAcrossCaches((prev) => prev.map((e) => (e.id === id ? { ...e, isStarred: value } : e)));
        setOpenedMessage((prev) => (prev && prev.id === id ? { ...prev, isStarred: value } : prev));
        const cachedDetail = detailCacheRef.current.get(id);
        if (cachedDetail) setCachedDetail(accountCache, id, { ...cachedDetail, isStarred: value });
        if (currentFolder !== 'starred') folderCacheRef.current.delete('starred');
      };
      apply(next);
      mailApi.patchMessage(id, { isStarred: next }).catch((err: unknown) => {
        apply(!next);
        if (currentFolder === 'starred') void loadFolder('starred');
        showToast(errorText(err));
      });
      if (!next && currentFolder === 'starred') removeFromList([id]);
    },
    [
      accountCache,
      emails,
      openedMessage,
      currentFolder,
      showToast,
      removeFromList,
      mutateCurrentList,
      updateAcrossCaches,
      setOpenedMessage,
      loadFolder,
    ]
  );

  const markAsRead = useCallback(
    (ids: string[], isRead: boolean) => {
      if (ids.length === 0) return;
      if (!isRead) {
        const now = Date.now();
        for (const id of ids) manualUnreadAtRef.current.set(id, now);
      } else {
        for (const id of ids) manualUnreadAtRef.current.delete(id);
      }
      mutateCurrentList((prev) => prev.map((e) => (ids.includes(e.id) ? { ...e, isRead } : e)));
      updateAcrossCaches((prev) => prev.map((e) => (ids.includes(e.id) ? { ...e, isRead } : e)));
      setOpenedMessage((prev) => (prev && ids.includes(prev.id) ? { ...prev, isRead } : prev));
      for (const id of ids) {
        const cached = detailCacheRef.current.get(id);
        if (cached) setCachedDetail(accountCache, id, { ...cached, isRead });
      }
      runBatches(ids, { isRead }).catch((err: unknown) => {
        showToast(errorText(err));
        void loadFolder(currentFolder);
      });
      setSelectedIds([]);
      showToast(isRead ? 'Marked as read' : 'Marked as unread');
    },
    [
      accountCache,
      currentFolder,
      loadFolder,
      manualUnreadAtRef,
      mutateCurrentList,
      setOpenedMessage,
      setSelectedIds,
      updateAcrossCaches,
      showToast,
    ]
  );

  const moveWithBatch = useCallback(
    (
      ids: string[],
      payload: Omit<Parameters<typeof mailApi.batchMessages>[0], 'ids'>,
      targetFolder: EmailFolder,
      singleLabel: string,
      multiLabel: string
    ) => {
      if (ids.length === 0) return;
      removeFromList(ids);
      updateAcrossCaches((prev) => prev.filter((e) => !ids.includes(e.id)));
      folderCacheRef.current.delete(targetFolder);
      folderCacheRef.current.delete('starred');
      runBatches(ids, payload).catch((err: unknown) => {
        showToast(errorText(err));
        void loadFolder(currentFolder);
      });
      setSelectedIds([]);
      showToast(ids.length > 1 ? multiLabel.replace('{n}', String(ids.length)) : singleLabel);
    },
    [currentFolder, loadFolder, removeFromList, setSelectedIds, updateAcrossCaches, showToast]
  );

  const archiveEmails = useCallback(
    (ids: string[]) =>
      moveWithBatch(ids, { moveToArchive: true }, 'archive', 'Conversation archived', '{n} conversations archived'),
    [moveWithBatch]
  );

  const moveToSpam = useCallback(
    (ids: string[]) =>
      moveWithBatch(ids, { moveToSpam: true }, 'spam', 'Reported as spam', '{n} messages reported as spam'),
    [moveWithBatch]
  );

  const markNotSpam = useCallback(
    (ids: string[]) =>
      moveWithBatch(ids, { moveToInbox: true }, 'inbox', 'Moved to Inbox', '{n} messages moved to Inbox'),
    [moveWithBatch]
  );

  const restoreEmails = useCallback(
    (ids: string[]) =>
      moveWithBatch(ids, { moveToInbox: true }, 'inbox', 'Moved to Inbox', '{n} conversations moved to Inbox'),
    [moveWithBatch]
  );

  const deleteEmails = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      if (currentFolder === 'trash' || currentFolder === 'spam') {
        removeFromList(ids);
        updateAcrossCaches((prev) => prev.filter((e) => !ids.includes(e.id)));
        for (const id of ids) {
          detailCacheRef.current.delete(id);
          etagCacheRef.current.delete(id);
        }
        runBatches(ids, { deleteFromTrash: true }).catch((err: unknown) => {
          showToast(errorText(err));
          void loadFolder(currentFolder);
        });
        showToast(ids.length > 1 ? `${ids.length} messages deleted forever` : 'Message deleted forever');
        return;
      }
      moveWithBatch(ids, { moveToTrash: true }, 'trash', 'Conversation moved to Trash', '{n} conversations moved to Trash');
    },
    [currentFolder, loadFolder, moveWithBatch, removeFromList, updateAcrossCaches, showToast]
  );

  const emptyTrash = useCallback(async () => {
    const cachedTrashIds = folderCacheRef.current.get('trash')?.emails.map((e) => e.id) ?? [];
    const trashedIds = Array.from(new Set([...emails.map((e) => e.id), ...cachedTrashIds]));
    removeFromList(trashedIds);
    for (const id of trashedIds) {
      detailCacheRef.current.delete(id);
      etagCacheRef.current.delete(id);
    }
    try {
      await mailApi.emptyTrash();
      folderCacheRef.current.set('trash', { emails: [], hasMore: false, nextCursor: null, at: Date.now() });
      showToast('Trash emptied');
    } catch (err) {
      showToast(errorText(err));
      void loadFolder('trash');
    }
  }, [emails, loadFolder, removeFromList, showToast]);

  const requestDeleteEmails = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      if (currentFolder === 'trash' || currentFolder === 'spam') {
        setPendingDeleteConfirm({ kind: 'messages', ids });
        return;
      }
      deleteEmails(ids);
    },
    [currentFolder, deleteEmails]
  );

  const requestEmptyTrash = useCallback(() => {
    setPendingDeleteConfirm({ kind: 'empty_trash' });
  }, []);

  const cancelPendingDelete = useCallback(() => setPendingDeleteConfirm(null), []);

  const confirmPendingDelete = useCallback(() => {
    const pending = pendingDeleteConfirm;
    setPendingDeleteConfirm(null);
    if (!pending) return;
    if (pending.kind === 'empty_trash') {
      void emptyTrash();
    } else {
      deleteEmails(pending.ids);
    }
  }, [pendingDeleteConfirm, deleteEmails, emptyTrash]);

  return {
    pendingDeleteConfirm,
    setPendingDeleteConfirm,
    toggleStar,
    markAsRead,
    archiveEmails,
    moveToSpam,
    markNotSpam,
    restoreEmails,
    deleteEmails,
    emptyTrash,
    requestDeleteEmails,
    requestEmptyTrash,
    cancelPendingDelete,
    confirmPendingDelete,
  };
}
