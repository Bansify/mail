// =============================================================================
// Compose window hook: open/close/minimize, concurrency-safe draft flush,
// signature insertion & per-message account-bound Undo Send timer.
// =============================================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComposeData, EmailFolder } from '../types/email';
import { mailApi } from '../services/mailApi';
import { currentAuthUser } from '../services/authuser';
import { errorText } from './mailHelpers';
import { EMPTY_COMPOSE, type ComposeState } from './mailContextTypes';

interface UseComposeOptions {
  showToast: (message: string, action?: { label: string; onClick: () => void; durationMs?: number }) => void;
  currentFolder: EmailFolder;
  loadFolder: (folder: EmailFolder, opts?: { force?: boolean }) => Promise<void>;
  invalidateFolders: (folders: EmailFolder[]) => void;
  setSendRemainingToday: (value: number | null) => void;
  defaultSignature?: string;
  undoSendSeconds?: number;
}

export function useCompose({
  showToast,
  currentFolder,
  loadFolder,
  invalidateFolders,
  setSendRemainingToday,
  defaultSignature = '',
  undoSendSeconds = 5,
}: UseComposeOptions) {
  const [composeState, setComposeState] = useState<ComposeState>({
    isOpen: false,
    isMinimized: false,
    isMaximized: false,
    data: EMPTY_COMPOSE,
  });

  const composeOpenRef = useRef(false);
  const currentFolderRef = useRef<EmailFolder>(currentFolder);
  currentFolderRef.current = currentFolder;

  const draftIdRef = useRef<string | null>(null);
  const lastDraftKeyRef = useRef<string>('');
  const pendingDraftRef = useRef<ComposeData | null>(null);
  const activeDrainPromiseRef = useRef<Promise<boolean> | null>(null);
  const pendingTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const nextSendSeqRef = useRef(1);

  const openCompose = useCallback(
    (initialData?: Partial<ComposeData>) => {
      composeOpenRef.current = true;
      draftIdRef.current = initialData?.id ?? null;
      const shouldInsertSig = !initialData?.id && !initialData?.body && Boolean(defaultSignature.trim());
      const initialBody = initialData?.body ?? (shouldInsertSig ? `\n\n-- \n${defaultSignature.trim()}` : '');
      const initialCompose: ComposeData = {
        id: initialData?.id,
        to: initialData?.to || [],
        cc: initialData?.cc || [],
        bcc: initialData?.bcc || [],
        subject: initialData?.subject || '',
        body: initialBody,
        bodyHtml: initialData?.bodyHtml ?? null,
        inReplyTo: initialData?.inReplyTo ?? null,
        references: initialData?.references ?? null,
        threadId: initialData?.threadId ?? null,
      };
      lastDraftKeyRef.current = JSON.stringify({ ...initialCompose, id: undefined });
      setComposeState({
        isOpen: true,
        isMinimized: false,
        isMaximized: false,
        data: initialCompose,
      });
    },
    [defaultSignature]
  );

  const closeCompose = useCallback(() => {
    composeOpenRef.current = false;
    pendingDraftRef.current = null;
    draftIdRef.current = null;
    lastDraftKeyRef.current = '';
    setComposeState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const minimizeCompose = useCallback(() => {
    setComposeState((prev) => ({ ...prev, isMinimized: !prev.isMinimized }));
  }, []);

  const maximizeCompose = useCallback(() => {
    setComposeState((prev) => ({ ...prev, isMaximized: !prev.isMaximized }));
  }, []);

  const setComposeData = useCallback((data: ComposeData) => {
    setComposeState((prev) => ({ ...prev, data }));
  }, []);

  const executeSendNow = useCallback(
    async (snapshot: ComposeData, targetAuthuser: number, capturedDraftId?: string): Promise<boolean> => {
      try {
        const res = await mailApi.send(
          {
            to: snapshot.to,
            cc: snapshot.cc,
            bcc: snapshot.bcc,
            subject: snapshot.subject,
            body: snapshot.body,
            bodyHtml: snapshot.bodyHtml ?? null,
            inReplyTo: snapshot.inReplyTo ?? null,
            references: snapshot.references ?? null,
            threadId: snapshot.threadId ?? null,
            draftId: capturedDraftId,
            attachmentIds: snapshot.attachmentIds,
          },
          { authuser: targetAuthuser }
        );
        if (currentAuthUser() === targetAuthuser) {
          setSendRemainingToday(res.remainingToday);
          invalidateFolders(['sent', 'drafts']);
          const activeFolder = currentFolderRef.current;
          if (activeFolder === 'sent' || activeFolder === 'drafts') void loadFolder(activeFolder);
          showToast('Message sent');
        }
        return true;
      } catch (err) {
        if (currentAuthUser() === targetAuthuser) {
          showToast(errorText(err), {
            label: 'Retry',
            durationMs: 10000,
            onClick: () => {
              if (!composeOpenRef.current) openCompose(snapshot);
            },
          });
        }
        return false;
      }
    },
    [invalidateFolders, loadFolder, openCompose, setSendRemainingToday, showToast]
  );

  const sendEmail = useCallback(
    async (data: ComposeData): Promise<boolean> => {
      if (data.to.length === 0) {
        showToast('Add at least one recipient.');
        return false;
      }

      const queuedAuthuser = currentAuthUser();
      const capturedDraftId = data.id ?? draftIdRef.current ?? undefined;
      const snapshot: ComposeData = { ...data, id: capturedDraftId };

      if (undoSendSeconds <= 0) {
        const ok = await executeSendNow(snapshot, queuedAuthuser, capturedDraftId);
        if (ok) closeCompose();
        return ok;
      }

      const sendSeq = nextSendSeqRef.current++;
      closeCompose();

      const timer = setTimeout(() => {
        pendingTimersRef.current.delete(sendSeq);
        void executeSendNow(snapshot, queuedAuthuser, capturedDraftId);
      }, undoSendSeconds * 1000);
      pendingTimersRef.current.set(sendSeq, timer);

      showToast(`Sending message in ${undoSendSeconds}s…`, {
        label: 'Undo',
        durationMs: undoSendSeconds * 1000 + 500,
        onClick: () => {
          const active = pendingTimersRef.current.get(sendSeq);
          if (active) {
            clearTimeout(active);
            pendingTimersRef.current.delete(sendSeq);
            if (!composeOpenRef.current) openCompose(snapshot);
            showToast('Sending cancelled');
          }
        },
      });
      return true;
    },
    [closeCompose, executeSendNow, openCompose, showToast, undoSendSeconds]
  );

  useEffect(() => {
    const timers = pendingTimersRef.current;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (timers.size > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  const flushDrafts = useCallback((): Promise<boolean> => {
    if (activeDrainPromiseRef.current) {
      return activeDrainPromiseRef.current;
    }
    const promise = (async (): Promise<boolean> => {
      let allSucceeded = true;
      try {
        while (pendingDraftRef.current) {
          const data = pendingDraftRef.current;
          pendingDraftRef.current = null;

          const key = JSON.stringify({ ...data, id: undefined });
          if (key === lastDraftKeyRef.current) continue;

          const isEmpty =
            !data.subject.trim() &&
            !data.body.trim() &&
            data.to.length === 0 &&
            data.cc.length === 0 &&
            data.bcc.length === 0;
          if (isEmpty) {
            if (draftIdRef.current) {
              const id = draftIdRef.current;
              draftIdRef.current = null;
              await mailApi.deleteDraft(id).catch(() => undefined);
              invalidateFolders(['drafts']);
            }
            lastDraftKeyRef.current = key;
            continue;
          }

          try {
            const { message } = await mailApi.saveDraft({ ...data, id: data.id ?? draftIdRef.current ?? undefined });
            draftIdRef.current = message.id;
            lastDraftKeyRef.current = key;
            invalidateFolders(['drafts']);
            if (composeOpenRef.current) {
              setComposeState((prev) => (prev.isOpen ? { ...prev, data: { ...prev.data, id: message.id } } : prev));
            }
          } catch (err) {
            allSucceeded = false;
            showToast(errorText(err));
          }
        }
        return allSucceeded;
      } finally {
        activeDrainPromiseRef.current = null;
      }
    })();

    activeDrainPromiseRef.current = promise;
    return promise;
  }, [invalidateFolders, showToast]);

  const saveDraft = useCallback(
    (data: ComposeData) => {
      if (!composeOpenRef.current) return;
      pendingDraftRef.current = data;
      void flushDrafts();
    },
    [flushDrafts]
  );

  const flushDraftNow = useCallback(
    async (data?: ComposeData): Promise<boolean> => {
      if (data) pendingDraftRef.current = data;
      const firstOk = await flushDrafts();
      if (pendingDraftRef.current) {
        return (await flushDrafts()) && firstOk;
      }
      return firstOk;
    },
    [flushDrafts]
  );

  const discardCompose = useCallback(() => {
    const id = draftIdRef.current;
    closeCompose();
    if (id) {
      mailApi.deleteDraft(id).catch(() => undefined);
      invalidateFolders(['drafts']);
      if (currentFolderRef.current === 'drafts') void loadFolder('drafts');
    }
  }, [closeCompose, invalidateFolders, loadFolder]);

  return {
    composeState,
    openCompose,
    closeCompose,
    discardCompose,
    minimizeCompose,
    maximizeCompose,
    setComposeData,
    sendEmail,
    saveDraft,
    flushDrafts,
    flushDraftNow,
  };
}

export type ComposeStore = ReturnType<typeof useCompose>;
