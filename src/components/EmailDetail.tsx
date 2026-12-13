// =============================================================================
// Single-message reading view: sanitized HTML iframe, external-image privacy
// gate, authentication status, thread panel, inline/pop-out reply & forward.
// =============================================================================

import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  ChevronDown,
  ChevronUp,
  CornerUpLeft,
  Forward,
  Image as ImageIcon,
  Mail,
  Maximize2,
  Paperclip,
  ReplyAll,
  Send,
} from 'lucide-react';
import { useMail } from '../context/MailContext';
import {
  buildEmailSrcDoc,
  buildReplyRecipients,
  escapeHtmlParagraphs,
  estimateHtmlHeight,
  extractEmailAddress,
  formatQuoteBlock,
  htmlToReadableText,
  sanitizeEmailHtml,
} from '../lib/sanitizeHtml';
import { authuserSuffix, formatBytes, resolveInlineImages, skippedReasonText } from '../lib/attachments';
import { EmailDetailToolbar } from './EmailDetailToolbar';
import { EmailAuthBadge, EmailThreadPanel, printEmailMessage, RawHeadersModal } from './EmailDetailViews';

export const EmailDetail: React.FC = () => {
  const {
    selectedEmail,
    isLoadingSelected,
    setSelectedEmailId,
    stepSelectedEmail,
    canStepPrev,
    canStepNext,
    toggleStar,
    archiveEmails,
    moveToSpam,
    markNotSpam,
    restoreEmails,
    requestDeleteEmails,
    markAsRead,
    openCompose,
    sendEmail,
    theme,
    currentUser,
    userPreferences,
    blockSender,
    unblockSender,
  } = useMail();

  const [replyBody, setReplyBody] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isReplyOpen, setIsReplyOpen] = useState(false);
  const [replyAllMode, setReplyAllMode] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [extraHeight, setExtraHeight] = useState(0);
  const [allowExternalImages, setAllowExternalImages] = useState(false);
  const [showHeadersModal, setShowHeadersModal] = useState(false);

  useEffect(() => {
    setReplyBody('');
    setIsSendingReply(false);
    setIsReplyOpen(false);
    setReplyAllMode(false);
    setShowDetails(false);
    setExtraHeight(0);
    setAllowExternalImages(false);
    setShowHeadersModal(false);
  }, [selectedEmail?.id]);

  const sanitized = useMemo(() => {
    if (!selectedEmail?.bodyHtml) {
      return { html: '', hasBlockedImages: false, unsubscribeUrl: null };
    }
    const result = sanitizeEmailHtml(selectedEmail.bodyHtml, {
      blockExternalImages: userPreferences.blockExternalImages && !allowExternalImages,
    });
    return { ...result, html: resolveInlineImages(result.html, selectedEmail) };
  }, [selectedEmail, userPreferences.blockExternalImages, allowExternalImages]);

  if (!selectedEmail) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface dark:bg-dark-surface">
        <div className="w-20 h-20 rounded-full bg-light-surface-container dark:bg-dark-surface-container flex items-center justify-center mb-4">
          <Mail className="w-9 h-9 text-light-primary dark:text-dark-primary opacity-75" />
        </div>
        <h3 className="text-lg font-medium text-light-on-surface dark:text-dark-on-surface mb-1">Select a conversation</h3>
        <p className="text-sm max-w-xs opacity-75">Choose an email from your list to read it here.</p>
      </div>
    );
  }

  const senderAddr = extractEmailAddress(selectedEmail.senderEmail);
  const isSenderBlocked = userPreferences.blockedSenders.includes(senderAddr);
  const hasMultipleRecipients = buildReplyRecipients(selectedEmail, currentUser.email, true).cc.length > 0;
  const activeRecipients = buildReplyRecipients(selectedEmail, currentUser.email, replyAllMode);
  const replySubject = selectedEmail.subject.startsWith('Re:') ? selectedEmail.subject : `Re: ${selectedEmail.subject}`;
  const refChain = [selectedEmail.references, selectedEmail.messageId].filter(Boolean).join(' ').trim() || null;

  const handleSendReply = async () => {
    if (!replyBody.trim() || activeRecipients.to.length === 0) return;
    setIsSendingReply(true);
    const sig = userPreferences.signature ? `\n\n-- \n${userPreferences.signature}` : '';
    const fullText = `${replyBody.trim()}${sig}${formatQuoteBlock(selectedEmail)}`;
    const ok = await sendEmail({
      to: activeRecipients.to,
      cc: activeRecipients.cc,
      bcc: [],
      subject: replySubject,
      body: fullText,
      bodyHtml: escapeHtmlParagraphs(fullText),
      inReplyTo: selectedEmail.messageId || null,
      references: refChain,
      threadId: selectedEmail.threadId || null,
    });
    setIsSendingReply(false);
    if (ok) {
      setReplyBody('');
      setIsReplyOpen(false);
    }
  };

  const handlePopOutReply = (all: boolean) => {
    const rec = buildReplyRecipients(selectedEmail, currentUser.email, all);
    openCompose({
      to: rec.to,
      cc: rec.cc,
      subject: replySubject,
      body: replyBody ? `${replyBody}${formatQuoteBlock(selectedEmail)}` : formatQuoteBlock(selectedEmail),
      inReplyTo: selectedEmail.messageId || null,
      references: refChain,
      threadId: selectedEmail.threadId || null,
    });
    setIsReplyOpen(false);
  };

  const handleForward = () => {
    const fwdSubject = selectedEmail.subject.startsWith('Fwd:') ? selectedEmail.subject : `Fwd: ${selectedEmail.subject}`;
    const originalBody = selectedEmail.bodyText || (selectedEmail.bodyHtml ? htmlToReadableText(selectedEmail.bodyHtml) : '');
    const fwdBody = `\n\n---------- Forwarded message ---------\nFrom: ${selectedEmail.senderName} <${selectedEmail.senderEmail}>\nDate: ${new Date(selectedEmail.timestamp).toLocaleString()}\nSubject: ${selectedEmail.subject}\n\n${originalBody}`;
    openCompose({ to: [], subject: fwdSubject, body: fwdBody, threadId: selectedEmail.threadId || null });
  };

  const iframeHeight = estimateHtmlHeight(sanitized.html || selectedEmail.bodyHtml) + extraHeight;

  return (
    <div className="flex-1 flex flex-col h-full bg-light-surface dark:bg-dark-surface overflow-hidden">
      <EmailDetailToolbar
        email={selectedEmail}
        canStepPrev={canStepPrev}
        canStepNext={canStepNext}
        onStep={stepSelectedEmail}
        onBack={() => setSelectedEmailId(null)}
        onRestore={() => restoreEmails([selectedEmail.id])}
        onArchive={() => archiveEmails([selectedEmail.id])}
        onReportSpam={() => moveToSpam([selectedEmail.id])}
        onNotSpam={() => markNotSpam([selectedEmail.id])}
        onDelete={() => requestDeleteEmails([selectedEmail.id])}
        onMarkUnread={() => {
          markAsRead([selectedEmail.id], false);
          setSelectedEmailId(null);
        }}
        onOpenHeaders={() => setShowHeadersModal(true)}
        onPrint={() => printEmailMessage(selectedEmail)}
        onToggleStar={() => toggleStar(selectedEmail.id)}
      />

      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-5 pb-28 sm:pb-8">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <h1 className="text-[22px] sm:text-[26px] leading-tight font-normal text-light-on-surface dark:text-dark-on-surface">
            {selectedEmail.subject || '(No Subject)'}
          </h1>
          <div className="flex items-center gap-2 shrink-0">
            <EmailAuthBadge status={selectedEmail.authStatus} />
            <span className="px-2.5 py-0.5 rounded-md bg-light-surface-container dark:bg-dark-surface-container text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant capitalize">
              {selectedEmail.folder}
            </span>
          </div>
        </div>

        <EmailThreadPanel
          threadId={selectedEmail.threadId}
          currentEmailId={selectedEmail.id}
          onSelectMessage={setSelectedEmailId}
        />

        {/* Sender Header */}
        <div className="flex items-start gap-3 mb-5">
          <div className="w-10 h-10 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center text-sm font-semibold shrink-0">
            {selectedEmail.senderName.charAt(0).toUpperCase()}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-semibold text-sm text-light-on-surface dark:text-dark-on-surface truncate">
                  {selectedEmail.senderName}
                </span>
                <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant truncate hidden sm:inline">
                  &lt;{selectedEmail.senderEmail}&gt;
                </span>
              </div>
              <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                {selectedEmail.dateFormatted}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="flex items-center gap-1 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
              >
                <span className="truncate max-w-[240px]">
                  to {selectedEmail.toRecipients[0] === currentUser.email ? 'me' : selectedEmail.toRecipients[0] || 'me'}
                </span>
                {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {senderAddr && senderAddr !== extractEmailAddress(currentUser.email) && (
                <button
                  type="button"
                  onClick={() => void (isSenderBlocked ? unblockSender(senderAddr) : blockSender(senderAddr))}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                >
                  <Ban className="w-3 h-3" />
                  {isSenderBlocked ? 'Unblock sender' : 'Block sender'}
                </button>
              )}
            </div>

            {showDetails && (
              <div className="mt-3 p-3.5 rounded-2xl bg-light-surface-container dark:bg-dark-surface-container text-xs space-y-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <div><span className="font-semibold w-16 inline-block">From:</span> {selectedEmail.senderEmail}</div>
                {selectedEmail.replyTo && (
                  <div><span className="font-semibold w-16 inline-block">Reply-To:</span> {selectedEmail.replyTo}</div>
                )}
                <div><span className="font-semibold w-16 inline-block">To:</span> {selectedEmail.toRecipients.join(', ')}</div>
                {selectedEmail.ccRecipients.length > 0 && (
                  <div><span className="font-semibold w-16 inline-block">Cc:</span> {selectedEmail.ccRecipients.join(', ')}</div>
                )}
                <div><span className="font-semibold w-16 inline-block">Date:</span> {new Date(selectedEmail.timestamp).toLocaleString()}</div>
              </div>
            )}
          </div>
        </div>

        {sanitized.hasBlockedImages && !allowExternalImages && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container flex items-center justify-between gap-3 text-xs">
            <span className="inline-flex items-center gap-2 text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <ImageIcon className="w-4 h-4 shrink-0" />
              Remote images hidden to protect your privacy.
            </span>
            <button
              type="button"
              onClick={() => setAllowExternalImages(true)}
              className="font-semibold text-light-primary dark:text-dark-primary hover:underline shrink-0 cursor-pointer"
            >
              Show images
            </button>
          </div>
        )}

        {sanitized.unsubscribeUrl && (
          <div className="mb-4 px-4 py-2 rounded-xl border border-light-border/60 dark:border-dark-border/60 flex items-center justify-between gap-3 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span>This sender included an unsubscribe link.</span>
            <a
              href={sanitized.unsubscribeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-light-primary dark:text-dark-primary hover:underline shrink-0"
            >
              Unsubscribe
            </a>
          </div>
        )}

        {isLoadingSelected && !selectedEmail.bodyText && !selectedEmail.bodyHtml ? (
          <div className="space-y-3 animate-pulse py-4 max-w-2xl">
            <div className="h-3.5 w-3/4 rounded-full bg-light-surface-container dark:bg-dark-surface-container" />
            <div className="h-3.5 w-full rounded-full bg-light-surface-container dark:bg-dark-surface-container" />
            <div className="h-3.5 w-5/6 rounded-full bg-light-surface-container dark:bg-dark-surface-container" />
          </div>
        ) : sanitized.html ? (
          <div className="mb-6">
            <iframe
              title="Message body"
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              srcDoc={buildEmailSrcDoc(
                sanitized.html,
                theme === 'dark',
                userPreferences.blockExternalImages && !allowExternalImages
              )}
              className="w-full border-0 bg-transparent"
              style={{ height: `${iframeHeight}px` }}
            />
            {iframeHeight >= 400 && (
              <button
                type="button"
                onClick={() => setExtraHeight((h) => h + 600)}
                className="mt-1 text-xs font-medium text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                Show more space
              </button>
            )}
          </div>
        ) : (
          <div className="mb-8 text-[15px] leading-[1.65] text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap break-words font-normal max-w-3xl">
            {selectedEmail.bodyText || selectedEmail.snippet || '(Empty message)'}
          </div>
        )}

        {selectedEmail.attachments.length > 0 && (
          <div className="mb-8 pt-4 border-t border-light-border/60 dark:border-dark-border/60">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant mb-3 flex items-center gap-1.5">
              <Paperclip className="w-3.5 h-3.5" />
              {selectedEmail.attachments.length} attachment{selectedEmail.attachments.length > 1 ? 's' : ''}
            </h4>
            <div className="flex flex-wrap gap-2.5">
              {selectedEmail.attachments.map((att, idx) => {
                const downloadable = Boolean(att.id && att.key);
                return (
                  <div
                    key={att.id ?? idx}
                    className="flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border border-light-border dark:border-dark-border bg-light-surface-container/60 dark:bg-dark-surface-container/60 text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-light-on-surface dark:text-dark-on-surface truncate max-w-[200px]">
                        {att.name}
                      </p>
                      <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {formatBytes(att.size)} · {att.type}
                        {!downloadable && att.skippedReason ? ` · ${skippedReasonText(att.skippedReason)}` : ''}
                      </p>
                    </div>
                    {downloadable && (
                      <a
                        href={`/api/mail/messages/${encodeURIComponent(selectedEmail.id)}/attachments/${encodeURIComponent(att.id as string)}${authuserSuffix()}`}
                        className="shrink-0 text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline"
                        download={att.name}
                      >
                        Download
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {isReplyOpen ? (
          <div className="mt-6 rounded-[24px] border border-light-border dark:border-dark-border bg-light-surface-container/50 dark:bg-dark-surface-container/40 p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant min-w-0">
                <CornerUpLeft className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {replyAllMode ? 'Reply all to ' : 'Reply to '}
                  <strong className="text-light-on-surface dark:text-dark-on-surface">
                    {[...activeRecipients.to, ...activeRecipients.cc].join(', ')}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => handlePopOutReply(replyAllMode)}
                className="p-1.5 rounded-full hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
                title="Pop out reply"
                aria-label="Pop out reply"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder="Write your reply..."
              rows={4}
              autoFocus
              className="w-full bg-transparent text-sm text-light-on-surface dark:text-dark-on-surface outline-none resize-none placeholder:text-light-on-surface-variant/60 dark:placeholder:text-dark-on-surface-variant/60"
            />
            <div className="flex items-center justify-end gap-2 mt-3 pt-2 border-t border-light-border/40 dark:border-dark-border/40">
              <button
                type="button"
                onClick={() => setIsReplyOpen(false)}
                className="px-4 py-1.5 rounded-full text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSendReply()}
                disabled={isSendingReply || !replyBody.trim()}
                className="flex items-center gap-1.5 px-5 py-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:opacity-90 disabled:opacity-45 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {isSendingReply ? 'Sending...' : 'Send'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 mt-6">
            <button
              type="button"
              onClick={() => {
                setReplyAllMode(false);
                setIsReplyOpen(true);
              }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full border border-light-border dark:border-dark-border text-sm font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors cursor-pointer"
            >
              <CornerUpLeft className="w-4 h-4" />
              Reply
            </button>
            {hasMultipleRecipients && (
              <button
                type="button"
                onClick={() => {
                  setReplyAllMode(true);
                  setIsReplyOpen(true);
                }}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full border border-light-border dark:border-dark-border text-sm font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors cursor-pointer"
              >
                <ReplyAll className="w-4 h-4" />
                Reply all
              </button>
            )}
            <button
              type="button"
              onClick={handleForward}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full border border-light-border dark:border-dark-border text-sm font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors cursor-pointer"
            >
              <Forward className="w-4 h-4" />
              Forward
            </button>
          </div>
        )}
      </div>

      {showHeadersModal && (
        <RawHeadersModal email={selectedEmail} onClose={() => setShowHeadersModal(false)} />
      )}
    </div>
  );
};
