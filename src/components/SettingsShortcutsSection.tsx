import React from 'react';
import { Keyboard } from 'lucide-react';
import { groupedRowRadius } from './RailBits';

const SHORTCUTS: Array<{ keys: string; label: string; detail: string }> = [
  { keys: 'c', label: 'Compose new mail', detail: 'Open a blank message composer' },
  { keys: 'j / k', label: 'Next / previous mail', detail: 'Move between conversations in the current list' },
  { keys: 'e', label: 'Archive conversation', detail: 'Move open or selected conversation to Archive' },
  { keys: '#', label: 'Move to Trash', detail: 'Delete selected conversation (or confirm delete in Trash)' },
  { keys: 's', label: 'Star / Unstar', detail: 'Toggle star on selected or open conversations' },
  { keys: 'u', label: 'Mark as unread', detail: 'Mark open or selected conversations as unread' },
  { keys: '/', label: 'Focus search', detail: 'Jump directly to the mail search bar' },
  { keys: '?', label: 'Shortcut help', detail: 'Show the quick keyboard reference dialog' },
  { keys: 'Shift + A', label: 'Switch account', detail: 'Open the Bansify account switcher sheet' },
  { keys: 'Esc', label: 'Close view', detail: 'Close modal, filters, selection, or open message' },
];

export const SettingsShortcutsSection: React.FC<{ visible: boolean }> = ({ visible }) => {
  if (!visible) return null;

  return (
    <section className="space-y-2.5">
      <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-light-primary dark:text-dark-primary">
        Keyboard Shortcuts
      </h3>

      <div className="rounded-[20px] overflow-hidden flex flex-col gap-[2px]">
        {SHORTCUTS.map((shortcut, index) => (
          <div
            key={shortcut.keys}
            className={`flex items-center justify-between gap-3.5 p-3.5 bg-light-surface-container dark:bg-dark-surface-container ${groupedRowRadius(
              index,
              SHORTCUTS.length
            )}`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-card-purple text-on-card-purple flex items-center justify-center shrink-0">
                <Keyboard className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                  {shortcut.label}
                </p>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  {shortcut.detail}
                </p>
              </div>
            </div>
            <kbd className="px-2.5 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high font-mono text-xs font-bold text-light-primary dark:text-card-mint shrink-0">
              {shortcut.keys}
            </kbd>
          </div>
        ))}
      </div>
    </section>
  );
};
