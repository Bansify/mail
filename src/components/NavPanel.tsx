// =============================================================================
// The left navigation panel (desktop rail and the phone drawer share it).
//
// Split out of `MailShell` so each file stays inside the 500-line budget. It owns
// only its own presentation: folders, Compose, Settings, the send-quota strip and
// the account row. The account itself comes from `useMail`, so this file can
// never fork switching, drafts or caches.
// =============================================================================

import React from 'react';
import {
  Archive,
  AtSign,
  ChevronLeft,
  ChevronRight,
  FileText,
  Inbox,
  Moon,
  PenTool,
  Send,
  Settings,
  ShieldAlert,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useMail } from '../context/MailContext';
import type { EmailFolder } from '../types/email';
import { RailItem, ScallopBadge } from './RailBits';
import { PlusAvatarFrame, VerifiedTick } from './PlusBadge';

export const FOLDERS: Array<{
  id: EmailFolder;
  label: string;
  icon: RailItem['icon'];
  accentClass: string;
}> = [
  { id: 'inbox', label: 'Inbox', icon: Inbox, accentClass: 'text-light-primary dark:text-card-mint' },
  { id: 'starred', label: 'Starred', icon: Star, accentClass: 'text-amber-600 dark:text-card-peach' },
  { id: 'sent', label: 'Sent', icon: Send, accentClass: 'text-blue-700 dark:text-card-blue' },
  { id: 'drafts', label: 'Drafts', icon: FileText, accentClass: 'text-purple-700 dark:text-card-purple' },
  { id: 'archive', label: 'Archive', icon: Archive, accentClass: 'text-cyan-700 dark:text-card-cyan' },
  { id: 'spam', label: 'Spam', icon: ShieldAlert, accentClass: 'text-amber-700 dark:text-card-peach' },
  { id: 'trash', label: 'Trash', icon: Trash2, accentClass: 'text-rose-700 dark:text-card-rose' },
];

const BrandMark: React.FC = () => (
  <span className="relative w-10 h-10 flex items-center justify-center shrink-0">
    <ScallopBadge className="absolute inset-0 w-full h-full text-card-mint" />
    <AtSign className="relative z-10 w-5 h-5 text-on-card-mint" strokeWidth={2.2} />
  </span>
);

export interface NavPanelProps {
  variant: 'desktop' | 'drawer';
  /** The desktop rail's collapsed state. The drawer is always expanded. */
  open: boolean;
  onToggleRail: () => void;
  onCloseDrawer: () => void;
  onOpenAccountSheet: (anchor: HTMLElement) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  sessionMetaStatus: 'loading' | 'ready' | 'error';
  onRetryQuota: () => void;
  sendRemainingToday: number | null;
  dailySendLimit: number | null;
}

export const NavPanel: React.FC<NavPanelProps> = ({
  variant,
  open,
  onToggleRail,
  onCloseDrawer,
  onOpenAccountSheet,
  isDark,
  onToggleTheme,
  onOpenSettings,
  sessionMetaStatus,
  onRetryQuota,
  sendRemainingToday,
  dailySendLimit,
}) => {
  const {
    currentFolder,
    setCurrentFolder,
    openCompose,
    currentUser,
    hasPlus,
    hasVerifiedBadge,
    unreadInboxCount,
    accounts,
    isSettingsModalOpen,
    setIsSettingsModalOpen,
  } = useMail();
  const isOpen = variant === 'drawer' ? true : open;
  const initial = (currentUser.name || currentUser.username || 'B').slice(0, 1).toUpperCase();
  const accountLabel = accounts.length > 1 ? `Accounts (${accounts.length})` : 'Account details';

  const folderRow = (folder: (typeof FOLDERS)[number]) => {
    const Icon = folder.icon;
    const active = !isSettingsModalOpen && currentFolder === folder.id;
    const badge = folder.id === 'inbox' && unreadInboxCount > 0 ? unreadInboxCount : null;
    return (
      <button
        key={folder.id}
        type="button"
        onClick={() => {
          setIsSettingsModalOpen(false);
          setCurrentFolder(folder.id);
          if (variant === 'drawer') onCloseDrawer();
        }}
        title={folder.label}
        aria-label={folder.label}
        aria-current={active ? 'page' : undefined}
        className={`group relative flex items-center rounded-full cursor-pointer transition-colors ${
          isOpen ? 'w-full px-3 py-2.5 gap-3' : 'w-11 h-11 justify-center'
        } ${
          active
            ? 'bg-light-primary-container dark:bg-dark-primary-container text-white shadow-sm'
            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
        }`}
      >
        <Icon
          className={`w-[19px] h-[19px] shrink-0 ${active ? 'text-white' : folder.accentClass}`}
          strokeWidth={1.9}
        />
        {isOpen && (
          <>
            <span className={`truncate text-[14px] ${active ? 'font-semibold' : 'font-medium'}`}>
              {folder.label}
            </span>
            {badge && (
              <span
                className={`ml-auto text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                  active
                    ? 'bg-card-mint text-on-card-mint'
                    : 'bg-card-mint/80 text-on-card-mint'
                }`}
              >
                {badge > 99 ? '99+' : badge}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  return (
    <div
      className={`relative flex h-full flex-col justify-between overflow-hidden bg-light-surface-container-low dark:bg-dark-surface-container-low border-r border-light-outline-variant/60 dark:border-dark-outline-variant/40 ${
        variant === 'drawer'
          ? 'w-[75vw] max-w-[75vw] rounded-none p-3.5 shadow-2xl'
          : isOpen
          ? 'w-[256px] p-3.5'
          : 'w-[72px] py-3.5 px-2 items-center'
      }`}
    >
      <div className={`relative z-10 flex flex-col gap-4 flex-1 min-h-0 ${isOpen ? 'w-full' : 'items-center w-full'}`}>
        {/* Brand Header */}
        <div className={`flex items-center shrink-0 ${isOpen ? 'justify-between gap-2' : 'justify-center'}`}>
          {isOpen ? (
            <>
              <button
                type="button"
                onClick={variant === 'drawer' ? onCloseDrawer : onToggleRail}
                title="Toggle navigation rail"
                aria-label="Toggle navigation rail"
                className="flex items-center gap-2 rounded-full cursor-pointer text-left min-w-0"
              >
                <BrandMark />
                <span className="text-[17px] font-bold tracking-tight text-light-on-surface dark:text-dark-on-surface truncate">
                  Bansify <span className="text-light-primary dark:text-card-mint">Mail</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => (variant === 'drawer' ? onCloseDrawer() : onToggleRail())}
                title={variant === 'drawer' ? 'Close drawer' : 'Collapse'}
                aria-label={variant === 'drawer' ? 'Close navigation drawer' : 'Collapse panel'}
                className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors cursor-pointer shrink-0"
              >
                {variant === 'drawer' ? (
                  <X className="w-4 h-4" strokeWidth={2} />
                ) : (
                  <ChevronLeft className="w-4 h-4" strokeWidth={2} />
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onToggleRail}
              title="Expand panel"
              aria-label="Expand panel"
              className="rounded-full cursor-pointer"
            >
              <BrandMark />
            </button>
          )}
        </div>

        {/* Primary Compose Pill */}
        <div className={isOpen ? 'w-full' : 'flex justify-center'}>
          <button
            type="button"
            onClick={() => {
              openCompose();
              if (variant === 'drawer') onCloseDrawer();
            }}
            title="Compose"
            aria-label="Compose email"
            className={`inline-flex items-center justify-center gap-2.5 rounded-full bg-card-mint text-on-card-mint font-semibold hover:opacity-95 transition-opacity cursor-pointer shadow-xs ${
              isOpen ? 'w-full px-4 py-2.5 text-[14px]' : 'w-11 h-11'
            }`}
          >
            <PenTool className="w-[18px] h-[18px] shrink-0" strokeWidth={2} />
            {isOpen && <span>Compose</span>}
          </button>
        </div>

        {/* Folder Navigation */}
        <div className={`flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col gap-1 ${isOpen ? 'w-full' : 'items-center w-full'}`}>
          {FOLDERS.map(folderRow)}
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              if (variant === 'drawer') onCloseDrawer();
            }}
            title="Settings"
            aria-label="Settings"
            aria-current={isSettingsModalOpen ? 'page' : undefined}
            className={`group relative flex items-center rounded-full cursor-pointer transition-colors ${
              isOpen ? 'w-full px-3 py-2.5 gap-3' : 'w-11 h-11 justify-center'
            } ${
              isSettingsModalOpen
                ? 'bg-light-primary-container dark:bg-dark-primary-container text-white shadow-sm'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
            }`}
          >
            <Settings className="w-[19px] h-[19px] shrink-0" strokeWidth={1.9} />
            {isOpen && (
              <span className={`truncate text-[14px] ${isSettingsModalOpen ? 'font-semibold' : 'font-medium'}`}>
                Settings
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Bottom Quota & Account Card */}
      <div className={`relative z-10 shrink-0 flex flex-col gap-2 pt-2 ${isOpen ? 'w-full' : 'items-center'}`}>
        {isOpen && (
          <div className="px-2 flex items-center justify-between">
            {sessionMetaStatus === 'loading' && (
              <div aria-hidden="true">
                <div
                  data-testid="quota-skeleton"
                  className="h-2.5 w-32 animate-pulse rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high"
                />
              </div>
            )}
            {sessionMetaStatus === 'error' && (
              <button
                type="button"
                onClick={onRetryQuota}
                className="text-left text-xs text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                Send limit unavailable - retry
              </button>
            )}
            {sessionMetaStatus === 'ready' && sendRemainingToday !== null && dailySendLimit !== null && (
              <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {sendRemainingToday} of {dailySendLimit} sends left today
              </p>
            )}
          </div>
        )}

        {!isOpen && (
          <button
            type="button"
            onClick={onToggleRail}
            title="Expand panel"
            aria-label="Expand panel"
            className="w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={1.9} />
          </button>
        )}

        <div
          className={`flex items-center justify-between gap-2 rounded-[20px] bg-light-surface-container dark:bg-dark-surface-container ${
            isOpen ? 'p-2 w-full' : 'p-1.5 justify-center'
          }`}
        >
          <button
            type="button"
            onClick={(event) => onOpenAccountSheet(event.currentTarget)}
            title={`${currentUser.email} - switch account`}
            aria-label={accountLabel}
            aria-haspopup="dialog"
            className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl text-left cursor-pointer ${
              isOpen ? '' : 'justify-center'
            }`}
          >
            <PlusAvatarFrame active={hasPlus || hasVerifiedBadge}>
              <span className={`${hasPlus || hasVerifiedBadge ? 'w-8 h-8' : 'w-9 h-9'} rounded-full overflow-hidden bg-light-primary-container dark:bg-dark-primary-container text-white flex items-center justify-center text-xs font-bold shrink-0`}>
                {currentUser.avatarUrl ? (
                  <img src={currentUser.avatarUrl} alt="" className="w-full h-full object-cover block" />
                ) : (
                  initial
                )}
              </span>
            </PlusAvatarFrame>
            {isOpen && (
              <span className="min-w-0 flex flex-col text-left">
                {currentUser.name && (
                  <span className="inline-flex items-center gap-1 min-w-0">
                    <span className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                      {currentUser.name}
                    </span>
                    {hasVerifiedBadge && <VerifiedTick size={14} />}
                  </span>
                )}
                <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  {currentUser.email}
                </span>
              </span>
            )}
          </button>
          {isOpen && (
            <button
              type="button"
              onClick={onToggleTheme}
              title={isDark ? 'Switch to light' : 'Switch to dark'}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface shrink-0 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" strokeWidth={1.9} /> : <Moon className="w-4 h-4" strokeWidth={1.9} />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
