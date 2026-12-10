import React, { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useMail } from '../context/MailContext';

export const ConfirmDeleteModal: React.FC = () => {
  const { pendingDeleteConfirm, confirmPendingDelete, cancelPendingDelete } = useMail();

  useEffect(() => {
    if (!pendingDeleteConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelPendingDelete();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingDeleteConfirm, cancelPendingDelete]);

  if (!pendingDeleteConfirm) return null;

  const isEmptyTrash = pendingDeleteConfirm.kind === 'empty_trash';
  const count = isEmptyTrash ? 0 : pendingDeleteConfirm.ids.length;
  const title = isEmptyTrash
    ? 'Empty Trash?'
    : count > 1
    ? `Delete ${count} messages forever?`
    : 'Delete message forever?';
  const description = isEmptyTrash
    ? 'Every message in Trash will be permanently deleted and cannot be recovered.'
    : 'This permanently deletes the selected conversation from storage and cannot be undone.';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={cancelPendingDelete}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-full bg-rose-500/15 text-rose-600 dark:text-card-rose flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-light-on-surface dark:text-dark-on-surface">{title}</h3>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">{description}</p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={cancelPendingDelete}
            className="px-4 py-2 rounded-full text-xs font-semibold hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmPendingDelete}
            className="px-4 py-2 rounded-full bg-rose-600 text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            {isEmptyTrash ? 'Empty Trash' : 'Delete forever'}
          </button>
        </div>
      </div>
    </div>
  );
};
