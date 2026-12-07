import React, { useEffect, useState } from 'react';
import { ChevronRight, Menu, Search, X } from 'lucide-react';
import { useMail } from '../context/MailContext';
import { AccountSheet } from './AccountSheet';
import { AccountAvatarButton } from './AccountAvatarButton';
import { DockTile, ScallopBadge, ScallopWatermark, type RailItem } from './RailBits';
import { NavPanel } from './NavPanel';
import { APP_DOCK } from '../data/dock';

/**
 * Expressive Bansify Mail workspace shell: left navigation rail / mobile drawer,
 * expressive search header, main mail canvas, optional side panes, and right app dock.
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
    selectedEmailId,
    sendRemainingToday,
    dailySendLimit,
    sessionMetaStatus,
    refreshSessionMeta,
  } = useMail();

  const [open, setOpen] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);
  // The shared Accounts sheet. The widget needs the exact avatar that was
  // tapped, because it draws its card under that element.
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
        // No pointer anchor from a keyboard: fall back to the first avatar so
        // the card still opens under a real button.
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

  const [panes, setPanes] = useState<RailItem[]>([]);
  const [paneCollapsed, setPaneCollapsed] = useState<Record<string, boolean>>({});

  const openPane = (item: RailItem) =>
    setPanes((list) => (list.some((p) => p.id === item.id) ? list : [...list, item].slice(-2)));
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
        <div className="hidden md:block shrink-0" data-browser-chrome>
          {panel('desktop')}
        </div>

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
          <ScallopWatermark className="-top-8 -right-10 w-52 h-52 z-0" />

          {/* Phones: menu on the left, search pill in the middle, profile avatar
              on the right. Hidden when reading a mail or viewing Settings so
              their contextual top bars sit cleanly at the top of the screen. */}
          {!selectedEmailId && !isSettingsModalOpen && (
            <div
              data-browser-chrome
              className="relative z-10 flex md:hidden items-center gap-2 px-4 pt-3 pb-1.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => setMobileNav(true)}
                aria-label="Open navigation"
                className="relative inline-flex items-center justify-center w-10 h-10 shrink-0 text-light-on-surface dark:text-dark-on-surface hover:opacity-85 transition-opacity cursor-pointer"
              >
                <ScallopBadge className="absolute inset-0 w-full h-full text-light-surface-container-high dark:text-dark-surface-container-high" />
                <Menu className="relative z-10 w-5 h-5" strokeWidth={1.9} />
              </button>

              <div className="flex-1 min-w-0 flex items-center gap-2.5 h-11 px-4 rounded-full bg-light-surface-container dark:bg-dark-surface-container focus-within:ring-2 focus-within:ring-light-primary dark:focus-within:ring-dark-primary transition-shadow">
                <Search className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0" strokeWidth={1.9} />
                <input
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
                  className="flex-1 min-w-0 bg-transparent outline-none text-[14px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={resetSearch}
                    aria-label="Clear search"
                    className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <AccountAvatarButton variant="desktop" compact onOpen={openAccountSheet} />
            </div>
          )}

          {/* Tablets and up: expressive header bar with pill search. */}
          {!isSettingsModalOpen && (
            <div
              data-browser-chrome
              className="relative z-10 hidden md:flex items-center gap-3 px-5 pt-3 pb-2 shrink-0"
            >
              <div className="flex-1 min-w-0 max-w-2xl flex items-center gap-2.5 h-11 px-4 rounded-full bg-light-surface-container dark:bg-dark-surface-container focus-within:ring-2 focus-within:ring-light-primary dark:focus-within:ring-dark-primary transition-shadow">
                <Search className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0" strokeWidth={1.9} />
                <input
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
                  className="flex-1 min-w-0 bg-transparent outline-none text-[14px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={resetSearch}
                    aria-label="Clear search"
                    className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          <main className="relative z-10 flex flex-1 min-h-0 flex-col overflow-hidden">
            {children}
          </main>
        </div>

        {panes.map((item) => {
          const isCollapsed = !!paneCollapsed[item.id];
          return (
            <section
              key={item.id}
              className={`hidden lg:flex shrink-0 flex-col overflow-hidden border-l border-light-outline-variant/60 dark:border-dark-outline-variant/40 bg-light-surface-container-low dark:bg-dark-surface-container-low ${
                isCollapsed ? 'w-14' : 'w-[38%] max-w-[560px]'
              }`}
              aria-label={item.label}
            >
              <div
                className={`flex items-center gap-2 h-14 px-3 shrink-0 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/40 ${
                  isCollapsed ? 'justify-center px-0' : ''
                }`}
              >
                {isCollapsed ? (
                  <button
                    type="button"
                    onClick={() => setPaneCollapsed((m) => ({ ...m, [item.id]: false }))}
                    title={item.label}
                    aria-label={`Expand ${item.label}`}
                    className="group w-10 h-10 rounded-xl flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
                  >
                    <DockTile item={item} />
                  </button>
                ) : (
                  <>
                    <DockTile item={item} />
                    <span className="text-[13px] font-semibold truncate">{item.label}</span>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-auto inline-flex items-center gap-1 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary"
                      >
                        Open in tab
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setPaneCollapsed((m) => ({ ...m, [item.id]: true }))}
                      title="Collapse"
                      aria-label="Collapse"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPanes((list) => list.filter((p) => p.id !== item.id))}
                      title="Close"
                      aria-label="Close"
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
                    >
                      <X className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </>
                )}
              </div>
              {!isCollapsed && item.url && (
                <iframe src={item.url} title={item.label} className="flex-1 w-full border-0 bg-white" loading="lazy" />
              )}
            </section>
          );
        })}

        <aside
          className="hidden lg:flex w-16 shrink-0 flex-col items-center border-l border-light-outline-variant/60 dark:border-dark-outline-variant/40 bg-light-surface-container-low dark:bg-dark-surface-container-low"
          aria-label="Bansify apps"
        >
          <div className="flex h-14 w-full shrink-0 items-center justify-center border-b border-light-outline-variant/60 dark:border-dark-outline-variant/40">
            <AccountAvatarButton variant="desktop" compact onOpen={openAccountSheet} />
          </div>

          <div className="flex flex-1 flex-col items-center gap-2 py-3">
            {APP_DOCK.map((item) => (
              <React.Fragment key={item.id}>
                <button
                  type="button"
                  onClick={() => openPane(item)}
                  title={item.label}
                  aria-label={`Open ${item.label}`}
                  className="group cursor-pointer rounded-[12px]"
                >
                  <DockTile item={item} active={panes.some((p) => p.id === item.id)} />
                </button>
                <div className="w-5 h-px bg-light-outline-variant/60 dark:bg-dark-outline-variant/40" />
              </React.Fragment>
            ))}
          </div>
        </aside>
      </div>

      {/* The shared Accounts sheet (Mail's fallback if it cannot load). */}
      <AccountSheet
        isOpen={accountSheetOpen}
        anchorEl={accountAnchor}
        onClose={() => setAccountSheetOpen(false)}
      />
    </div>
  );
};
