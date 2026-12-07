import React, { useState } from 'react';
import { ArrowLeft, Trash2, Mail, Star, Printer, Forward, Reply, Send, Paperclip, Archive } from 'lucide-react';
import { useMail } from '../context/MailContext';
import { avatarPalette, ScallopBadge } from './RailBits';

// Email HTML is untrusted. We render it in an iframe with:
//   - sandbox without allow-scripts/allow-same-origin -> no scripts, no access to this app.
//   - a CSP that blocks scripts, objects and frames; only images/styles are allowed.
// This keeps malicious HTML away from the Mail session and cookies.
const EMAIL_CSP =
  "default-src 'none'; img-src https: data: cid:; style-src 'unsafe-inline'; font-src https: data:; media-src https: data:";

function buildSrcDoc(html: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${EMAIL_CSP}"><base target="_blank"><style>html,body{margin:0;padding:18px;background:#fff;color:#1C1B22;font-family:'Plus Jakarta Sans',system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:14px;line-height:1.65;word-wrap:break-word;}img{max-width:100%;height:auto;border-radius:12px;}</style></head><body>${html}</body></html>`;
}

export const EmailDetail: React.FC = () => {
  const {
    selectedEmail,
    isLoadingSelected,
    setSelectedEmailId,
    deleteEmails,
    archiveEmails,
    markAsRead,
    toggleStar,
    sendEmail,
    openCompose,
    currentFolder,
  } = useMail();

  const [replyBody, setReplyBody] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isReplyOpen, setIsReplyOpen] = useState(false);

  if (!selectedEmail) {
    return (
      <div className="flex-1 flex items-center justify-center h-full bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <p className="text-sm">Select a conversation to read</p>
      </div>
    );
  }

  const isTrash = currentFolder === 'trash';
  const replyTo = selectedEmail.folder === 'sent' ? selectedEmail.toRecipients : [selectedEmail.senderEmail];

  const handleSendReply = async () => {
    if (!replyBody.trim() || replyTo.length === 0) return;
    setIsSendingReply(true);
    const ok = await sendEmail({
      to: replyTo,
      cc: [],
      bcc: [],
      subject: /^re:/i.test(selectedEmail.subject) ? selectedEmail.subject : `Re: ${selectedEmail.subject}`,
      body: replyBody,
    });
    setIsSendingReply(false);
    if (ok) {
      setReplyBody('');
      setIsReplyOpen(false);
    }
  };

  const handleForward = () => {
    openCompose({
      subject: /^fwd:/i.test(selectedEmail.subject) ? selectedEmail.subject : `Fwd: ${selectedEmail.subject}`,
      body: `\n\n---------- Forwarded message ----------\nFrom: ${selectedEmail.senderEmail}\nSubject: ${selectedEmail.subject}\n\n${selectedEmail.bodyText}`,
    });
  };

  const handlePrint = () => window.print();

  const ts = new Date(selectedEmail.timestamp);
  const timeLabel = ts.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const dateLabel = ts.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  const paletteClass = avatarPalette(selectedEmail.senderEmail || selectedEmail.senderName || selectedEmail.id);

  return (
    <div className="flex-1 flex flex-col h-full bg-light-surface dark:bg-dark-surface overflow-hidden select-none">
      {/* Contextual Top Bar */}
      <header className="px-4 sm:px-5 pt-3 pb-2 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setSelectedEmailId(null)}
          className="relative inline-flex items-center justify-center w-11 h-11 text-light-on-surface dark:text-dark-on-surface hover:opacity-85 transition-opacity cursor-pointer"
          title="Back"
          aria-label="Back to conversations list"
        >
          <ScallopBadge className="absolute inset-0 w-full h-full text-light-surface-container dark:text-dark-surface-container" />
          <ArrowLeft className="relative z-10 w-5 h-5" strokeWidth={2} />
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => toggleStar(selectedEmail.id)}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors cursor-pointer"
            title={selectedEmail.isStarred ? 'Unstar' : 'Star'}
            aria-label={selectedEmail.isStarred ? 'Unstar' : 'Star'}
          >
            <Star
              className={`w-4 h-4 ${
                selectedEmail.isStarred
                  ? 'fill-amber-400 text-amber-500 dark:fill-card-peach dark:text-card-peach'
                  : ''
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => markAsRead([selectedEmail.id], false)}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors cursor-pointer"
            title="Mark unread"
            aria-label="Mark unread"
          >
            <Mail className="w-4 h-4" />
          </button>
          {currentFolder !== 'archive' && (
            <button
              type="button"
              onClick={() => archiveEmails([selectedEmail.id])}
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors cursor-pointer"
              title="Archive"
              aria-label="Archive"
            >
              <Archive className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handlePrint}
            className="hidden md:inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors cursor-pointer"
            title="Print"
            aria-label="Print"
          >
            <Printer className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => deleteEmails([selectedEmail.id])}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-rose-600 dark:text-card-rose hover:opacity-85 transition-opacity cursor-pointer"
            title={isTrash ? 'Delete forever' : 'Move to Trash'}
            aria-label={isTrash ? 'Delete forever' : 'Move to Trash'}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-5 pt-1 pb-5 flex flex-col gap-4 select-text">
        {/* Subject & Sender Card */}
        <section className="flex flex-col gap-3 shrink-0">
          <h1 className="text-[22px] leading-snug font-bold text-light-on-surface dark:text-dark-on-surface text-balance break-words">
            {selectedEmail.subject || '(no subject)'}
          </h1>

          <div className="rounded-[24px] bg-light-surface-container dark:bg-dark-surface-container p-3.5 flex items-center gap-3.5">
            <span
              className={`w-11 h-11 rounded-full ${paletteClass} flex items-center justify-center shrink-0 font-bold text-base`}
            >
              {(selectedEmail.senderName || '?').charAt(0).toUpperCase()}
            </span>
            <div className="flex-1 min-w-0 flex flex-col gap-0.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                  {selectedEmail.senderName}
                </span>
                <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0 tabular-nums">
                  {timeLabel}
                </span>
              </div>
              <span className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {selectedEmail.senderEmail} • To: {selectedEmail.toRecipients.join(', ') || '(none)'}
              </span>
              {selectedEmail.ccRecipients.length > 0 && (
                <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  Cc: {selectedEmail.ccRecipients.join(', ')}
                </span>
              )}
              <span className="text-xs font-semibold text-light-primary dark:text-card-mint tabular-nums">
                {dateLabel}
              </span>
            </div>
          </div>
        </section>

        {/* Readable Email Body Card */}
        <article className="rounded-[24px] bg-light-surface-bright text-light-on-surface overflow-hidden shadow-xs border border-light-outline-variant/50 dark:border-dark-outline-variant/40 flex-1 flex flex-col min-h-[240px]">
          {isLoadingSelected && !selectedEmail.bodyText && !selectedEmail.bodyHtml ? (
            <div className="animate-pulse space-y-3 p-5 sm:p-6" aria-busy="true" aria-label="Loading message">
              <div className="h-3.5 w-2/3 rounded-full bg-light-surface-container-high" />
              <div className="h-3 w-full rounded-full bg-light-surface-container" />
              <div className="h-3 w-11/12 rounded-full bg-light-surface-container" />
              <div className="h-3 w-3/4 rounded-full bg-light-surface-container" />
            </div>
          ) : selectedEmail.bodyHtml ? (
            <div className="flex min-h-[240px] flex-1 flex-col">
              <iframe
                title="Message body"
                sandbox="allow-popups allow-popups-to-escape-sandbox"
                srcDoc={buildSrcDoc(selectedEmail.bodyHtml)}
                className="w-full flex-1 border-0 bg-white"
                style={{ minHeight: '240px' }}
              />
            </div>
          ) : (
            <div className="whitespace-pre-wrap break-words p-5 sm:p-6 text-[14px] leading-relaxed text-light-on-surface select-text">
              {selectedEmail.bodyText || '(empty message)'}
            </div>
          )}
        </article>

        {selectedEmail.attachments.length > 0 && (
          <div className="shrink-0 rounded-[20px] bg-light-surface-container dark:bg-dark-surface-container p-3.5">
            <p className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant mb-2">
              {selectedEmail.attachments.length} attachment{selectedEmail.attachments.length > 1 ? 's' : ''}
            </p>
            <div className="flex flex-wrap gap-2">
              {selectedEmail.attachments.map((att, i) => (
                <div
                  key={`${att.name}-${i}`}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-light-surface-container-high dark:bg-dark-surface-container-high text-xs"
                >
                  <Paperclip className="w-3.5 h-3.5 text-light-primary dark:text-card-mint" />
                  <span className="font-medium text-light-on-surface dark:text-dark-on-surface truncate max-w-[200px]">
                    {att.name}
                  </span>
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono">
                    {att.size}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-light-outline dark:text-dark-outline">
              Attachment files are not stored yet. Only their names and sizes are shown.
            </p>
          </div>
        )}
      </div>

      {/* Bottom Reply / Forward Pill Bar */}
      <footer className="shrink-0 px-4 sm:px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {!isReplyOpen ? (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsReplyOpen(true)}
              disabled={replyTo.length === 0}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-card-mint text-on-card-mint font-semibold text-[14px] hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              <Reply className="w-4 h-4" strokeWidth={2} />
              <span>Reply</span>
            </button>

            <button
              type="button"
              onClick={handleForward}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-semibold text-[14px] hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors cursor-pointer"
            >
              <Forward className="w-4 h-4" strokeWidth={2} />
              <span>Forward</span>
            </button>
          </div>
        ) : (
          <div className="rounded-[24px] bg-light-surface-container dark:bg-dark-surface-container p-3.5 space-y-2.5">
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Reply to <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">{replyTo.join(', ')}</span>
            </p>
            <textarea
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              rows={4}
              autoFocus
              placeholder="Write your reply..."
              className="w-full p-3 rounded-2xl bg-light-surface-bright dark:bg-dark-surface-container-low text-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsReplyOpen(false)}
                className="px-4 py-2 text-xs font-semibold rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface hover:opacity-90 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendReply}
                disabled={isSendingReply || !replyBody.trim()}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-card-mint text-on-card-mint text-xs font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> {isSendingReply ? 'Sending…' : 'Send'}
              </button>
            </div>
          </div>
        )}
      </footer>
    </div>
  );
};
