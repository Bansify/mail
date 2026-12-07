import React, { useState } from 'react';
import {
  CheckSquare,
  Square,
  MinusSquare,
  RefreshCw,
  Trash2,
  Mail,
  MailOpen,
  Star,
  Paperclip,
  Inbox,
  Columns,
  X,
  AlertTriangle,
  Archive,
  PenTool,
  ChevronDown,
} from 'lucide-react';
import { useMail, toComposeData, toEmailMessage } from '../context/MailContext';
import { mailApi, ApiError } from '../services/mailApi';
import { EmailMessage } from '../types/email';
import { avatarPalette, groupedRowRadius, ScallopBadge, ScallopWatermark } from './RailBits';

const FOLDER_TITLES: Record<string, string> = {
  inbox: 'Inbox',
  starred: 'Starred',
  sent: 'Sent',
  drafts: 'Drafts',
  archive: 'Archive',
  trash: 'Trash',
};

function initialOf(name: string): string {
  const ch = name.trim().charAt(0);
  return ch ? ch.toUpperCase() : '?';
}

export const EmailList: React.FC = () => {
  const {
    filteredEmails,
    isLoadingEmails,
    emailsError,
    isRefreshing,
    hasMore,
    loadMore,
    prefetchEmail,
    currentFolder,
    selectedIds,
    toggleSelectId,
    selectAllIds,
    clearSelection,
    toggleStar,
    markAsRead,
    deleteEmails,
    archiveEmails,
    selectedEmailId,
    setSelectedEmailId,
    refreshEmails,
    splitView,
    setSplitView,
    openCompose,
    showToast,
  } = useMail();

  const [isSelectMenuOpen, setIsSelectMenuOpen] = useState(false);

  const allFilteredIds = filteredEmails.map((e) => e.id);
  const allSelected = allFilteredIds.length > 0 && allFilteredIds.every((id) => selectedIds.includes(id));
  const someSelected = selectedIds.length > 0 && !allSelected;
  const anySelected = selectedIds.length > 0;

  const handleSelectDropdown = (type: 'all' | 'none' | 'read' | 'unread' | 'starred' | 'unstarred') => {
    setIsSelectMenuOpen(false);
    if (type === 'all') selectAllIds(allFilteredIds);
    else if (type === 'none') clearSelection();
    else if (type === 'read') selectAllIds(filteredEmails.filter((e) => e.isRead).map((e) => e.id));
    else if (type === 'unread') selectAllIds(filteredEmails.filter((e) => !e.isRead).map((e) => e.id));
    else if (type === 'starred') selectAllIds(filteredEmails.filter((e) => e.isStarred).map((e) => e.id));
    else if (type === 'unstarred') selectAllIds(filteredEmails.filter((e) => !e.isStarred).map((e) => e.id));
  };

  const handleToggleSelectAllCheckbox = () => {
    if (allSelected || someSelected) clearSelection();
    else selectAllIds(allFilteredIds);
  };

  const handleRowClick = async (email: EmailMessage) => {
    if (currentFolder === 'drafts') {
      try {
        const { message } = await mailApi.getMessage(email.id);
        openCompose(toComposeData(toEmailMessage(message)));
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Could not open the draft.');
      }
      return;
    }
    setSelectedEmailId(email.id);
  };

  const trashLabel = currentFolder === 'trash' ? 'Delete forever' : 'Move to Trash';

  return (
    <div className="relative flex-1 flex flex-col h-full bg-light-surface dark:bg-dark-surface overflow-hidden select-none">
      {/* Toolbar: selection bar when something is selected, otherwise the normal bar */}
      {anySelected ? (
        <div className="mx-4 sm:mx-5 mt-2 mb-1 h-12 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-white px-3.5 flex items-center justify-between shrink-0 shadow-sm">
          <div className="flex items-center gap-2">
            <button
              onClick={clearSelection}
              className="p-1.5 rounded-full hover:bg-white/15 text-white cursor-pointer"
              aria-label="Clear selection"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold tabular-nums">{selectedIds.length} selected</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => markAsRead(selectedIds, true)}
              className="p-2 rounded-full hover:bg-white/15 text-white cursor-pointer"
              title="Mark as read"
              aria-label="Mark as read"
            >
              <MailOpen className="w-4 h-4" />
            </button>
            <button
              onClick={() => markAsRead(selectedIds, false)}
              className="p-2 rounded-full hover:bg-white/15 text-white cursor-pointer"
              title="Mark as unread"
              aria-label="Mark as unread"
            >
              <Mail className="w-4 h-4" />
            </button>
            <button
              onClick={() => archiveEmails(selectedIds)}
              className="p-2 rounded-full hover:bg-white/15 text-white cursor-pointer"
              title="Archive"
              aria-label="Archive"
            >
              <Archive className="w-4 h-4" />
            </button>
            <button
              onClick={() => deleteEmails(selectedIds)}
              className="p-2 rounded-full hover:bg-white/15 text-card-rose cursor-pointer"
              title={trashLabel}
              aria-label={trashLabel}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="px-4 sm:px-5 pt-2 pb-2 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 relative">
            <div className="inline-flex items-center rounded-full bg-light-surface-container dark:bg-dark-surface-container px-2 py-1">
              <button
                onClick={handleToggleSelectAllCheckbox}
                className="p-1 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer disabled:opacity-40"
                aria-label="Select all"
                title="Select all"
                disabled={filteredEmails.length === 0}
              >
                {allSelected ? (
                  <CheckSquare className="w-4 h-4 text-light-primary dark:text-card-mint" />
                ) : someSelected ? (
                  <MinusSquare className="w-4 h-4 text-light-primary dark:text-card-mint" />
                ) : (
                  <Square className="w-4 h-4" />
                )}
              </button>
              <button
                onClick={() => setIsSelectMenuOpen(!isSelectMenuOpen)}
                className="p-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
                aria-label="Selection options"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {isSelectMenuOpen && (
              <div className="absolute top-10 left-0 w-44 bg-light-surface-bright dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl shadow-xl py-1.5 z-30 text-xs">
                {(
                  [
                    ['all', 'All'],
                    ['none', 'None'],
                    ['read', 'Read'],
                    ['unread', 'Unread'],
                    ['starred', 'Starred'],
                    ['unstarred', 'Unstarred'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => handleSelectDropdown(key)}
                    className="w-full text-left px-3.5 py-2 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-highest text-light-on-surface dark:text-dark-on-surface font-medium"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <h1 className="text-[22px] font-bold tracking-tight text-light-on-surface dark:text-dark-on-surface capitalize ml-1">
              {FOLDER_TITLES[currentFolder] ?? currentFolder}
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-card-mint text-on-card-mint font-mono text-xs font-semibold tabular-nums">
              {filteredEmails.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSplitView(splitView === 'vertical' ? 'none' : 'vertical')}
              className={`hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-full transition-colors cursor-pointer ${
                splitView === 'vertical'
                  ? 'bg-light-primary-container text-white dark:bg-dark-primary-container'
                  : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high'
              }`}
              title="Toggle vertical reading pane"
              aria-label="Toggle vertical reading pane"
            >
              <Columns className="w-4 h-4" />
            </button>

            <button
              onClick={refreshEmails}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors cursor-pointer"
              title="Refresh"
              aria-label="Refresh"
            >
              <RefreshCw
                className={`w-4 h-4 ${isLoadingEmails ? 'animate-spin text-light-primary dark:text-card-mint' : ''}`}
              />
            </button>
          </div>
        </div>
      )}

      {/* Thin bar while a cached list revalidates */}
      <div
        className={`h-0.5 mx-5 rounded-full shrink-0 ${
          isRefreshing ? 'bg-light-primary dark:bg-card-mint animate-pulse' : 'bg-transparent'
        }`}
        aria-hidden="true"
      />

      {/* Grouped Message List */}
      <div className="flex-1 overflow-y-auto overscroll-contain no-scrollbar px-4 sm:px-5 pb-24 pt-1">
        {emailsError ? (
          <div className="flex flex-col items-center justify-center py-20 px-4 text-center rounded-[20px] bg-light-surface-container dark:bg-dark-surface-container">
            <AlertTriangle className="w-8 h-8 text-amber-500 mb-3" />
            <h3 className="text-base font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
              Couldn't load {currentFolder}
            </h3>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-sm mb-4">
              {emailsError}
            </p>
            <button
              onClick={refreshEmails}
              className="px-5 py-2.5 rounded-full bg-card-mint text-on-card-mint text-xs font-semibold hover:opacity-95 cursor-pointer"
            >
              Try again
            </button>
          </div>
        ) : isLoadingEmails && filteredEmails.length === 0 ? (
          <div aria-busy="true" aria-label="Loading messages" className="flex flex-col gap-[2px]">
            {Array.from({ length: 7 }).map((_, i) => (
              <div
                key={i}
                className={`flex animate-pulse items-center gap-3 px-4 py-3.5 bg-light-surface-container dark:bg-dark-surface-container ${groupedRowRadius(
                  i,
                  7
                )}`}
              >
                <div className="h-10 w-10 shrink-0 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center gap-3">
                    <div className="h-3.5 w-1/3 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest" />
                    <div className="ml-auto h-3 w-12 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high" />
                  </div>
                  <div className="h-3 w-4/5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredEmails.length === 0 ? (
          <div className="relative overflow-hidden flex flex-col items-center justify-center py-20 px-4 text-center rounded-[24px] bg-light-surface-container dark:bg-dark-surface-container">
            <ScallopWatermark className="-right-10 -bottom-10 w-44 h-44" />
            <div className="relative w-16 h-16 flex items-center justify-center mb-4">
              <ScallopBadge className="absolute inset-0 w-full h-full text-card-mint" />
              <Inbox className="relative z-10 w-7 h-7 text-on-card-mint" />
            </div>
            <h3 className="text-base font-bold text-light-on-surface dark:text-dark-on-surface mb-1">
              Nothing in {FOLDER_TITLES[currentFolder] ?? currentFolder} yet
            </h3>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-sm">
              {currentFolder === 'inbox'
                ? 'Mail sent to your Bansify address will show up here.'
                : 'Nothing to show here yet.'}
            </p>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-[20px]">
            <ScallopWatermark className="-right-12 top-16 w-56 h-56 z-10" />

            <div className="w-full flex flex-col gap-[2px]">
              {filteredEmails.map((email, index) => {
                const isSelected = selectedIds.includes(email.id);
                const isActive = selectedEmailId === email.id;
                const showTo = currentFolder === 'sent' || currentFolder === 'drafts';
                const who = showTo ? `To: ${email.toRecipients.join(', ') || '(no recipient)'}` : email.senderName;
                const radiusClass = groupedRowRadius(index, filteredEmails.length);
                const paletteClass = avatarPalette(email.senderEmail || email.senderName || email.id);

                return (
                  <div
                    key={email.id}
                    onClick={() => handleRowClick(email)}
                    onMouseEnter={() => prefetchEmail(email.id)}
                    onFocus={() => prefetchEmail(email.id)}
                    onTouchStart={() => prefetchEmail(email.id)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRowClick(email);
                    }}
                    className={`group relative flex items-start gap-3 px-4 py-3 min-h-[68px] cursor-pointer transition-colors duration-120 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary ${radiusClass} ${
                      isActive || isSelected
                        ? 'bg-light-secondary-container dark:bg-dark-secondary-container'
                        : 'bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelectId(email.id);
                      }}
                      className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center text-[15px] font-semibold transition-transform active:scale-95 cursor-pointer ${
                        isSelected
                          ? 'bg-light-primary-container dark:bg-dark-primary-container text-white'
                          : paletteClass
                      }`}
                      aria-label="Select message"
                    >
                      {isSelected ? <CheckSquare className="w-4 h-4" /> : initialOf(email.senderName)}
                    </button>

                    <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {!email.isRead && (
                            <span
                              className="w-2 h-2 rounded-full bg-light-primary dark:bg-card-mint shrink-0"
                              aria-label="Unread"
                            />
                          )}
                          <span
                            className={`truncate text-[14px] ${
                              email.isRead
                                ? 'font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant'
                                : 'font-semibold text-light-on-surface dark:text-dark-on-surface'
                            }`}
                          >
                            {who}
                          </span>
                        </div>

                        <span
                          className={`shrink-0 text-[12px] tabular-nums ${
                            email.isRead
                              ? 'text-light-outline dark:text-dark-outline'
                              : 'font-semibold text-light-primary dark:text-card-mint'
                          }`}
                        >
                          {email.dateFormatted}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span
                            className={`truncate text-[13px] ${
                              email.isRead
                                ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                                : 'font-medium text-light-on-surface dark:text-dark-on-surface'
                            }`}
                          >
                            {email.subject || '(no subject)'}
                          </span>
                          {email.snippet && (
                            <span className="hidden sm:inline truncate text-[12px] text-light-outline dark:text-dark-outline">
                              — {email.snippet}
                            </span>
                          )}
                          {email.attachments.length > 0 && (
                            <Paperclip
                              className="w-3.5 h-3.5 text-light-outline dark:text-dark-outline shrink-0"
                              aria-label="Has attachments"
                            />
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleStar(email.id);
                          }}
                          className="shrink-0 p-1 -mr-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                          aria-label={email.isStarred ? 'Unstar message' : 'Star message'}
                        >
                          <Star
                            className={`w-4 h-4 ${
                              email.isStarred
                                ? 'fill-amber-400 text-amber-500 dark:fill-card-peach dark:text-card-peach'
                                : 'text-light-outline dark:text-dark-outline'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {hasMore && (
              <div className="flex justify-center pt-4 pb-2">
                <button
                  onClick={loadMore}
                  disabled={isLoadingEmails}
                  className="px-5 py-2.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-xs font-semibold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high disabled:opacity-50 cursor-pointer"
                >
                  {isLoadingEmails ? 'Loading…' : 'Load more'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Expressive Floating Compose Pill on Mobile */}
      <div className="md:hidden fixed bottom-4 right-4 z-20">
        <button
          type="button"
          onClick={() => openCompose()}
          className="inline-flex items-center gap-2 px-5 py-3.5 rounded-full bg-card-mint text-on-card-mint font-semibold shadow-lg hover:opacity-95 transition-opacity cursor-pointer"
        >
          <PenTool className="w-4 h-4" strokeWidth={2} />
          <span className="text-[14px]">Compose</span>
        </button>
      </div>
    </div>
  );
};
