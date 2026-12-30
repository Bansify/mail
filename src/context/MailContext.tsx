// =============================================================================
// The mail store: one provider, composed from modular hooks.
// =============================================================================

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EmailFolder, MailUserPreferences, UserProfile } from '../types/email';
import { mailApi, type AccountSummary, type SessionUser } from '../services/mailApi';
import { errorText, initials, toComposeData, toEmailMessage } from './mailHelpers';
import {
  EMPTY_FILTER,
  MailContext,
  type MailContextType,
  type SearchFilterOptions,
  type ToastInfo,
} from './mailContextTypes';
import { useMailbox } from './useMailbox';
import { useCompose } from './useCompose';
import { useMailboxSettings } from './useMailboxSettings';
import { useAccountsSwitcher } from './useAccountsSwitcher';
import { useEntitlements } from '../hooks/useEntitlements';
import { extractEmailAddress } from '../lib/sanitizeHtml';

const DEFAULT_PREFERENCES: MailUserPreferences = {
  signature: '',
  blockExternalImages: true,
  splitView: 'none',
  blockedSenders: [],
  undoSendSeconds: 5,
};

export const MailProvider: React.FC<{
  user: SessionUser;
  sendRemainingToday: number | null;
  dailySendLimit: number | null;
  sessionMetaStatus: 'loading' | 'ready' | 'error';
  refreshSessionMeta: () => void;
  accountUrl: string;
  accountsWebOrigin?: string;
  authuser: number;
  activeId: string | null;
  accounts: AccountSummary[];
  unread: Record<string, number> | null;
  onSessionChanged: () => Promise<void>;
  onSwitchAccount: (account: AccountSummary, all: AccountSummary[], unread: Record<string, number>) => void;
  children: React.ReactNode;
}> = ({
  user,
  sendRemainingToday: quotaFromMeta,
  dailySendLimit,
  sessionMetaStatus,
  refreshSessionMeta,
  accountUrl,
  accountsWebOrigin = '',
  authuser,
  activeId,
  accounts: initialAccounts,
  unread: initialUnread,
  onSessionChanged,
  onSwitchAccount,
  children,
}) => {
  const [sendRemainingToday, setSendRemainingToday] = useState<number | null>(quotaFromMeta);

  useEffect(() => {
    if (quotaFromMeta !== null) setSendRemainingToday(quotaFromMeta);
  }, [quotaFromMeta]);

  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isKeyboardHelpOpen, setIsKeyboardHelpOpen] = useState(false);
  const [userPreferences, setUserPreferences] = useState<MailUserPreferences>(DEFAULT_PREFERENCES);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<SearchFilterOptions>(EMPTY_FILTER);
  const [isSearchFilterOpen, setIsSearchFilterOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('bansify_mail_theme') ?? localStorage.getItem('gothwad_mail_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // ignore storage errors
    }
    return 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('bansify_mail_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const [toast, setToast] = useState<ToastInfo | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefsEpochRef = useRef(0);

  const showToast = useCallback(
    (message: string, action?: { label: string; onClick: () => void; durationMs?: number }) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToast({ id, message, actionLabel: action?.label, onAction: action?.onClick });
      const timeout = action?.durationMs ?? (action ? 6500 : 4500);
      toastTimerRef.current = setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, timeout);
    },
    []
  );

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const startEpoch = prefsEpochRef.current;
    mailApi
      .getPreferences()
      .then((prefs) => {
        if (!cancelled && prefs && prefsEpochRef.current === startEpoch) {
          setUserPreferences({
            ...DEFAULT_PREFERENCES,
            ...prefs,
            blockedSenders: Array.isArray(prefs.blockedSenders) ? prefs.blockedSenders : [],
          });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [authuser, activeId]);

  const updateUserPreferences = useCallback(
    async (patch: Partial<MailUserPreferences>): Promise<boolean> => {
      prefsEpochRef.current += 1;
      const prev = userPreferences;
      const optimistic = { ...prev, ...patch };
      setUserPreferences(optimistic);
      try {
        const saved = await mailApi.updatePreferences(patch);
        setUserPreferences({
          ...DEFAULT_PREFERENCES,
          ...saved,
          blockedSenders: Array.isArray(saved?.blockedSenders) ? saved.blockedSenders : prev.blockedSenders,
        });
        return true;
      } catch (err) {
        setUserPreferences(prev);
        showToast(errorText(err));
        return false;
      }
    },
    [userPreferences, showToast]
  );

  const setSplitView = useCallback(
    (mode: 'none' | 'vertical' | 'horizontal') => {
      void updateUserPreferences({ splitView: mode });
    },
    [updateUserPreferences]
  );

  const clearSearch = useCallback(() => {
    setSearchQuery('');
    setSearchFilter(EMPTY_FILTER);
  }, []);

  const mailbox = useMailbox({
    showToast,
    accountKey: activeId ?? `u${authuser}`,
    onClearSearch: clearSearch,
  });

  const compose = useCompose({
    showToast,
    currentFolder: mailbox.currentFolder,
    loadFolder: mailbox.loadFolder,
    invalidateFolders: mailbox.invalidateFolders,
    setSendRemainingToday,
    defaultSignature: userPreferences.signature,
    undoSendSeconds: userPreferences.undoSendSeconds,
  });

  const openDraft = useCallback(
    async (id: string) => {
      try {
        const detail = await mailbox.fetchAndCacheMessage(id);
        if (detail) compose.openCompose(toComposeData(detail));
      } catch (err) {
        showToast(errorText(err));
      }
    },
    [mailbox, compose, showToast]
  );

  const settings = useMailboxSettings({
    isSettingsModalOpen,
    currentFolder: mailbox.currentFolder,
    loadFolder: mailbox.loadFolder,
    showToast,
  });

  const prepareForAccountSwitch = useCallback(async () => {
    if (!compose.composeState.isOpen) return;
    const saved = await compose.flushDraftNow(compose.composeState.data);
    if (saved) {
      compose.closeCompose();
      showToast('Draft saved');
    }
  }, [compose, showToast]);

  // A fresh object here re-ran the accounts effect on every render, which turned
  // an empty account list into an endless GET /api/mail/accounts loop.
  const accountsInitial = useMemo(
    () => ({ activeId, authuser, accounts: initialAccounts, unread: initialUnread ?? {} }),
    [activeId, authuser, initialAccounts, initialUnread]
  );

  const accounts = useAccountsSwitcher({
    showToast,
    currentFolder: mailbox.currentFolder,
    prepareForAccountSwitch,
    resetForAccountSwitch: mailbox.resetForAccountSwitch,
    onSessionChanged,
    onSwitchAccount,
    accountsWebOrigin,
    initial: accountsInitial,
  });

  const applyUnread = accounts.applyUnread;
  useEffect(() => {
    if (initialUnread) applyUnread(initialUnread);
  }, [initialUnread, applyUnread]);

  const blockSender = useCallback(
    async (email: string) => {
      const clean = extractEmailAddress(email);
      if (!clean || userPreferences.blockedSenders.includes(clean)) return;
      const nextList = [...userPreferences.blockedSenders, clean];
      const ok = await updateUserPreferences({ blockedSenders: nextList });
      if (ok) {
        const idsToSpam = mailbox.emails
          .filter((m) => extractEmailAddress(m.senderEmail) === clean && m.folder !== 'spam' && m.folder !== 'trash')
          .map((m) => m.id);
        if (idsToSpam.length > 0) mailbox.moveToSpam(idsToSpam);
        showToast(`Blocked ${clean}`);
      }
    },
    [userPreferences.blockedSenders, updateUserPreferences, mailbox, showToast]
  );

  const unblockSender = useCallback(
    async (email: string) => {
      const clean = extractEmailAddress(email);
      const nextList = userPreferences.blockedSenders.filter((s) => s !== clean);
      const ok = await updateUserPreferences({ blockedSenders: nextList });
      if (ok) showToast(`Unblocked ${clean}`);
    },
    [userPreferences.blockedSenders, updateUserPreferences, showToast]
  );

  const effectiveUnreadInboxCount = useMemo(() => {
    if (mailbox.unreadInboxCount >= 0 && !mailbox.hasMore) return mailbox.unreadInboxCount;
    return accounts.accountUnread[user.username] ?? (mailbox.unreadInboxCount >= 0 ? mailbox.unreadInboxCount : 0);
  }, [mailbox.unreadInboxCount, mailbox.hasMore, accounts.accountUnread, user.username]);

  const syncedAccountUnread = useMemo(() => {
    if (mailbox.unreadInboxCount >= 0 && !mailbox.hasMore) {
      return { ...accounts.accountUnread, [user.username]: mailbox.unreadInboxCount };
    }
    return accounts.accountUnread;
  }, [accounts.accountUnread, mailbox.unreadInboxCount, mailbox.hasMore, user.username]);

  // Debounced server search whenever search text or structured criteria change.
  const runServerSearch = mailbox.runServerSearch;
  useEffect(() => {
    const timer = setTimeout(() => {
      void runServerSearch(searchQuery, searchFilter);
    }, 240);
    return () => clearTimeout(timer);
  }, [searchQuery, searchFilter, runServerSearch]);

  const resetSearch = useCallback(() => {
    setSearchQuery('');
    setSearchFilter(EMPTY_FILTER);
    setIsSearchFilterOpen(false);
  }, []);

  const filteredEmails = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const fromQ = searchFilter.from.toLowerCase().trim();
    const toQ = searchFilter.to.toLowerCase().trim();
    const subjectQ = searchFilter.subject.toLowerCase().trim();
    const f = searchFilter;
    return mailbox.emails.filter((email) => {
      if (q) {
        const hit =
          email.senderName.toLowerCase().includes(q) ||
          email.senderEmail.toLowerCase().includes(q) ||
          email.subject.toLowerCase().includes(q) ||
          email.snippet.toLowerCase().includes(q) ||
          email.toRecipients.some((r) => r.toLowerCase().includes(q)) ||
          email.ccRecipients.some((r) => r.toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (
        fromQ &&
        !email.senderEmail.toLowerCase().includes(fromQ) &&
        !email.senderName.toLowerCase().includes(fromQ)
      ) {
        return false;
      }
      if (
        toQ &&
        !email.toRecipients.some((r) => r.toLowerCase().includes(toQ)) &&
        !email.ccRecipients.some((r) => r.toLowerCase().includes(toQ))
      ) {
        return false;
      }
      if (subjectQ && !email.subject.toLowerCase().includes(subjectQ)) return false;
      if (f.hasAttachment && email.attachments.length === 0) return false;
      if (f.unreadOnly && email.isRead) return false;
      if (f.starredOnly && !email.isStarred) return false;
      return true;
    });
  }, [mailbox.emails, searchQuery, searchFilter]);

  const selectedIndex = useMemo(
    () => (mailbox.selectedEmailId ? filteredEmails.findIndex((e) => e.id === mailbox.selectedEmailId) : -1),
    [filteredEmails, mailbox.selectedEmailId]
  );
  const canStepPrev = selectedIndex > 0;
  const canStepNext = selectedIndex >= 0 && selectedIndex < filteredEmails.length - 1;

  const stepSelectedEmail = useCallback(
    (delta: -1 | 1) => {
      if (filteredEmails.length === 0) return;
      const curIdx = mailbox.selectedEmailId
        ? filteredEmails.findIndex((e) => e.id === mailbox.selectedEmailId)
        : -1;
      const nextIdx = curIdx === -1 ? 0 : Math.min(Math.max(curIdx + delta, 0), filteredEmails.length - 1);
      mailbox.setSelectedEmailId(filteredEmails[nextIdx]?.id ?? null);
    },
    [filteredEmails, mailbox]
  );

  const entitlements = useEntitlements(accountsWebOrigin, authuser, user.username);
  const currentUser: UserProfile = useMemo(
    () => ({
      username: user.username,
      name: user.name,
      email: user.email,
      avatarText: initials(user.name, user.username),
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
      avatarUrl: user.avatarUrl ?? null,
    }),
    [user]
  );

  const value: MailContextType = {
    emails: mailbox.emails,
    filteredEmails,
    isLoadingEmails: mailbox.isLoadingEmails,
    emailsError: mailbox.emailsError,
    hasMore: mailbox.hasMore,
    isRefreshing: mailbox.isRefreshing,
    unreadInboxCount: effectiveUnreadInboxCount,
    loadMore: mailbox.loadMore,
    refreshEmails: mailbox.refreshEmails,
    prefetchEmail: mailbox.prefetchEmail,
    currentFolder: mailbox.currentFolder,
    setCurrentFolder: mailbox.setCurrentFolder,
    searchQuery,
    setSearchQuery,
    searchFilter,
    setSearchFilter,
    resetSearch,
    selectedEmailId: mailbox.selectedEmailId,
    setSelectedEmailId: mailbox.setSelectedEmailId,
    selectedEmail: mailbox.selectedEmail,
    isLoadingSelected: mailbox.isLoadingSelected,
    stepSelectedEmail,
    canStepPrev,
    canStepNext,
    selectedIds: mailbox.selectedIds,
    toggleSelectId: mailbox.toggleSelectId,
    selectAllIds: mailbox.selectAllIds,
    clearSelection: mailbox.clearSelection,
    toggleStar: mailbox.toggleStar,
    markAsRead: mailbox.markAsRead,
    deleteEmails: mailbox.deleteEmails,
    requestDeleteEmails: mailbox.requestDeleteEmails,
    requestEmptyTrash: mailbox.requestEmptyTrash,
    pendingDeleteConfirm: mailbox.pendingDeleteConfirm,
    confirmPendingDelete: mailbox.confirmPendingDelete,
    cancelPendingDelete: mailbox.cancelPendingDelete,
    archiveEmails: mailbox.archiveEmails,
    moveToSpam: mailbox.moveToSpam,
    markNotSpam: mailbox.markNotSpam,
    restoreEmails: mailbox.restoreEmails,
    emptyTrash: mailbox.emptyTrash,
    openDraft,
    sendEmail: compose.sendEmail,
    saveDraft: compose.saveDraft,
    flushDraftNow: compose.flushDraftNow,
    composeState: compose.composeState,
    openCompose: compose.openCompose,
    closeCompose: compose.closeCompose,
    discardCompose: compose.discardCompose,
    minimizeCompose: compose.minimizeCompose,
    maximizeCompose: compose.maximizeCompose,
    setComposeData: compose.setComposeData,
    theme,
    toggleTheme,
    isMobileNavOpen,
    setIsMobileNavOpen,
    isSettingsModalOpen,
    setIsSettingsModalOpen,
    isKeyboardHelpOpen,
    setIsKeyboardHelpOpen,
    isSearchFilterOpen,
    setIsSearchFilterOpen,
    splitView: userPreferences.splitView,
    setSplitView,
    mailboxSettings: settings.mailboxSettings,
    isLoadingSettings: settings.isLoadingSettings,
    settingsError: settings.settingsError,
    refreshSettings: settings.refreshSettings,
    saveRetentionLimit: settings.saveRetentionLimit,
    userPreferences,
    updateUserPreferences,
    blockSender,
    unblockSender,
    currentUser,
    hasPlus: entitlements.hasPlus,
    hasVerifiedBadge: entitlements.hasVerifiedBadge,
    sendRemainingToday,
    dailySendLimit,
    sessionMetaStatus,
    refreshSessionMeta,
    accountUrl,
    authuser,
    accountsWebOrigin,
    accounts: accounts.accounts,
    activeAccountId: accounts.activeAccountId,
    accountUnread: syncedAccountUnread,
    accountsUnsupported: accounts.accountsUnsupported,
    isLoadingAccounts: accounts.isLoadingAccounts,
    switchingAccountId: accounts.switchingAccountId,
    refreshAccounts: accounts.refreshAccounts,
    switchAccount: accounts.switchAccount,
    signOutAccount: accounts.signOutAccount,
    signOutAllAccounts: accounts.signOutAll,
    addAccountUrl: accounts.addAccountUrl,
    toast,
    dismissToast,
    showToast,
  };

  return <MailContext.Provider value={value}>{children}</MailContext.Provider>;
};

export const useMail = (): MailContextType => {
  const context = React.useContext(MailContext);
  if (!context) {
    throw new Error('useMail must be used within a MailProvider');
  }
  return context;
};

export { toComposeData, toEmailMessage };
export type { EmailFolder };
