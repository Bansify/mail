import React, { useEffect } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { useMail } from '../context/MailContext';
import { EMPTY_FILTER } from '../context/mailContextTypes';

export const SearchFilterPopover: React.FC = () => {
  const {
    isSearchFilterOpen,
    setIsSearchFilterOpen,
    searchFilter,
    setSearchFilter,
    resetSearch,
  } = useMail();

  useEffect(() => {
    if (!isSearchFilterOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsSearchFilterOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSearchFilterOpen, setIsSearchFilterOpen]);

  if (!isSearchFilterOpen) return null;

  return (
    <div
      role="dialog"
      aria-label="Search filters"
      className="mx-3.5 md:mx-5 mt-1 mb-2 p-4 rounded-2xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant shadow-lg space-y-3"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Search filters (across all folders)</span>
        </div>
        <button
          type="button"
          onClick={() => setIsSearchFilterOpen(false)}
          className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          aria-label="Close search filters"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <label className="flex flex-col gap-1">
          <span className="font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">From</span>
          <input
            type="text"
            value={searchFilter.from}
            onChange={(e) => setSearchFilter({ ...searchFilter, from: e.target.value })}
            placeholder="sender@domain.com"
            className="px-3 py-2 rounded-xl bg-light-surface dark:bg-dark-surface border border-light-outline-variant/70 dark:border-dark-outline-variant/70 outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">To</span>
          <input
            type="text"
            value={searchFilter.to}
            onChange={(e) => setSearchFilter({ ...searchFilter, to: e.target.value })}
            placeholder="recipient@domain.com"
            className="px-3 py-2 rounded-xl bg-light-surface dark:bg-dark-surface border border-light-outline-variant/70 dark:border-dark-outline-variant/70 outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">Subject</span>
          <input
            type="text"
            value={searchFilter.subject}
            onChange={(e) => setSearchFilter({ ...searchFilter, subject: e.target.value })}
            placeholder="Keywords in subject"
            className="px-3 py-2 rounded-xl bg-light-surface dark:bg-dark-surface border border-light-outline-variant/70 dark:border-dark-outline-variant/70 outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(searchFilter.unreadOnly)}
              onChange={(e) => setSearchFilter({ ...searchFilter, unreadOnly: e.target.checked })}
            />
            <span>Unread</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(searchFilter.starredOnly)}
              onChange={(e) => setSearchFilter({ ...searchFilter, starredOnly: e.target.checked })}
            />
            <span>Starred</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={searchFilter.hasAttachment}
              onChange={(e) => setSearchFilter({ ...searchFilter, hasAttachment: e.target.checked })}
            />
            <span>Has attachment info</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSearchFilter(EMPTY_FILTER);
              resetSearch();
            }}
            className="px-3 py-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 font-medium cursor-pointer"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => setIsSearchFilterOpen(false)}
            className="px-4 py-1.5 rounded-full bg-card-mint text-on-card-mint font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
