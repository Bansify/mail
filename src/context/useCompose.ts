// =============================================================================
// Compose window hook: open/close/minimize, immediate draft flush, optional
// signature insertion & configurable Undo Send timer.
// =============================================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComposeData, EmailFolder } from '../types/email';
import { mailApi } from '../services/mailApi';
import { errorText } from './mailHelpers';
import { EMPTY_COMPOSE, type ComposeState } from './mailContextTypes';

interface UseComposeOptions {
  showToast: (message: string, action?: { label: string; onClick: () => void }) => void;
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
  const draftIdRef = useRef<string | null>(null);
  const lastDraftKeyRef = useRef<string>('');
  const pendingDraftRef = useRef<ComposeData | null>(null);
  const draftFlushingRef = useRef(false);
  const pendingSendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSendDataRef = useRef<ComposeData | null>(null);

  const openCompose = useCallback(
    (initialData?: Partial<ComposeData>) => {
      composeOpenRef.current = true;
      draftIdRef.current = initialData?.id ?? null;
      const shouldInsertSig =
        !initialData?.id && !initialData?.body && Boolean(defaultSignature.trim());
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
    async (data: ComposeData): Promise<boolean> => {
      try {
        const res = await mailApi.send({
          to: data.to,
          cc: data.cc,
          bcc: data.bcc,
          subject: data.subject,
          body: data.body,
          bodyHtml: data.bodyHtml ?? null,
          inReplyTo: data.inReplyTo ?? null,
          references: data.references ?? null,
          threadId: data.threadId ?? null,
          draftId: data.id ?? draftIdRef.current ?? undefined,
        });
        setSendRemainingToday(res.remainingToday);
        invalidateFolders(['sent', 'drafts']);
        showToast('Message sent');
        if (currentFolder === 'sent' || currentFolder === 'drafts') void loadFolder(currentFolder);
        return true;
      } catch (err) {
        showToast(errorText(err));
        return false;
      }
    },
    [currentFolder, invalidateFolders, loadFolder, setSendRemainingToday, showToast]
  );

  const sendEmail = useCallback(
    async (data: ComposeData): Promise<boolean> => {
      if (data.to.length === 0) {
        showToast('Add at least one recipient.');
        return false;
      }

      if (undoSendSeconds <= 0) {
        const ok = await executeSendNow(data);
        if (ok) closeCompose();
        return ok;
      }

      // Queue send so the user can Undo within undoSendSeconds.
      if (pendingSendTimerRef.current) {
        clearTimeout(pendingSendTimerRef.current);
        if (pendingSendDataRef.current) void executeSendNow(pendingSendDataRef.current);
      }

      const snapshot: ComposeData = { ...data, id: data.id ?? draftIdRef.current ?? undefined };
      pendingSendDataRef.current = snapshot;
      closeCompose();

      const timer = setTimeout(() => {
        pendingSendTimerRef.current = null;
        pendingSendDataRef.current = null;
        void executeSendNow(snapshot);
      }, undoSendSeconds * 1000);
      pendingSendTimerRef.current = timer;

      showToast(`Sending message in ${undoSendSeconds}s…`, {
        label: 'Undo',
        onClick: () => {
          if (pendingSendTimerRef.current === timer) {
            clearTimeout(timer);
            pendingSendTimerRef.current = null;
            pendingSendDataRef.current = null;
            openCompose(snapshot);
            showToast('Sending cancelled');
          }
        },
      });
      return true;
    },
    [closeCompose, executeSendNow, openCompose, showToast, undoSendSeconds]
  );

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingSendTimerRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  const flushDrafts = useCallback(async () => {
    if (draftFlushingRef.current) return;
    draftFlushingRef.current = true;
    try {
      while (pendingDraftRef.current) {
        const data = pendingDraftRef.current;
        pendingDraftRef.current = null;

        const key = JSON.stringify({ ...data, id: undefined });
        if (key === lastDraftKeyRef.current) continue;

        const isEmpty =
          !data.subject.trim() && !data.body.trim() && data.to.length === 0 && data.cc.length === 0 && data.bcc.length === 0;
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
          showToast(errorText(err));
        }
      }
    } finally {
      draftFlushingRef.current = false;
    }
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
    async (data?: ComposeData) => {
      if (data) pendingDraftRef.current = data;
      await flushDrafts();
    },
    [flushDrafts]
  );

  const discardCompose = useCallback(() => {
    const id = draftIdRef.current;
    closeCompose();
    if (id) {
      mailApi.deleteDraft(id).catch(() => undefined);
      invalidateFolders(['drafts']);
      if (currentFolder === 'drafts') void loadFolder('drafts');
    }
  }, [closeCompose, currentFolder, invalidateFolders, loadFolder]);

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
