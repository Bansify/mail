import React, { useState, useEffect, lazy, Suspense } from 'react';
import { MailProvider, useMail } from './context/MailContext';
import { MailShell } from './components/MailShell';
import { EmailList } from './components/EmailList';
import { EmailDetail } from './components/EmailDetail';
import { Toast } from './components/Toast';
import { OfflineIndicator } from './components/OfflineIndicator';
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
    splitView,
    openCompose,
    deleteEmails,
    toggleStar,
    selectedIds,
    composeState,
    unreadInboxCount,
    isSettingsModalOpen,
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

  // Keyboard shortcuts: 'c' compose, '#' move to Trash (or delete forever in Trash),
  // 's' star, Esc close, '/' focus search.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger while the user is typing or a dialog is open.
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable ||
        composeState.isOpen ||
        isSettingsModalOpen
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        openCompose();
      } else if (e.key === '#') {
        if (selectedEmailId) {
          e.preventDefault();
          deleteEmails([selectedEmailId]);
        } else if (selectedIds.length > 0) {
          e.preventDefault();
          deleteEmails(selectedIds);
        }
      } else if (e.key === 's' || e.key === 'S') {
        if (selectedEmailId) {
          e.preventDefault();
          toggleStar(selectedEmailId);
        }
      } else if (e.key === 'Escape') {
        if (selectedEmailId) setSelectedEmailId(null);
      } else if (e.key === '/') {
        const search = document.querySelector<HTMLInputElement>('input[type="search"], input[placeholder*="Search"]');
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
    openCompose,
    deleteEmails,
    toggleStar,
    setSelectedEmailId,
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
        ) : (
          <div className="h-full min-w-0 flex-1 overflow-hidden">
            {selectedEmailId ? <EmailDetail /> : <EmailList />}
          </div>
        )}
      </MailShell>

      <Suspense fallback={null}>{composeState.isOpen && <ComposeModal />}</Suspense>

      <Toast />
      <OfflineIndicator />
    </>
  );
};

/** Full-screen message used while we check the session or when it fails. */
const Screen: React.FC<{ title: string; detail?: string; onRetry?: () => void }> = ({ title, detail, onRetry }) => (
  <div className="flex h-[100dvh] w-full flex-col items-center justify-center gap-3 bg-light-surface p-6 text-center text-light-on-surface dark:bg-dark-surface dark:text-dark-on-surface">
    <span className="w-20 h-20 rounded-[24px] bg-card-mint overflow-hidden flex items-center justify-center shadow-lg">
      <img src="/icon-192.png" alt="Bansify Mail" className="w-full h-full object-cover" />
    </span>
    <p className="text-[20px] font-bold tracking-tight">
      <span className="text-light-on-surface dark:text-dark-on-surface">Bansify</span>{' '}
      <span className="text-light-primary dark:text-card-mint">Mail</span>
    </p>
    <p className="text-base font-semibold -mt-1">{title}</p>
    {/* Gmail-style indeterminate line while the account is checked */}
    {!onRetry && (
      <div className="mt-1 h-[3px] w-40 overflow-hidden rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest">
        <div className="h-full w-1/3 animate-[loading_1.2s_ease-in-out_infinite] rounded-full bg-light-primary dark:bg-card-mint" />
      </div>
    )}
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
  // Identity gate ONLY: nothing private renders until the Worker confirms the
  // Accounts session, and that is the only thing the shell waits for.
  const { state, retry, refresh, applyAccount, epoch } = useSession();

  // Unread badges and the send quota are decoration, so they load separately and
  // after the shell. If they never arrive, the app still works: unknown stays
  // null, the quota label hides and the sidebar offers a retry.
  const authuser = state.status === 'ready' ? state.info.authuser : 0;
  const meta = useSessionMeta(state.status === 'ready', authuser, epoch);

  // Warm the shared account widget while the inbox paints, so the first avatar
  // tap opens the sheet with no network wait. Quietly ignored if it fails: the
  // sheet falls back to the in-app menu.
  const accountsWebOrigin = state.status === 'ready' ? state.info.accountsWebOrigin ?? '' : '';
  useEffect(() => {
    if (accountsWebOrigin) preloadAccountWidget(accountsWebOrigin);
  }, [accountsWebOrigin]);

  if (state.status === 'loading') return <Screen title="Checking your Bansify account…" />;
  if (state.status === 'redirecting') return <Screen title="Redirecting you to sign in…" />;
  if (state.status === 'error') {
    return <Screen title="Can't open Bansify Mail" detail={state.message} onRetry={() => void retry()} />;
  }

  const { info } = state;
  // A meta answer is only usable for the account this tab shows right now.
  const metaForThisAccount = meta.state.status === 'ready' && meta.state.authuser === info.authuser ? meta.state : null;
  const limits = metaForThisAccount?.limits ?? UNKNOWN_LIMITS;
  // "ready" is only honest when the numbers belong to the account on screen.
  const metaStatus: 'loading' | 'ready' | 'error' = metaForThisAccount
    ? 'ready'
    : meta.state.status === 'error'
      ? 'error'
      : 'loading';
  return (
    <MailProvider
      // Keyed by account slot: switching remounts the provider, so no cached
      // list, detail body or draft can leak across accounts. The mailbox cache
      // itself is per slot (services/mailboxCache.ts), so the remount still
      // paints that account's last inbox instantly.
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
