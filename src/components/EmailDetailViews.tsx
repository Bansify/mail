// =============================================================================
// Sub-components & helpers for EmailDetail: authentication status badge,
// expandable conversation thread panel, raw header modal & printable view.
// =============================================================================

import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import type { EmailMessage } from '../types/email';
import { mailApi } from '../services/mailApi';
import { toEmailMessage } from '../context/mailHelpers';
import { sanitizeEmailHtml } from '../lib/sanitizeHtml';

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function printEmailMessage(email: EmailMessage): void {
  const safeBody = email.bodyHtml
    ? sanitizeEmailHtml(email.bodyHtml, { blockExternalImages: false }).html
    : `<pre style="white-space:pre-wrap;font-family:sans-serif;">${escapeHtmlText(email.bodyText || '')}</pre>`;
  const win = window.open('', '_blank');
  if (win) win.opener = null;
  if (!win) {
    window.print();
    return;
  }
  const toLine = email.toRecipients.join(', ') || 'Undisclosed';
  const ccLine = email.ccRecipients.length > 0 ? `<p><strong>Cc:</strong> ${escapeHtmlText(email.ccRecipients.join(', '))}</p>` : '';
  win.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtmlText(email.subject || '(No subject)')}</title>` +
      `<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#111;line-height:1.5;}` +
      `header{border-bottom:1px solid #ddd;padding-bottom:12px;margin-bottom:16px;}h1{font-size:20px;margin:0 0 8px;}p{margin:4px 0;font-size:13px;color:#333;}</style>` +
      `</head><body><header><h1>${escapeHtmlText(email.subject || '(No subject)')}</h1>` +
      `<p><strong>From:</strong> ${escapeHtmlText(email.senderName)} &lt;${escapeHtmlText(email.senderEmail)}&gt;</p>` +
      `<p><strong>To:</strong> ${escapeHtmlText(toLine)}</p>${ccLine}` +
      `<p><strong>Date:</strong> ${escapeHtmlText(new Date(email.timestamp).toLocaleString())}</p></header>` +
      `<main>${safeBody}</main></body></html>`
  );
  win.document.close();
  win.focus();
  win.print();
}

export const EmailAuthBadge: React.FC<{ status?: EmailMessage['authStatus'] }> = ({ status }) => {
  if (!status || status === 'unknown') return null;
  if (status === 'pass') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
        title="Sender authentication (SPF/DKIM/DMARC) passed"
      >
        <ShieldCheck className="w-3 h-3" />
        Verified
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-800 dark:text-amber-300"
      title={status === 'fail' ? 'Sender authentication failed; treat links with caution' : 'Partial sender authentication'}
    >
      <ShieldAlert className="w-3 h-3" />
      {status === 'fail' ? 'Unverified sender' : 'Partial auth'}
    </span>
  );
};

export const EmailThreadPanel: React.FC<{
  threadId: string | null | undefined;
  currentEmailId: string;
  onSelectMessage: (id: string) => void;
}> = ({ threadId, currentEmailId, onSelectMessage }) => {
  const [messages, setMessages] = useState<EmailMessage[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [loadedThreadId, setLoadedThreadId] = useState<string | null>(null);

  useEffect(() => {
    setMessages([]);
    setExpanded(false);
    setLoadedThreadId(null);
    if (!threadId) return;
    let cancelled = false;
    mailApi
      .getThread(threadId)
      .then((res) => {
        if (!cancelled) {
          setMessages(res.messages.map(toEmailMessage));
          setLoadedThreadId(threadId);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadedThreadId(threadId);
      });
    return () => {
      cancelled = true;
    };
  }, [threadId, currentEmailId]);

  const otherMessages = messages.filter((m) => m.id !== currentEmailId);
  if (!threadId || loadedThreadId !== threadId || otherMessages.length === 0) return null;

  return (
    <div className="mb-5 rounded-2xl border border-light-border/60 dark:border-dark-border/60 bg-light-surface-container/50 dark:bg-dark-surface-container/40 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors cursor-pointer"
      >
        <span>
          {messages.length} messages in conversation ({otherMessages.length} earlier or related)
        </span>
        {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
      </button>
      {expanded && (
        <div className="divide-y divide-light-border/40 dark:divide-dark-border/40 border-t border-light-border/40 dark:border-dark-border/40">
          {messages.map((item) => {
            const isCurrent = item.id === currentEmailId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectMessage(item.id)}
                className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-light-primary/10 dark:bg-dark-primary/10 font-semibold text-light-on-surface dark:text-dark-on-surface'
                    : 'hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                <span className="truncate">
                  {item.senderName} - {item.snippet || item.subject || '(No preview)'}
                </span>
                <span className="shrink-0 tabular-nums opacity-75">{item.dateFormatted}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const RawHeadersModal: React.FC<{
  email: EmailMessage;
  onClose: () => void;
}> = ({ email, onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rows: Array<[string, string]> = [
    ['Message-ID', email.messageId || 'N/A'],
    ['Thread-ID', email.threadId || 'N/A'],
    ['In-Reply-To', email.inReplyTo || 'N/A'],
    ['References', email.references || 'N/A'],
    ['From', `${email.senderName} <${email.senderEmail}>`],
    ['Reply-To', email.replyTo || 'N/A'],
    ['To', email.toRecipients.join(', ') || 'N/A'],
    ['Cc', email.ccRecipients.join(', ') || 'N/A'],
    ['Folder', email.folder],
    ['Authentication', email.authStatus || 'unknown'],
    ['Date (UTC)', email.timestamp],
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Message headers"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border shadow-xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-light-border/60 dark:border-dark-border/60">
          <h3 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
            Message headers &amp; metadata
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
            aria-label="Close headers"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <dl className="mt-3 space-y-2 text-xs max-h-[60vh] overflow-y-auto font-mono">
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[120px_1fr] gap-2">
              <dt className="text-light-on-surface-variant dark:text-dark-on-surface-variant font-semibold">{label}</dt>
              <dd className="text-light-on-surface dark:text-dark-on-surface break-all select-all">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
};
