// =============================================================================
// Top sticky action bar for EmailDetail.
// =============================================================================

import React from 'react';
import {
  Archive,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Code2,
  Inbox,
  Mail,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import type { EmailMessage } from '../types/email';

export interface EmailDetailToolbarProps {
  email: EmailMessage;
  canStepPrev: boolean;
  canStepNext: boolean;
  onStep: (delta: -1 | 1) => void;
  onBack: () => void;
  onRestore: () => void;
  onArchive: () => void;
  onReportSpam: () => void;
  onNotSpam: () => void;
  onDelete: () => void;
  onMarkUnread: () => void;
  onOpenHeaders: () => void;
  onPrint: () => void;
  onToggleStar: () => void;
}

export const EmailDetailToolbar: React.FC<EmailDetailToolbarProps> = ({
  email,
  canStepPrev,
  canStepNext,
  onStep,
  onBack,
  onRestore,
  onArchive,
  onReportSpam,
  onNotSpam,
  onDelete,
  onMarkUnread,
  onOpenHeaders,
  onPrint,
  onToggleStar,
}) => {
  const isTrash = email.folder === 'trash';
  const isSpam = email.folder === 'spam' || Boolean(email.isSpam);
  const isArchive = email.folder === 'archive';

  return (
    <div className="px-3 sm:px-5 py-2.5 flex items-center justify-between border-b border-light-border/60 dark:border-dark-border/60 shrink-0">
      <div className="flex items-center gap-0.5 sm:gap-1">
        <button
          type="button"
          onClick={onBack}
          className="p-2.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
          title="Back to list"
          aria-label="Back to list"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => onStep(-1)}
          disabled={!canStepPrev}
          className="p-2 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-35 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer disabled:cursor-default"
          title="Newer conversation"
          aria-label="Newer conversation"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onStep(1)}
          disabled={!canStepNext}
          className="p-2 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-35 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer disabled:cursor-default"
          title="Older conversation"
          aria-label="Older conversation"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        {isSpam ? (
          <button
            type="button"
            onClick={onNotSpam}
            className="p-2.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-emerald-600 dark:text-emerald-400 cursor-pointer"
            title="Not spam (move to Inbox)"
            aria-label="Not spam"
          >
            <ShieldCheck className="w-5 h-5" />
          </button>
        ) : isArchive || isTrash ? (
          <button
            type="button"
            onClick={onRestore}
            className="p-2.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
            title="Move to Inbox"
            aria-label="Move to Inbox"
          >
            <Inbox className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onArchive}
            className="p-2.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
            title="Archive"
            aria-label="Archive email"
          >
            <Archive className="w-5 h-5" />
          </button>
        )}

        {!isSpam && !isTrash && (
          <button
            type="button"
            onClick={onReportSpam}
            className="p-2.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
            title="Report spam"
            aria-label="Report spam"
          >
            <ShieldAlert className="w-5 h-5" />
          </button>
        )}

        <button
          type="button"
          onClick={onDelete}
          className="p-2.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-red-500 cursor-pointer"
          title={isTrash || isSpam ? 'Delete forever' : 'Move to Trash'}
          aria-label={isTrash || isSpam ? 'Delete forever' : 'Delete email'}
        >
          <Trash2 className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onMarkUnread}
          className="p-2.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
          title="Mark as unread"
          aria-label="Mark as unread"
        >
          <Mail className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onOpenHeaders}
          className="hidden sm:inline-flex p-2.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
          title="View headers & metadata"
          aria-label="View headers and metadata"
        >
          <Code2 className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onPrint}
          className="hidden sm:inline-flex p-2.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
          title="Print"
          aria-label="Print email"
        >
          <Printer className="w-5 h-5" />
        </button>
      </div>

      <button
        type="button"
        onClick={onToggleStar}
        className="p-2.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
        title={email.isStarred ? 'Remove star' : 'Add star'}
        aria-label={email.isStarred ? 'Remove star' : 'Add star'}
        aria-pressed={email.isStarred}
      >
        <Star
          className={`w-5 h-5 transition-colors ${
            email.isStarred
              ? 'fill-amber-400 text-amber-400'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        />
      </button>
    </div>
  );
};
