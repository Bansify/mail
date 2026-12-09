import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Trash2,
  Mail,
  Star,
  Printer,
  Forward,
  Reply,
  ReplyAll,
  Send,
  Paperclip,
  Archive,
  Inbox,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Maximize2,
} from 'lucide-react';
import { useMail } from '../context/MailContext';
import { avatarPalette, ScallopBadge } from './RailBits';

// Email HTML is untrusted. We render it in an iframe with:
//   - sandbox without allow-scripts/allow-same-origin -> no scripts, no access to this app.
//   - a CSP that blocks scripts, objects and frames; only images/styles are allowed.
const EMAIL_CSP =
  "default-src 'none'; img-src https: data: cid:; style-src 'unsafe-inline'; font-src https: data:; media-src https: data:";

function buildSrcDoc(html: string, isDark: boolean): string {
  const bg = isDark ? '#121118' : '#F7F5FA';
  const fg = isDark ? '#E6E3EE' : '#1C1B22';
  const link = isDark ? '#C2C0FF' : '#4B46C8';
  const quoteBorder = isDark ? '#464452' : '#D0CCD9';
  const quoteFg = isDark ? '#C7C4D3' : '#53515E';

  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${EMAIL_CSP}"><base target="_blank"><style>html,body{margin:0;padding:4px 16px 4px 16px;background:${bg};color:${fg};font-family:'Plus Jakarta Sans',system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.62;word-wrap:break-word;overflow-x:auto;}body>*:first-child{margin-top:0!important;}body>*:last-child{margin-bottom:0!important;}p{margin:0 0 10px 0;}p:last-child{margin-bottom:0;}a{color:${link};text-decoration:underline;}img{max-width:100%;height:auto;border-radius:8px;}table{max-width:100%;border-collapse:collapse;}blockquote{margin:8px 0;padding-left:12px;border-left:3px solid ${quoteBorder};color:${quoteFg};}</style></head><body>${html}</body></html>`;
}

// Tight visual-line estimator that strips <head>/<style> and collapses nested
// block tags so short emails never get extra blank padding underneath.
function estimateHtmlHeight(html: string, fallbackText: string): number {
  const withoutMeta = html
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const imgCount = (withoutMeta.match(/<img\b/gi) || []).length;

  const visualText = (
    withoutMeta
      .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/blockquote|\/pre)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim() || fallbackText.trim()
  );

  if (!visualText && imgCount === 0) return 52;

  const paragraphs = visualText ? visualText.split('\n') : [];
  let visualLines = 0;
  for (const line of paragraphs) {
    const len = line.trim().length;
    visualLines += len === 0 ? 1 : Math.ceil(len / 54);
  }

  return Math.min(4800, Math.max(48, visualLines * 25 + imgCount * 180 + 20));
}

export const EmailDetail: React.FC = () => {
  const {
    selectedEmail,
    isLoadingSelected,
    setSelectedEmailId,
    deleteEmails,
    archiveEmails,
    restoreEmails,
    markAsRead,
    toggleStar,
    sendEmail,
    openCompose,
    currentFolder,
    currentUser,
    theme,
  } = useMail();

  const [replyBody, setReplyBody] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isReplyOpen, setIsReplyOpen] = useState(false);
  const [replyAllMode, setReplyAllMode] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [extraHeight, setExtraHeight] = useState(0);

  const isDark = theme === 'dark';

  const baseIframeHeight = useMemo(() => {
    if (!selectedEmail?.bodyHtml) return 52;
    return estimateHtmlHeight(selectedEmail.bodyHtml, selectedEmail.bodyText || '');
  }, [selectedEmail?.bodyHtml, selectedEmail?.bodyText]);

  if (!selectedEmail) {
    return (
      <div className="flex-1 flex items-center justify-center h-full bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <p className="text-sm">Select a conversation to read</p>
      </div>
    );
  }

  const isTrash = currentFolder === 'trash';
  const isArchive = currentFolder === 'archive';
  const canRestoreToInbox = isTrash || isArchive;
  const primaryReplyTo = selectedEmail.folder === 'sent' ? selectedEmail.toRecipients : [selectedEmail.senderEmail];

  const allRecipients = Array.from(
    new Set(
      [selectedEmail.senderEmail, ...selectedEmail.toRecipients, ...selectedEmail.ccRecipients].filter(
        (addr) => addr && addr.toLowerCase() !== currentUser.email.toLowerCase()
      )
    )
  );
  const hasMultipleRecipients = allRecipients.length > 1;
  const activeReplyTargets = replyAllMode && hasMultipleRecipients ? allRecipients : primaryReplyTo;
  const replySubject = /^re:/i.test(selectedEmail.subject) ? selectedEmail.subject : `Re: ${selectedEmail.subject}`;

  const handleSendReply = async () => {
    if (!replyBody.trim() || activeReplyTargets.length === 0) return;
    setIsSendingReply(true);
    const ok = await sendEmail({
      to: activeReplyTargets,
      cc: [],
      bcc: [],
      subject: replySubject,
      body: replyBody,
    });
    setIsSendingReply(false);
    if (ok) {
      setReplyBody('');
      setIsReplyOpen(false);
    }
  };

  const handlePopOutReply = () => {
    openCompose({ to: activeReplyTargets, subject: replySubject, body: replyBody });
    setIsReplyOpen(false);
  };

  const handleForward = () => {
    openCompose({
      subject: /^fwd:/i.test(selectedEmail.subject) ? selectedEmail.subject : `Fwd: ${selectedEmail.subject}`,
      body: `\n\n---------- Forwarded message ----------\nFrom: ${selectedEmail.senderEmail}\nSubject: ${selectedEmail.subject}\n\n${selectedEmail.bodyText}`,
    });
  };

  const ts = new Date(selectedEmail.timestamp);
  const timeLabel = ts.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const shortDateLabel = ts.toLocaleDateString([], { day: 'numeric', month: 'short' });
  const fullDateLabel = ts.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  const paletteClass = avatarPalette(selectedEmail.senderEmail || selectedEmail.senderName || selectedEmail.id);

  const recipientSummary =
    selectedEmail.toRecipients.length === 0
      ? 'me'
      : selectedEmail.toRecipients
          .map((r) => (r.toLowerCase() === currentUser.email.toLowerCase() ? 'me' : r.split('@')[0]))
          .join(', ');

  return (
    <div className="flex-1 h-full w-full overflow-y-auto overscroll-contain no-scrollbar bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface select-none">
      {/* Top Action Bar (Gmail Android layout with Bansify styling) */}
      <header className="px-3.5 sm:px-5 pt-3 pb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSelectedEmailId(null)}
          className="relative inline-flex items-center justify-center w-11 h-11 shrink-0 text-light-on-surface dark:text-dark-on-surface hover:opacity-90 active:scale-95 transition-all cursor-pointer"
          title="Back"
          aria-label="Back to conversations list"
        >
          <ScallopBadge className="absolute inset-0 w-full h-full text-light-surface-container dark:text-dark-surface-container" />
          <ArrowLeft className="relative z-10 w-5 h-5" strokeWidth={2.1} />
        </button>

        <div className="flex items-center gap-1.5">
          {canRestoreToInbox && (
            <button
              type="button"
              onClick={() => restoreEmails([selectedEmail.id])}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-full bg-card-mint text-on-card-mint text-xs font-bold hover:opacity-95 active:scale-95 transition-all cursor-pointer"
              title="Move to Inbox"
              aria-label="Move to Inbox"
            >
              <Inbox className="w-4 h-4" strokeWidth={2.1} />
              <span>Move to Inbox</span>
            </button>
          )}

          {!isArchive && !isTrash && (
            <button
              type="button"
              onClick={() => archiveEmails([selectedEmail.id])}
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant/80 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface active:scale-95 transition-all cursor-pointer"
              title="Archive"
              aria-label="Archive"
            >
              <Archive className="w-[18px] h-[18px]" strokeWidth={2} />
            </button>
          )}

          <button
            type="button"
            onClick={() => deleteEmails([selectedEmail.id])}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant/80 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-rose-600 dark:hover:text-card-rose active:scale-95 transition-all cursor-pointer"
            title={isTrash ? 'Delete forever' : 'Move to Trash'}
            aria-label={isTrash ? 'Delete forever' : 'Move to Trash'}
          >
            <Trash2 className="w-[18px] h-[18px]" strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={() => {
              markAsRead([selectedEmail.id], false);
              setSelectedEmailId(null);
            }}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant/80 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface active:scale-95 transition-all cursor-pointer"
            title="Mark unread"
            aria-label="Mark unread"
          >
            <Mail className="w-[18px] h-[18px]" strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant/80 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface active:scale-95 transition-all cursor-pointer"
            title="Print"
            aria-label="Print"
          >
            <Printer className="w-[18px] h-[18px]" strokeWidth={2} />
          </button>
        </div>
      </header>

      {/* Gmail Android-style Subject Row (Subject + Folder Tag on left, Star on right) */}
      <section className="px-4 sm:px-5 pt-2 pb-3 flex items-start justify-between gap-3 select-text">
        <div className="min-w-0 flex-1">
          <h1 className="text-[21px] sm:text-[23px] leading-snug font-bold text-light-on-surface dark:text-dark-on-surface break-words inline">
            {selectedEmail.subject || '(no subject)'}
          </h1>
          <span className="inline-block align-middle ml-2 px-2 py-0.5 rounded-md bg-light-surface-container-high dark:bg-dark-surface-container-high text-[11px] font-semibold capitalize text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {selectedEmail.folder}
          </span>
        </div>

        <button
          type="button"
          onClick={() => toggleStar(selectedEmail.id)}
          className="shrink-0 p-2 -mr-1.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors cursor-pointer"
          title={selectedEmail.isStarred ? 'Unstar' : 'Star'}
          aria-label={selectedEmail.isStarred ? 'Unstar' : 'Star'}
        >
          <Star
            className={`w-5 h-5 ${
              selectedEmail.isStarred
                ? 'fill-amber-400 text-amber-500 dark:fill-card-peach dark:text-card-peach'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
            }`}
            strokeWidth={2}
          />
        </button>
      </section>

      {/* Gmail Android-style Sender Row (Avatar, Sender + Date, 'to me ▾', Quick Reply & Forward icons) */}
      <section className="px-4 sm:px-5 pb-3 select-text">
        <div className="flex items-center gap-3">
          <span
            className={`w-10 h-10 rounded-full ${paletteClass} flex items-center justify-center shrink-0 font-bold text-[15px]`}
          >
            {(selectedEmail.senderName || '?').charAt(0).toUpperCase()}
          </span>

          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                {selectedEmail.senderName || selectedEmail.senderEmail}
              </span>
              <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0 tabular-nums">
                {shortDateLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className="inline-flex items-center gap-1 text-left text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer max-w-full"
              aria-expanded={showDetails}
            >
              <span className="truncate">to {recipientSummary}</span>
              {showDetails ? (
                <ChevronUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setReplyAllMode(false);
                setIsReplyOpen(true);
              }}
              disabled={primaryReplyTo.length === 0}
              title="Reply"
              aria-label="Quick reply"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface disabled:opacity-40 cursor-pointer"
            >
              <Reply className="w-[18px] h-[18px]" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={handleForward}
              title="Forward"
              aria-label="Quick forward"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
            >
              <Forward className="w-[18px] h-[18px]" strokeWidth={2} />
            </button>
          </div>
        </div>

        {showDetails && (
          <div className="mt-2.5 rounded-2xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant/70 p-3.5 text-xs space-y-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <div className="flex gap-2">
              <span className="w-14 shrink-0 font-medium">From</span>
              <span className="text-light-on-surface dark:text-dark-on-surface break-all">
                {selectedEmail.senderName} • {selectedEmail.senderEmail}
              </span>
            </div>
            <div className="flex gap-2">
              <span className="w-14 shrink-0 font-medium">To</span>
              <span className="text-light-on-surface dark:text-dark-on-surface break-all">
                {selectedEmail.toRecipients.join(', ') || '(none)'}
              </span>
            </div>
            {selectedEmail.ccRecipients.length > 0 && (
              <div className="flex gap-2">
                <span className="w-14 shrink-0 font-medium">Cc</span>
                <span className="text-light-on-surface dark:text-dark-on-surface break-all">
                  {selectedEmail.ccRecipients.join(', ')}
                </span>
              </div>
            )}
            <div className="flex gap-2">
              <span className="w-14 shrink-0 font-medium">Date</span>
              <span className="text-light-on-surface dark:text-dark-on-surface">
                {fullDateLabel}, {timeLabel}
              </span>
            </div>
            <div className="flex items-center gap-2 pt-1 text-emerald-700 dark:text-card-mint">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="font-medium">Standard encryption (TLS)</span>
            </div>
          </div>
        )}
      </section>

      {/* Email Body — Adaptive Light/Dark Theme, Edge-to-Edge, Zero Extra Bottom Padding */}
      <article className="w-full px-0 select-text">
        {isLoadingSelected && !selectedEmail.bodyText && !selectedEmail.bodyHtml ? (
          <div
            className="animate-pulse space-y-2.5 px-4 py-3"
            aria-busy="true"
            aria-label="Loading message"
          >
            <div className="h-3.5 w-2/3 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high" />
            <div className="h-3 w-full rounded-full bg-light-surface-container dark:bg-dark-surface-container" />
            <div className="h-3 w-3/4 rounded-full bg-light-surface-container dark:bg-dark-surface-container" />
          </div>
        ) : selectedEmail.bodyHtml ? (
          <div className="w-full">
            <iframe
              title="Message body"
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              srcDoc={buildSrcDoc(selectedEmail.bodyHtml, isDark)}
              className="w-full block border-0 bg-light-surface dark:bg-dark-surface"
              style={{ height: `${baseIframeHeight + extraHeight}px`, minHeight: '48px' }}
            />
            {baseIframeHeight >= 600 && (
              <div className="flex justify-end px-4 pt-1">
                <button
                  type="button"
                  onClick={() => setExtraHeight((h) => h + 600)}
                  className="text-[11px] font-semibold text-light-primary dark:text-card-mint hover:underline cursor-pointer"
                >
                  Show more height (+600px)
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="whitespace-pre-wrap break-words px-4 sm:px-5 py-1 text-[15px] leading-[1.65] text-light-on-surface dark:text-dark-on-surface select-text">
            {selectedEmail.bodyText || '(empty message)'}
          </div>
        )}
      </article>

      {/* Attachments (if any) */}
      {selectedEmail.attachments.length > 0 && (
        <div className="px-4 sm:px-5 pt-3">
          <div className="rounded-[20px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/50 p-3.5">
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
        </div>
      )}

      {/* Gmail Android-style Bottom Reply / Reply All / Forward Pill Bar */}
      <footer className="px-4 sm:px-5 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        {!isReplyOpen ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setReplyAllMode(false);
                setIsReplyOpen(true);
              }}
              disabled={primaryReplyTo.length === 0}
              className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-card-mint text-on-card-mint font-semibold text-[14px] hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              <Reply className="w-4 h-4" strokeWidth={2} />
              <span>Reply</span>
            </button>

            {hasMultipleRecipients && (
              <button
                type="button"
                onClick={() => {
                  setReplyAllMode(true);
                  setIsReplyOpen(true);
                }}
                className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-semibold text-[14px] hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors cursor-pointer"
              >
                <ReplyAll className="w-4 h-4" strokeWidth={2} />
                <span>Reply all</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleForward}
              className="flex-1 min-w-[110px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-semibold text-[14px] hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors cursor-pointer"
            >
              <Forward className="w-4 h-4" strokeWidth={2} />
              <span>Forward</span>
            </button>
          </div>
        ) : (
          <div className="rounded-[24px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {replyAllMode ? 'Reply all to ' : 'Reply to '}
                <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                  {activeReplyTargets.join(', ')}
                </span>
              </p>
              <button
                type="button"
                onClick={handlePopOutReply}
                title="Open in full composer"
                aria-label="Open in full composer"
                className="p-1.5 rounded-full hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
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
                onClick={() => void handleSendReply()}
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
