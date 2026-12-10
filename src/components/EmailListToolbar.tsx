import React, { useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  Square,
  MinusSquare,
  RefreshCw,
  Trash2,
  Mail,
  MailOpen,
  Paperclip,
  Inbox,
  Columns,
  X,
  Archive,
  ChevronDown,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useMail } from '../context/MailContext';

export const FOLDER_TITLES: Record<string, string> = {
  inbox: 'Inbox',
  starred: 'Starred',
  sent: 'Sent',
  drafts: 'Drafts',
  archive: 'Archive',
  spam: 'Spam',
  trash: 'Trash',
};

export const EmailListToolbar: React.FC = () => {
  const {
    filteredEmails,
    isLoadingEmails,
    currentFolder,
    selectedIds,
    selectAllIds,
    clearSelection,
    markAsRead,
    requestDeleteEmails,
    archiveEmails,
    moveToSpam,
    markNotSpam,
    restoreEmails,
    refreshEmails,
    splitView,
    setSplitView,
    searchQuery,
    searchFilter,
    setSearchFilter,
    resetSearch,
  } = useMail();

  const [isSelectMenuOpen, setIsSelectMenuOpen] = useState(false);
  const selectMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isSelectMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (selectMenuRef.current && !selectMenuRef.current.contains(event.target as Node)) {
        setIsSelectMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsSelectMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isSelectMenuOpen]);

  const allFilteredIds = filteredEmails.map((e) => e.id);
  const allSelected = allFilteredIds.length > 0 && allFilteredIds.every((id) => selectedIds.includes(id));
  const someSelected = selectedIds.length > 0 && !allSelected;
  const anySelected = selectedIds.length > 0;

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    Boolean(searchFilter.from.trim()) ||
    Boolean(searchFilter.to.trim()) ||
    Boolean(searchFilter.subject.trim()) ||
    Boolean(searchFilter.unreadOnly) ||
    Boolean(searchFilter.starredOnly) ||
    Boolean(searchFilter.hasAttachment);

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

  const isTrash = currentFolder === 'trash';
  const isSpam = currentFolder === 'spam';
  const isArchive = currentFolder === 'archive';
  const trashLabel = isTrash || isSpam ? 'Delete forever' : 'Move to Trash';

  const cycleSplitView = () => {
    const next = splitView === 'none' ? 'vertical' : splitView === 'vertical' ? 'horizontal' : 'none';
    setSplitView(next);
  };

  if (anySelected) {
    return (
      <div className="mx-3.5 sm:mx-5 mt-2 mb-1 h-12 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-white px-3.5 flex items-center justify-between shrink-0 shadow-sm">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={clearSelection}
            className="p-1.5 rounded-full hover:bg-white/15 text-white cursor-pointer"
            aria-label="Clear selection"
          >
            <X className="w-5 h-5" />
          </button>
          <span className="text-sm font-semibold tabular-nums">{selectedIds.length} selected</span>
        </div>
        <div className="flex items-center gap-1">
          {isSpam ? (
            <button
              type="button"
              onClick={() => markNotSpam(selectedIds)}
              className="p-2 rounded-full hover:bg-white/15 text-card-mint cursor-pointer"
              title="Not spam"
              aria-label="Not spam"
            >
              <ShieldCheck className="w-4 h-4" />
            </button>
          ) : (isArchive || isTrash) && (
            <button
              type="button"
              onClick={() => restoreEmails(selectedIds)}
              className="p-2 rounded-full hover:bg-white/15 text-card-mint cursor-pointer"
              title="Move to Inbox"
              aria-label="Move to Inbox"
            >
              <Inbox className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => markAsRead(selectedIds, true)}
            className="p-2 rounded-full hover:bg-white/15 text-white cursor-pointer"
            title="Mark as read"
            aria-label="Mark as read"
          >
            <MailOpen className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => markAsRead(selectedIds, false)}
            className="p-2 rounded-full hover:bg-white/15 text-white cursor-pointer"
            title="Mark as unread"
            aria-label="Mark as unread"
          >
            <Mail className="w-4 h-4" />
          </button>
          {!isArchive && !isTrash && !isSpam && (
            <button
              type="button"
              onClick={() => archiveEmails(selectedIds)}
              className="p-2 rounded-full hover:bg-white/15 text-white cursor-pointer"
              title="Archive"
              aria-label="Archive"
            >
              <Archive className="w-4 h-4" />
            </button>
          )}
          {!isSpam && !isTrash && (
            <button
              type="button"
              onClick={() => moveToSpam(selectedIds)}
              className="p-2 rounded-full hover:bg-white/15 text-white cursor-pointer"
              title="Report spam"
              aria-label="Report spam"
            >
              <ShieldAlert className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => requestDeleteEmails(selectedIds)}
            className="p-2 rounded-full hover:bg-white/15 text-card-rose cursor-pointer"
            title={trashLabel}
            aria-label={trashLabel}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="px-3.5 sm:px-5 pt-2 pb-1.5 flex items-center justify-between gap-2 shrink-0">
      <div ref={selectMenuRef} className="flex items-center gap-2 relative min-w-0">
        <div className="inline-flex items-center rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70 px-2 py-1">
          <button
            type="button"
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
            type="button"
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
                type="button"
                onClick={() => handleSelectDropdown(key)}
                className="w-full text-left px-3.5 py-2 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-highest text-light-on-surface dark:text-dark-on-surface font-medium cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <h1 className="text-[21px] sm:text-[22px] font-bold tracking-tight text-light-on-surface dark:text-dark-on-surface capitalize ml-0.5 truncate">
          {FOLDER_TITLES[currentFolder] ?? currentFolder}
        </h1>
        <span className="px-2.5 py-0.5 rounded-full bg-card-mint text-on-card-mint font-mono text-xs font-semibold tabular-nums shrink-0">
          {filteredEmails.length}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setSearchFilter({ ...searchFilter, unreadOnly: !searchFilter.unreadOnly })}
          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
            searchFilter.unreadOnly
              ? 'bg-light-primary-container dark:bg-dark-primary-container text-white border-transparent'
              : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
          }`}
          title="Filter unread messages"
        >
          Unread
        </button>

        <button
          type="button"
          onClick={() => setSearchFilter({ ...searchFilter, hasAttachment: !searchFilter.hasAttachment })}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
            searchFilter.hasAttachment
              ? 'bg-light-primary-container dark:bg-dark-primary-container text-white border-transparent'
              : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
          }`}
          title="Filter messages with attachment metadata"
          aria-pressed={searchFilter.hasAttachment}
        >
          <Paperclip className="w-3 h-3" />
          <span className="hidden sm:inline">Files</span>
        </button>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetSearch}
            className="px-2 py-1 rounded-full bg-rose-500/10 text-rose-600 dark:text-card-rose text-[11px] font-semibold hover:opacity-90 cursor-pointer"
            title="Clear search and filters"
          >
            Clear
          </button>
        )}

        <button
          type="button"
          onClick={cycleSplitView}
          className={`hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-full border transition-colors cursor-pointer ${
            splitView !== 'none'
              ? 'bg-light-primary-container text-white border-transparent dark:bg-dark-primary-container'
              : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high'
          }`}
          title={`Split reading pane: ${splitView}`}
          aria-label="Cycle split reading pane"
        >
          <Columns className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={refreshEmails}
          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors cursor-pointer"
          title="Refresh"
          aria-label="Refresh"
        >
          <RefreshCw
            className={`w-4 h-4 ${isLoadingEmails ? 'animate-spin text-light-primary dark:text-card-mint' : ''}`}
          />
        </button>
      </div>
    </div>
  );
};
