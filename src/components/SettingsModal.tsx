import React, { useState } from 'react';
import {
  ArrowLeft,
  Sun,
  Moon,
  Keyboard,
  HardDrive,
  Star,
  Trash2,
  Check,
  Search,
  RefreshCw,
  LogOut,
  Columns,
  ShieldCheck,
  Info,
  Cloud,
  ExternalLink,
} from 'lucide-react';
import { useMail } from '../context/MailContext';
import type { RetentionLimit } from '../services/mailApi';
import { groupedRowRadius, ScallopBadge, ScallopWatermark } from './RailBits';

const SHORTCUTS: Array<{ keys: string; label: string; detail: string }> = [
  { keys: 'c', label: 'Compose new mail', detail: 'Open a blank message composer' },
  { keys: '#', label: 'Move to Trash', detail: 'Delete selected conversation (or delete forever in Trash)' },
  { keys: 's', label: 'Star / Unstar', detail: 'Toggle star on the open conversation' },
  { keys: '/', label: 'Focus search', detail: 'Jump directly to the mail search bar' },
  { keys: 'Shift + A', label: 'Switch account', detail: 'Open the Bansify account switcher sheet' },
  { keys: 'Esc', label: 'Close message', detail: 'Return from the open email to the list' },
];

const RETENTION_CHOICES: Array<{
  value: RetentionLimit;
  title: string;
  description: string;
  tileClass: string;
}> = [
  {
    value: 500,
    title: 'Latest 500 emails (Default)',
    description: 'Automatically clears the oldest unstarred emails beyond 500.',
    tileClass: 'bg-card-blue text-on-card-blue',
  },
  {
    value: 1500,
    title: 'Latest 1,500 emails',
    description: 'Keep up to 1,500 recent emails before older ones are cleared.',
    tileClass: 'bg-card-purple text-on-card-purple',
  },
  {
    value: 0,
    title: 'Store All Emails',
    description: 'Keep everything while your mailbox stays under 50 MB (~25,000 emails).',
    tileClass: 'bg-card-mint text-on-card-mint',
  },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const SettingsModal: React.FC = () => {
  const {
    isSettingsModalOpen,
    setIsSettingsModalOpen,
    theme,
    toggleTheme,
    splitView,
    setSplitView,
    currentUser,
    accountUrl,
    sendRemainingToday,
    dailySendLimit,
    mailboxSettings,
    isLoadingSettings,
    settingsError,
    refreshSettings,
    refreshSessionMeta,
    saveRetentionLimit,
    signOutAllAccounts,
  } = useMail();

  const [query, setQuery] = useState('');

  if (!isSettingsModalOpen) return null;

  const used = mailboxSettings?.storageUsedBytes ?? 0;
  const quota = mailboxSettings?.storageQuotaBytes ?? 50 * 1024 * 1024;
  const percent = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  const q = query.trim().toLowerCase();
  const matches = (...terms: string[]) => !q || terms.some((t) => t.toLowerCase().includes(q));

  const showAccount = matches('account', 'sync', 'sign out', currentUser.email, currentUser.name ?? '');
  const showStorage = matches('mailbox', 'storage', 'retention', '500', '1,500', 'store all', 'starred', 'quota');
  const showAppearance = matches('appearance', 'theme', 'dark', 'light', 'layout', 'split', 'reading pane');
  const showShortcuts = matches('keyboard', 'shortcuts', 'keys', 'compose', 'trash', 'star');
  const showAbout = matches('about', 'bansify', 'privacy', 'security', 'version');

  return (
    <div className="relative flex h-full w-full flex-col bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface overflow-hidden select-none">
      <ScallopWatermark className="-top-10 -right-12 w-56 h-56" />

      {/* Expressive Bansify Settings Top Bar */}
      <header className="relative z-10 px-4 sm:px-6 pt-3 pb-2 flex items-center gap-2.5 max-w-3xl w-full mx-auto shrink-0">
        <button
          type="button"
          onClick={() => setIsSettingsModalOpen(false)}
          aria-label="Back to mail"
          title="Back to mail"
          className="relative inline-flex items-center justify-center w-11 h-11 shrink-0 text-light-on-surface dark:text-dark-on-surface hover:opacity-85 transition-opacity cursor-pointer"
        >
          <ScallopBadge className="absolute inset-0 w-full h-full text-light-surface-container-high dark:text-dark-surface-container-high" />
          <ArrowLeft className="relative z-10 w-5 h-5" strokeWidth={2} />
        </button>

        <div className="relative flex-1 min-w-0 h-12 px-5 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex items-center justify-between overflow-hidden">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 className="text-[19px] font-bold tracking-tight text-light-on-surface dark:text-dark-on-surface truncate">
              Settings
            </h2>
            <span className="text-xs font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
              Bansify Mail
            </span>
          </div>
          <ScallopBadge className="w-7 h-7 text-light-outline-variant dark:text-dark-outline-variant opacity-45 shrink-0" />
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="relative inline-flex items-center justify-center w-11 h-11 shrink-0 text-light-on-surface dark:text-dark-on-surface hover:opacity-85 transition-opacity cursor-pointer"
        >
          <ScallopBadge className="absolute inset-0 w-full h-full text-light-surface-container-high dark:text-dark-surface-container-high" />
          {theme === 'dark' ? (
            <Sun className="relative z-10 w-5 h-5 text-card-peach" strokeWidth={2} />
          ) : (
            <Moon className="relative z-10 w-5 h-5 text-light-primary" strokeWidth={2} />
          )}
        </button>
      </header>

      {/* Scrollable Settings Content */}
      <div className="relative z-10 flex-1 overflow-y-auto overscroll-contain no-scrollbar px-4 sm:px-6 pb-12 pt-1">
        <div className="max-w-3xl w-full mx-auto space-y-6">
          {/* Search Settings Bar */}
          <div className="relative flex items-center gap-3 px-3 py-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 overflow-hidden">
            <span className="relative w-8 h-8 flex items-center justify-center shrink-0">
              <ScallopBadge className="absolute inset-0 w-full h-full text-light-surface-container-high dark:text-dark-surface-container-high" />
              <Search className="relative z-10 w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant" />
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings..."
              aria-label="Search settings"
              className="flex-1 min-w-0 bg-transparent text-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none"
            />
            <ScallopBadge className="w-8 h-8 text-light-outline-variant dark:text-dark-outline-variant opacity-35 shrink-0" />
          </div>

          {/* ACCOUNT SECTION */}
          {showAccount && (
            <section className="space-y-2.5">
              <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-light-primary dark:text-dark-primary">
                Account
              </h3>

              <div className="relative overflow-hidden rounded-[24px] bg-light-surface-container dark:bg-dark-surface-container p-4 sm:p-5 space-y-4">
                <ScallopWatermark className="-right-10 -bottom-10 w-44 h-44" />

                <div className="relative z-10 flex items-center gap-3.5">
                  <span className="w-14 h-14 rounded-full overflow-hidden bg-light-primary-container dark:bg-dark-primary-container text-white flex items-center justify-center text-lg font-bold shrink-0 ring-2 ring-light-primary/20 dark:ring-dark-primary/30">
                    {currentUser.avatarUrl ? (
                      <img
                        src={currentUser.avatarUrl}
                        alt=""
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      currentUser.avatarText
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                      {currentUser.name || currentUser.username}
                    </p>
                    <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {currentUser.email}
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-card-mint tabular-nums">
                      <Cloud className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Synced with Bansify Accounts
                        {sendRemainingToday !== null && dailySendLimit !== null
                          ? ` • ${sendRemainingToday}/${dailySendLimit} sends left today`
                          : ''}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="relative z-10 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      refreshSettings();
                      refreshSessionMeta();
                    }}
                    className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSettings ? 'animate-spin' : ''}`} />
                    <span>Sync usage</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void signOutAllAccounts()}
                    className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-xs font-semibold hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                </div>

                <div className="relative z-10 pt-1 text-center">
                  <a
                    href={accountUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline"
                  >
                    <span>Manage your Bansify Account</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </section>
          )}

          {/* MAILBOX STORAGE & EMAIL RETENTION */}
          {showStorage && (
            <section className="space-y-2.5">
              <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-light-primary dark:text-dark-primary">
                Mailbox Storage &amp; Email Retention
              </h3>

              <div className="relative overflow-hidden rounded-[20px] flex flex-col gap-[2px]">
                <ScallopWatermark className="-right-10 top-10 w-48 h-48 z-10" />

                {/* Storage usage card */}
                <div className="relative bg-light-surface-container dark:bg-dark-surface-container p-4 rounded-t-[20px] rounded-b-[4px] space-y-3">
                  {settingsError && (
                    <div className="flex items-start justify-between gap-3 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-card-rose">
                      <span>{settingsError}</span>
                      <button onClick={refreshSettings} className="font-semibold underline shrink-0 cursor-pointer">
                        Retry
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-3.5">
                    <span className="w-10 h-10 rounded-xl bg-card-cyan text-on-card-cyan flex items-center justify-center shrink-0">
                      <HardDrive className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                          Used {formatBytes(used)} of {formatBytes(quota)}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-card-mint text-on-card-mint font-mono text-xs font-semibold tabular-nums">
                          {percent}%
                        </span>
                      </div>
                      <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        {mailboxSettings
                          ? `${mailboxSettings.totalMessages} email${
                              mailboxSettings.totalMessages === 1 ? '' : 's'
                            } · ${mailboxSettings.starredMessages} starred`
                          : isLoadingSettings
                          ? 'Loading your mailbox usage…'
                          : 'Compressed Cloudflare D1 mailbox storage'}
                      </p>
                    </div>
                  </div>

                  <div
                    className="h-2.5 w-full rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percent}
                    aria-label="Mailbox storage used"
                  >
                    <div
                      className="h-full rounded-full bg-light-primary dark:bg-card-mint transition-all duration-300"
                      style={{ width: `${percent}%`, minWidth: used > 0 ? '6px' : '0' }}
                    />
                  </div>
                </div>

                {/* Retention choices (radiogroup) */}
                <div className="flex flex-col gap-[2px]" role="radiogroup" aria-label="Email retention">
                  {RETENTION_CHOICES.map((choice) => {
                    const selected = mailboxSettings?.retentionLimit === choice.value;
                    return (
                      <button
                        key={choice.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={isLoadingSettings}
                        onClick={() => {
                          if (!selected) void saveRetentionLimit(choice.value);
                        }}
                        className={`w-full text-left flex items-center gap-3.5 p-4 rounded-[4px] transition-colors disabled:opacity-60 cursor-pointer ${
                          selected
                            ? 'bg-light-secondary-container dark:bg-dark-secondary-container'
                            : 'bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high'
                        }`}
                      >
                        <span
                          className={`w-10 h-10 rounded-xl ${choice.tileClass} flex items-center justify-center shrink-0 font-mono text-xs font-bold`}
                        >
                          {choice.value === 0 ? 'ALL' : choice.value}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                            {choice.title}
                          </span>
                          <span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant leading-snug">
                            {choice.description}
                          </span>
                        </span>
                        <span
                          className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                            selected
                              ? 'bg-light-primary dark:bg-dark-primary justify-end'
                              : 'bg-light-surface-container-highest dark:bg-dark-surface-container-highest justify-start'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center ${
                              selected
                                ? 'bg-white dark:bg-dark-on-primary text-light-primary dark:text-dark-on-primary'
                                : 'bg-light-outline dark:bg-dark-outline text-transparent'
                            }`}
                          >
                            {selected && <Check className="w-3 h-3" strokeWidth={3} />}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Reassurance card */}
                <div className="bg-light-surface-container dark:bg-dark-surface-container p-4 rounded-t-[4px] rounded-b-[20px] flex items-center gap-3.5">
                  <span className="w-10 h-10 rounded-xl bg-card-peach text-on-card-peach flex items-center justify-center shrink-0">
                    <Star className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <p className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Starred emails &amp; Drafts are never auto-deleted.
                    </p>
                    <p className="inline-flex items-center gap-1 mt-0.5">
                      <Trash2 className="w-3 h-3 shrink-0" />
                      <span>Trash empties automatically after 30 days.</span>
                    </p>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* APPEARANCE & READING PANE */}
          {showAppearance && (
            <section className="space-y-2.5">
              <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-light-primary dark:text-dark-primary">
                Appearance &amp; Display
              </h3>

              <div className="rounded-[20px] overflow-hidden flex flex-col gap-[2px]">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="w-full text-left flex items-center gap-3.5 p-4 rounded-t-[20px] rounded-b-[4px] bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-xl bg-card-rose text-on-card-rose flex items-center justify-center shrink-0">
                    {theme === 'dark' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Dark theme
                    </span>
                    <span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {theme === 'dark'
                        ? 'Expressive obsidian surface (#121118) active'
                        : 'Expressive lavender-white surface (#F7F5FA) active'}
                    </span>
                  </span>
                  <span
                    className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                      theme === 'dark'
                        ? 'bg-light-primary dark:bg-dark-primary justify-end'
                        : 'bg-light-surface-container-highest dark:bg-dark-surface-container-highest justify-start'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full ${
                        theme === 'dark' ? 'bg-white dark:bg-dark-on-primary' : 'bg-light-outline dark:bg-dark-outline'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSplitView(splitView === 'vertical' ? 'none' : 'vertical')}
                  className="w-full text-left flex items-center gap-3.5 p-4 rounded-t-[4px] rounded-b-[20px] bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-xl bg-card-blue text-on-card-blue flex items-center justify-center shrink-0">
                    <Columns className="w-5 h-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Split reading pane (Desktop)
                    </span>
                    <span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {splitView === 'vertical'
                        ? 'Reading pane stays open on the right'
                        : 'Full-width message list'}
                    </span>
                  </span>
                  <span
                    className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                      splitView === 'vertical'
                        ? 'bg-light-primary dark:bg-dark-primary justify-end'
                        : 'bg-light-surface-container-highest dark:bg-dark-surface-container-highest justify-start'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full ${
                        splitView === 'vertical'
                          ? 'bg-white dark:bg-dark-on-primary'
                          : 'bg-light-outline dark:bg-dark-outline'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </section>
          )}

          {/* KEYBOARD SHORTCUTS */}
          {showShortcuts && (
            <section className="space-y-2.5">
              <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-light-primary dark:text-dark-primary">
                Keyboard Shortcuts
              </h3>

              <div className="rounded-[20px] overflow-hidden flex flex-col gap-[2px]">
                {SHORTCUTS.map((s, idx) => (
                  <div
                    key={s.keys}
                    className={`flex items-center justify-between gap-3.5 p-3.5 bg-light-surface-container dark:bg-dark-surface-container ${groupedRowRadius(
                      idx,
                      SHORTCUTS.length
                    )}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl bg-card-purple text-on-card-purple flex items-center justify-center shrink-0">
                        <Keyboard className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                          {s.label}
                        </p>
                        <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                          {s.detail}
                        </p>
                      </div>
                    </div>
                    <kbd className="px-2.5 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high font-mono text-xs font-bold text-light-primary dark:text-card-mint shrink-0">
                      {s.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* PRIVACY & ABOUT BANSIFY */}
          {showAbout && (
            <section className="space-y-2.5">
              <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-light-primary dark:text-dark-primary">
                Privacy &amp; About
              </h3>

              <div className="rounded-[20px] overflow-hidden flex flex-col gap-[2px]">
                <div className="flex items-center gap-3.5 p-4 rounded-t-[20px] rounded-b-[4px] bg-light-surface-container dark:bg-dark-surface-container">
                  <span className="w-10 h-10 rounded-xl bg-card-mint text-on-card-mint flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Sandboxed message reader
                    </p>
                    <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      HTML emails open in an isolated CSP frame with scripts disabled and no service-worker caching.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3.5 p-4 rounded-t-[4px] rounded-b-[20px] bg-light-surface-container dark:bg-dark-surface-container">
                  <span className="w-10 h-10 rounded-xl bg-card-peach text-on-card-peach flex items-center justify-center shrink-0">
                    <Info className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                      About Bansify Mail
                    </p>
                    <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Fast webmail for your @bansify.com address • Powered by Cloudflare Workers &amp; D1
                    </p>
                  </div>
                </div>
              </div>
            </section>
          )}

          <p className="pt-2 text-center text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Made in India ❤️ Made for India
          </p>
        </div>
      </div>
    </div>
  );
};
