import React from 'react';
import { X } from 'lucide-react';
import { useMail } from '../context/MailContext';

export const Toast: React.FC = () => {
  const { toast, dismissToast } = useMail();

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 left-4 md:left-24 z-50 flex items-center gap-3 px-4 py-3 rounded-full bg-dark-surface-container-high text-dark-on-surface shadow-2xl border border-dark-outline-variant/60 select-none text-xs sm:text-sm animate-in fade-in slide-in-from-bottom-2 duration-150"
    >
      <span className="font-medium">{toast.message}</span>

      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => {
            const fn = toast.onAction;
            dismissToast();
            fn?.();
          }}
          className="px-2.5 py-1 rounded-full bg-card-mint text-on-card-mint font-semibold text-xs hover:opacity-95 transition-opacity cursor-pointer"
        >
          {toast.actionLabel}
        </button>
      )}

      <button
        type="button"
        onClick={dismissToast}
        className="p-1 rounded-full hover:bg-white/10 text-dark-on-surface-variant hover:text-white ml-1 transition-colors cursor-pointer"
        aria-label="Dismiss notification"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
