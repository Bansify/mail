import React, { useEffect } from 'react';
import { lazy, Suspense } from 'react';
import { MailProvider, useMail } from './context/MailContext';
import { MailShell } from './components/MailShell';
import { EmailList } from './components/EmailList';
import { EmailDetail } from './components/EmailDetail';
import { Toast } from './components/Toast';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { KeyboardHelpModal } from './components/KeyboardHelpModal';
import { useSession } from './hooks/useSession';
import { useSessionMeta } from './hooks/useSessionMeta';
import { UNKNOWN_LIMITS } from './services/mailApi';
import { folderFromHash, hashForFolder } from './services/authuser';
import { preloadAccountWidget } from './services/accountWidget';

// Compose and Settings are only needed after a tap. Loading them on demand keeps
// the first paint (inbox) small.
const ComposeModal = lazy(() =>
  import('./components/ComposeModal').then((m) => ({ default: m.ComposeModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);

const MainLayout: React.FC = () => {
  const {
    selectedEmailId,
    setSelectedEmailId,
    stepSelectedEmail,
    splitView,
    openCompose,
    requestDeleteEmails,
    archiveEmails,
    markAsRead,
    toggleStar,
    selectedIds,
    clearSelection,
    composeState,
    unreadInboxCount,
    isSettingsModalOpen,
    setIsSettingsModalOpen,
    isSearchFilterOpen,
    setIsSearchFilterOpen,
    isKeyboardHelpOpen,
    setIsKeyboardHelpOpen,
    refreshEmails,
    currentFolder,
    setCurrentFolder,
  } = useMail();

  // The folder lives in the URL hash (`/u/1/#sent`), so a refresh, a shared link
  // and Back/Forward all land on the same folder of the same account.
  useEffect(() => {
    const fromHash = folderFromHash();
    if (fromHash !== 'inbox') setCurrentFolder(fromHash);
    const params = new URLSearchParams(window.location.search);
    if (params.get('compose') === '1') {
      openCompose();
      params.delete('compose');
      const qs = params.toString();
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`
      );
    }
    // Intentionally once, on mount: the URL is the input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the hash in step with the folder the user is looking at.
  useEffect(() => {
    const next = hashForFolder(currentFolder);
    if (window.location.hash !== next) {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}${next}`
      );
    }
  }, [currentFolder]);

  // Unread count in the tab title, like every mail app. Only the inbox counts.
  useEffect(() => {
    document.title = unreadInboxCount > 0 ? `(${unreadInboxCount}) Bansify Mail` : 'Bansify Mail';
  }, [unreadInboxCount]);

  // Keyboard shortcuts: 'c' compose, 'j'/'k' next/prev, 'e' archive, '#' trash,
  // 's' star, 'u' unread, '?' help, Esc close, '/' focus visible search.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return;
      }
      if (e.key === 'Escape') {
        if (isKeyboardHelpOpen) {
          setIsKeyboardHelpOpen(false);
          return;
        }
        if (isSearchFilterOpen) {
          setIsSearchFilterOpen(false);
          return;
        }
        if (isSettingsModalOpen) {
          setIsSettingsModalOpen(false);
          return;
        }
        if (selectedIds.length > 0) {
          clearSelection();
          return;
        }
        if (selectedEmailId && !composeState.isOpen) setSelectedEmailId(null);
        return;
      }
      if (composeState.isOpen || isSettingsModalOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?') {
        e.preventDefault();
        setIsKeyboardHelpOpen(!isKeyboardHelpOpen);
      } else if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        stepSelectedEmail(1);
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        stepSelectedEmail(-1);
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        openCompose();
      } else if (e.key === 'e' || e.key === 'E') {
        if (currentFolder !== 'archive' && currentFolder !== 'trash') {
          if (selectedEmailId) {
            e.preventDefault();
            archiveEmails([selectedEmailId]);
          } else if (selectedIds.length > 0) {
            e.preventDefault();
            archiveEmails(selectedIds);
          }
        }
      } else if (e.key === '#') {
        if (selectedEmailId) {
          e.preventDefault();
          requestDeleteEmails([selectedEmailId]);
        } else if (selectedIds.length > 0) {
          e.preventDefault();
          requestDeleteEmails(selectedIds);
        }
      } else if (e.key === 's' || e.key === 'S') {
        if (selectedEmailId) {
          e.preventDefault();
          toggleStar(selectedEmailId);
        } else if (selectedIds.length > 0) {
          e.preventDefault();
          for (const id of selectedIds) toggleStar(id);
        }
      } else if (e.key === 'u' || e.key === 'U') {
        if (selectedEmailId) {
          e.preventDefault();
          markAsRead([selectedEmailId], false);
          setSelectedEmailId(null);
        } else if (selectedIds.length > 0) {
          e.preventDefault();
          markAsRead(selectedIds, false);
        }
      } else if (e.key === '/') {
        const candidates = Array.from(
          document.querySelectorAll<HTMLInputElement>('input[type="search"], input[placeholder*="Search"]')
        );
        const search =
          candidates.find((el) => el.offsetParent !== null) ??
          document.querySelector<HTMLInputElement>('#desktop-mail-search') ??
          candidates[0];
        if (search) {
          e.preventDefault();
          search.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedEmailId,
    selectedIds,
    composeState.isOpen,
    isSettingsModalOpen,
    isSearchFilterOpen,
    isKeyboardHelpOpen,
    currentFolder,
    openCompose,
    requestDeleteEmails,
    archiveEmails,
    markAsRead,
    toggleStar,
    stepSelectedEmail,
    clearSelection,
    setSelectedEmailId,
    setIsSettingsModalOpen,
    setIsSearchFilterOpen,
    setIsKeyboardHelpOpen,
  ]);

  return (
    <>
      <MailShell>
        {isSettingsModalOpen ? (
          <div className="h-full w-full min-h-0">
            <SettingsModal />
          </div>
        ) : splitView === 'vertical' ? (
          <div className="flex h-full w-full min-w-0 flex-1 overflow-hidden">
            <div className="h-full w-1/2 min-w-0 overflow-hidden border-r border-light-outline-variant/50 dark:border-dark-outline-variant/40">
              <EmailList />
            </div>
            <div className="h-full w-1/2 min-w-0 overflow-hidden">
              {selectedEmailId ? (
                <EmailDetail />
              ) : (
                <div className="flex h-full select-none flex-col items-center justify-center gap-2 p-6 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Select an email to read
                  </p>
                  <p className="text-xs">The reading pane stays on the right.</p>
                </div>
              )}
            </div>
          </div>
        ) : splitView === 'horizontal' ? (
          <div className="flex h-full w-full min-h-0 flex-col flex-1 overflow-hidden">
            <div className="h-[44%] w-full min-h-0 overflow-hidden border-b border-light-outline-variant/50 dark:border-dark-outline-variant/40">
              <EmailList />
            </div>
            <div className="flex-1 w-full min-h-0 overflow-hidden">
              {selectedEmailId ? (
                <EmailDetail />
              ) : (
                <div className="flex h-full select-none flex-col items-center justify-center gap-2 p-6 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Select an email to read
                  </p>
                  <p className="text-xs">The reading pane stays open below.</p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="h-full min-w-0 flex-1 overflow-hidden">
            {selectedEmailId ? <EmailDetail /> : <EmailList />}
          </div>
        )}
      </MailShell>

      <Suspense fallback={null}>{composeState.isOpen && <ComposeModal />}</Suspense>

      <ConfirmDeleteModal />
      <KeyboardHelpModal />
      <Toast />
      <OfflineIndicator onReconnect={refreshEmails} />
    </>
  );
};

/** Minimal status screen used only when redirecting to sign-in or when session check fails. */
const Screen: React.FC<{ title: string; detail?: string; onRetry?: () => void }> = ({ title, detail, onRetry }) => (
  <div className="flex h-[100dvh] w-full flex-col items-center justify-center gap-3 bg-light-surface p-6 text-center text-light-on-surface dark:bg-dark-surface dark:text-dark-on-surface">
    <p className="text-base font-semibold">{title}</p>
    {detail && <p className="max-w-md text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{detail}</p>}
    {onRetry && (
      <button
        onClick={onRetry}
        className="mt-2 rounded-full bg-card-mint px-5 py-2.5 text-sm font-semibold text-on-card-mint transition-opacity hover:opacity-95 cursor-pointer"
      >
        Try again
      </button>
    )}
  </div>
);

export default function App() {
  const { state, retry, refresh, applyAccount, epoch } = useSession();

  const authuser = state.status === 'ready' ? state.info.authuser : 0;
  const meta = useSessionMeta(state.status === 'ready', authuser, epoch);

  const accountsWebOrigin = state.status === 'ready' ? state.info.accountsWebOrigin ?? '' : '';
  useEffect(() => {
    if (accountsWebOrigin) preloadAccountWidget(accountsWebOrigin);
  }, [accountsWebOrigin]);

  if (state.status === 'loading') {
    return (
      <div className="h-[100dvh] w-full bg-light-surface dark:bg-dark-surface">
        <span className="sr-only">Checking your Bansify account…</span>
      </div>
    );
  }
  if (state.status === 'redirecting') return <Screen title="Redirecting you to sign in…" />;
  if (state.status === 'error') {
    return <Screen title="Can't open Bansify Mail" detail={state.message} onRetry={() => void retry()} />;
  }

  const { info } = state;
  const metaForThisAccount = meta.state.status === 'ready' && meta.state.authuser === info.authuser ? meta.state : null;
  const limits = metaForThisAccount?.limits ?? UNKNOWN_LIMITS;
  const metaStatus: 'loading' | 'ready' | 'error' = metaForThisAccount
    ? 'ready'
    : meta.state.status === 'error'
      ? 'error'
      : 'loading';
  return (
    <MailProvider
      key={info.activeId ?? `u${info.authuser}`}
      user={info.user}
      sendRemainingToday={limits.sendRemainingToday}
      dailySendLimit={limits.dailySendLimit}
      sessionMetaStatus={metaStatus}
      refreshSessionMeta={meta.retry}
      accountUrl={info.accountUrl}
      accountsWebOrigin={info.accountsWebOrigin ?? ''}
      authuser={info.authuser}
      activeId={info.activeId}
      accounts={info.accounts}
      unread={metaForThisAccount?.unread ?? null}
      onSessionChanged={refresh}
      onSwitchAccount={applyAccount}
    >
      <MainLayout />
    </MailProvider>
  );
}
