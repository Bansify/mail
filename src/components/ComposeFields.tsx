// =============================================================================
// Shared recipient-chip row, formatting bar & HTML body renderer for ComposeModal.
// =============================================================================

import React from 'react';
import { Bold, Eye, EyeOff, Italic, Link2, List, X } from 'lucide-react';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderSimpleBodyHtml(body: string): string {
  return body
    .split(/\n{2,}/)
    .map((block) => {
      const html = escapeHtml(block)
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
        .replace(/\n/g, '<br>');
      return `<p>${html}</p>`;
    })
    .join('');
}

export interface RecipientFieldRowProps {
  label: string;
  recipients: string[];
  inputValue: string;
  placeholder: string;
  invalid?: boolean;
  onInputChange: (val: string) => void;
  onCommit: (raw: string) => void;
  onRemove: (email: string) => void;
  trailing?: React.ReactNode;
}

export const RecipientFieldRow: React.FC<RecipientFieldRowProps> = ({
  label,
  recipients,
  inputValue,
  placeholder,
  invalid,
  onInputChange,
  onCommit,
  onRemove,
  trailing,
}) => (
  <div className="rounded-2xl bg-light-surface-container dark:bg-dark-surface-container px-4 py-2.5">
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant w-8 shrink-0">
        {label}
      </span>
      <div className="flex-1 flex flex-wrap items-center gap-1.5 min-w-[140px]">
        {recipients.map((email) => (
          <span
            key={email}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container"
          >
            {email}
            <button
              type="button"
              onClick={() => onRemove(email)}
              className="hover:text-red-500 cursor-pointer"
              aria-label={`Remove ${email}`}
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <input
          type="email"
          list="bansify-recent-contacts"
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ',' || e.key === ';' || e.key === 'Tab') && inputValue.trim()) {
              e.preventDefault();
              onCommit(inputValue);
            } else if (e.key === 'Backspace' && !inputValue && recipients.length > 0) {
              onRemove(recipients[recipients.length - 1]);
            }
          }}
          onBlur={() => onCommit(inputValue)}
          placeholder={placeholder}
          aria-invalid={invalid}
          className="flex-1 min-w-[120px] bg-transparent text-sm text-light-on-surface dark:text-dark-on-surface outline-none"
        />
      </div>
      {trailing}
    </div>
  </div>
);

export const ComposeFormatToolbar: React.FC<{
  showSignatureInsert: boolean;
  showPreview: boolean;
  onWrap: (before: string, after: string, fallbackText: string) => void;
  onInsertSignature: () => void;
  onTogglePreview: () => void;
}> = ({ showSignatureInsert, showPreview, onWrap, onInsertSignature, onTogglePreview }) => (
  <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-light-border/40 dark:border-dark-border/40">
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onWrap('**', '**', 'bold text')}
        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
        title="Bold"
        aria-label="Bold"
      >
        <Bold className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onWrap('*', '*', 'italic text')}
        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
        title="Italic"
        aria-label="Italic"
      >
        <Italic className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onWrap('\n- ', '', 'list item')}
        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
        title="Bullet list"
        aria-label="Bullet list"
      >
        <List className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onWrap('[', '](https://)', 'link text')}
        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
        title="Insert link"
        aria-label="Insert link"
      >
        <Link2 className="w-3.5 h-3.5" />
      </button>
    </div>
    <div className="flex items-center gap-1.5">
      {showSignatureInsert && (
        <button
          type="button"
          onClick={onInsertSignature}
          className="text-[11px] font-medium text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
        >
          Insert signature
        </button>
      )}
      <button
        type="button"
        onClick={onTogglePreview}
        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
        title={showPreview ? 'Back to editor' : 'Preview formatted email'}
        aria-label={showPreview ? 'Back to editor' : 'Preview formatted email'}
      >
        {showPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>
    </div>
  </div>
);
