import React, { useEffect, useState } from 'react';
import { Menu, Moon, Search, SlidersHorizontal, Sun, X } from 'lucide-react';
import { useMail } from '../context/MailContext';
import { AccountSheet } from './AccountSheet';
import { AccountAvatarButton } from './AccountAvatarButton';
import { ScallopBadge, StarburstEmblem } from './RailBits';
import { NavPanel } from './NavPanel';
import { SearchFilterPopover } from './SearchFilterPopover';

/**
 * Clean Bansify Mail workspace shell: left navigation rail / 60% straight-edge
 * mobile drawer, search header, and main mail canvas (with no app dock or embedded iframes).
 */
export const MailShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    searchQuery,
    setSearchQuery,
    resetSearch,
    theme,
    toggleTheme,
    isSettingsModalOpen,
    setIsSettingsModalOpen,
    isSearchFilterOpen,
    setIsSearchFilterOpen,
    selectedEmailId,
    splitView,
    sendRemainingToday,
    dailySendLimit,
    sessionMetaStatus,
    refreshSessionMeta,
  } = useMail();

  const [open, setOpen] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [accountAnchor, setAccountAnchor] = useState<HTMLElement | null>(null);

  const openAccountSheet = (anchor: HTMLElement) => {
    setAccountAnchor(anchor);
    setAccountSheetOpen(true);
  };

  // Shift+A opens the switcher (same shortcut the header used to own).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (event.shiftKey && (event.key === 'A' || event.key === 'a')) {
        event.preventDefault();
        const anchor =
          (document.querySelector('button[aria-label^="Accounts ("]') as HTMLElement | null) ??
          (document.querySelector('button[aria-label="User profile"]') as HTMLElement | null) ??
          (document.querySelector('button[aria-label="Account details"]') as HTMLElement | null);
        setAccountAnchor(anchor);
        setAccountSheetOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const isDark = theme === 'dark';

  const panel = (variant: 'desktop' | 'drawer') => (
    <NavPanel
      variant={variant}
      open={open}
      onToggleRail={() => setOpen((v) => !v)}
      onCloseDrawer={() => setMobileNav(false)}
      onOpenAccountSheet={openAccountSheet}
      isDark={isDark}
      onToggleTheme={toggleTheme}
      onOpenSettings={() => setIsSettingsModalOpen(true)}
      sessionMetaStatus={sessionMetaStatus}
      onRetryQuota={refreshSessionMeta}
      sendRemainingToday={sendRemainingToday}
      dailySendLimit={dailySendLimit}
    />
  );

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface">
      <div className="flex flex-1 min-h-0">
        <aside className="hidden md:block shrink-0">
          {panel('desktop')}
        </aside>

        {mobileNav && (
          <div className="fixed inset-0 z-50 md:hidden">
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileNav(false)}
              className="absolute inset-0 bg-black/55 backdrop-blur-[1px] cursor-default"
            />
            <div className="absolute left-0 top-0 bottom-0">{panel('drawer')}</div>
          </div>
        )}

        <div className="relative flex flex-1 min-w-0 flex-col bg-light-surface dark:bg-dark-surface overflow-hidden">
          {/* Phones: 12-scallop 3-line menu on the left, bordered search pill with
              starburst in the middle, clean circular profile avatar on the right. */}
          {(!selectedEmailId || splitView !== 'none') && !isSettingsModalOpen && (
            <div className="relative z-10 flex md:hidden items-center gap-2.5 px-3.5 pt-3 pb-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileNav(true)}
                aria-label="Open navigation"
                className="relative inline-flex items-center justify-center w-12 h-12 shrink-0 text-light-on-surface dark:text-dark-on-surface hover:opacity-90 active:scale-95 transition-all cursor-pointer"
              >
                <ScallopBadge className="absolute inset-0 w-full h-full text-light-surface-container dark:text-dark-surface-container" />
                <Menu className="relative z-10 w-5 h-5" strokeWidth={2.1} />
              </button>

              <div className="relative flex-1 min-w-0 flex items-center gap-2 h-12 pl-3 pr-2.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden focus-within:ring-2 focus-within:ring-light-primary dark:focus-within:ring-dark-primary transition-shadow">
                <span className="relative w-8 h-8 flex items-center justify-center shrink-0">
                  <ScallopBadge
                    bordered={false}
                    className="absolute inset-0 w-full h-full text-light-surface-container-high dark:text-dark-surface-container-high"
                  />
                  <Search
                    className="relative z-10 w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    strokeWidth={2}
                  />
                </span>
                <input
                  id="mobile-mail-search"
                  type="search"
                  aria-label="Search mail"
                  value={searchQuery}
                  onChange={(e) => {
                    setIsSettingsModalOpen(false);
                    setSearchQuery(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') resetSearch();
                  }}
                  placeholder="Search mail"
                  className="relative z-10 flex-1 min-w-0 bg-transparent outline-none text-[15px] font-medium text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={resetSearch}
                    aria-label="Clear search"
                    className="relative z-10 p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsSearchFilterOpen(!isSearchFilterOpen)}
                  aria-label="Search options"
                  aria-expanded={isSearchFilterOpen}
                  className={`relative z-10 p-1.5 rounded-full transition-colors cursor-pointer ${
                    isSearchFilterOpen
                      ? 'bg-light-primary/15 text-light-primary dark:text-dark-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-black/10 dark:hover:bg-white/10'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              </div>

              <AccountAvatarButton variant="desktop" compact onOpen={openAccountSheet} />
            </div>
          )}

          {/* Tablets and up: clean header bar with bordered pill search, theme toggle, and profile avatar. */}
          {!isSettingsModalOpen && (!selectedEmailId || splitView !== 'none') && (
            <div className="relative z-10 hidden md:flex items-center justify-between gap-3 px-5 pt-3 pb-2 shrink-0">
              <div className="relative flex-1 min-w-0 max-w-2xl flex items-center gap-2.5 h-12 pl-3 pr-3 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden focus-within:ring-2 focus-within:ring-light-primary dark:focus-within:ring-dark-primary transition-shadow">
                <span className="relative w-8 h-8 flex items-center justify-center shrink-0">
                  <ScallopBadge
                    bordered={false}
                    className="absolute inset-0 w-full h-full text-light-surface-container-high dark:text-dark-surface-container-high"
                  />
                  <Search
                    className="relative z-10 w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    strokeWidth={2}
                  />
                </span>
                <input
                  id="desktop-mail-search"
                  type="search"
                  aria-label="Search mail"
                  value={searchQuery}
                  onChange={(e) => {
                    setIsSettingsModalOpen(false);
                    setSearchQuery(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') resetSearch();
                  }}
                  placeholder="Search mail"
                  className="relative z-10 flex-1 min-w-0 bg-transparent outline-none text-[14px] font-medium text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={resetSearch}
                    aria-label="Clear search"
                    className="relative z-10 p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <StarburstEmblem className="relative z-10 w-8 h-8 text-light-surface-container-high dark:text-dark-surface-container-high shrink-0 opacity-85 pointer-events-none" />
                )}
                <button
                  type="button"
                  onClick={() => setIsSearchFilterOpen(!isSearchFilterOpen)}
                  title="Search filters"
                  aria-label="Search filters"
                  aria-expanded={isSearchFilterOpen}
                  className={`relative z-10 p-1.5 rounded-full transition-colors cursor-pointer ${
                    isSearchFilterOpen
                      ? 'bg-light-primary/15 text-light-primary dark:text-dark-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-black/10 dark:hover:bg-white/10'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleTheme}
                  title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                  aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors cursor-pointer"
                >
                  {isDark ? (
                    <Sun className="w-4 h-4 text-card-peach" strokeWidth={2} />
                  ) : (
                    <Moon className="w-4 h-4 text-light-primary" strokeWidth={2} />
                  )}
                </button>
                <AccountAvatarButton variant="desktop" compact onOpen={openAccountSheet} />
              </div>
            </div>
          )}

          {!isSettingsModalOpen && <SearchFilterPopover />}

          <main className="relative z-10 flex flex-1 min-h-0 flex-col overflow-hidden">
            {children}
          </main>
        </div>
      </div>

      <AccountSheet
        isOpen={accountSheetOpen}
        anchorEl={accountAnchor}
        onClose={() => setAccountSheetOpen(false)}
      />
    </div>
  );
};
