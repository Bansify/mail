import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useMail } from '../context/MailContext';

const ITEMS: Array<[string, string]> = [
  ['c', 'Compose a new message'],
  ['j / k', 'Open next or previous conversation'],
  ['/', 'Focus search bar'],
  ['e', 'Archive selected or open conversation'],
  ['#', 'Move selected or open conversation to Trash'],
  ['s', 'Star or unstar selected / open conversation'],
  ['u', 'Mark selected or open conversation unread'],
  ['Ctrl / Cmd + Enter', 'Send active message in Compose'],
  ['Shift + A', 'Open account switcher'],
  ['?', 'Show or hide this shortcuts list'],
  ['Esc', 'Close open panel, modal or selection'],
];

export const KeyboardHelpModal: React.FC = () => {
  const { isKeyboardHelpOpen, setIsKeyboardHelpOpen } = useMail();

  useEffect(() => {
    if (!isKeyboardHelpOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsKeyboardHelpOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isKeyboardHelpOpen, setIsKeyboardHelpOpen]);

  if (!isKeyboardHelpOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={() => setIsKeyboardHelpOpen(false)}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border shadow-2xl p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-2 border-b border-light-border/60 dark:border-dark-border/60">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-light-primary dark:text-dark-primary" />
            <h3 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">Keyboard shortcuts</h3>
          </div>
          <button
            type="button"
            onClick={() => setIsKeyboardHelpOpen(false)}
            className="p-1.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
            aria-label="Close shortcuts dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ul className="space-y-1.5 text-xs max-h-[65vh] overflow-y-auto">
          {ITEMS.map(([keyLabel, desc]) => (
            <li key={keyLabel} className="flex items-center justify-between gap-3 py-1.5">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">{desc}</span>
              <kbd className="px-2 py-0.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container font-mono text-[11px] font-semibold shrink-0">
                {keyLabel}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
