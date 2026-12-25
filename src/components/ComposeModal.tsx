// =============================================================================
// Full-height compose window (bottom-right sheet on desktop, fullscreen on mobile).
// =============================================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Maximize2, Minimize2, Paperclip, Send, Trash2, X } from 'lucide-react';
import { useMail } from '../context/MailContext';
import { mailApi } from '../services/mailApi';
import { formatBytes } from '../lib/attachments';
import type { EmailAttachment } from '../types/email';
import { collectRecentContacts, parseRecipientTokens } from '../lib/addressBook';
import { ComposeFormatToolbar, RecipientFieldRow, renderSimpleBodyHtml } from './ComposeFields';

export const ComposeModal: React.FC = () => {
  const {
    composeState,
    closeCompose,
    discardCompose,
    minimizeCompose,
    maximizeCompose,
    setComposeData,
    sendEmail,
    saveDraft,
    flushDraftNow,
    emails,
    currentUser,
    userPreferences,
    showToast,
  } = useMail();

  const [toInput, setToInput] = useState('');
  const [ccInput, setCcInput] = useState('');
  const [bccInput, setBccInput] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [recipientError, setRecipientError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [attachments, setAttachments] = useState<EmailAttachment[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevDraftIdRef = useRef<string | undefined>(composeState.data.id);
  useEffect(() => {
    if (!isOpen) { prevDraftIdRef.current = undefined; setAttachments([]); return; }
    if (composeState.data.id && prevDraftIdRef.current && composeState.data.id !== prevDraftIdRef.current) setAttachments([]);
    prevDraftIdRef.current = composeState.data.id;
  }, [isOpen, composeState.data.id]);

  const handlePickFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (file.size > 10 * 1024 * 1024) {
          showToast(`${file.name} is larger than 10 MB`);
          continue;
        }
        const { attachment } = await mailApi.uploadAttachment(file);
        setAttachments((prev) => [...prev, attachment]);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not upload that file.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveAttachment = async (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
    try {
      await mailApi.deleteAttachment(id);
    } catch {
      showToast('Could not remove that attachment.');
    }
  };

  const recentContacts = useMemo(
    () => collectRecentContacts(emails, currentUser.email),
    [emails, currentUser.email]
  );

  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (composeState.isOpen && !wasOpenRef.current) {
      setShowCc(composeState.data.cc.length > 0);
      setShowBcc(composeState.data.bcc.length > 0);
      setToInput('');
      setCcInput('');
      setBccInput('');
      setRecipientError(null);
      setShowPreview(false);
    }
    wasOpenRef.current = composeState.isOpen;
  }, [composeState.isOpen, composeState.data.cc.length, composeState.data.bcc.length]);

  useEffect(() => {
    if (!composeState.isOpen) return;
    const { to, cc, bcc, subject, body } = composeState.data;
    if (to.length === 0 && cc.length === 0 && bcc.length === 0 && !subject.trim() && !body.trim()) return;
    const timer = setTimeout(() => saveDraft(composeState.data), 2000);
    return () => clearTimeout(timer);
  }, [composeState.isOpen, composeState.data, saveDraft]);

  useEffect(() => {
    if (!composeState.isOpen) return;
    const { to, subject, body } = composeState.data;
    const isDirty = to.length > 0 || Boolean(subject.trim()) || Boolean(body.trim());
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [composeState.isOpen, composeState.data]);

  const { isOpen, isMinimized, isMaximized, data } = composeState;

  const commitRecipientTokens = (field: 'to' | 'cc' | 'bcc', raw: string): string[] | null => {
    const trimmed = raw.trim();
    if (!trimmed) return data[field];
    const { valid, invalid } = parseRecipientTokens(trimmed);
    if (invalid.length > 0) {
      setRecipientError(`Invalid email address: ${invalid[0]}`);
      return null;
    }
    setRecipientError(null);
    const merged = [...data[field]];
    for (const addr of valid) {
      if (!merged.includes(addr)) merged.push(addr);
    }
    setComposeData({ ...data, [field]: merged });
    if (field === 'to') setToInput('');
    if (field === 'cc') setCcInput('');
    if (field === 'bcc') setBccInput('');
    return merged;
  };

  const handleCloseAndFlush = async () => {
    const saved = await flushDraftNow(data);
    if (saved) closeCompose();
  };

  const handleRemoveRecipient = (field: 'to' | 'cc' | 'bcc', email: string) => {
    setComposeData({ ...data, [field]: data[field].filter((e) => e !== email) });
  };

  const applyWrap = (before: string, after: string, placeholderText: string) => {
    const el = bodyRef.current;
    const start = el ? el.selectionStart : data.body.length;
    const end = el ? el.selectionEnd : data.body.length;
    const selected = data.body.slice(start, end) || placeholderText;
    const next = data.body.slice(0, start) + before + selected + after + data.body.slice(end);
    setComposeData({ ...data, body: next });
    setTimeout(() => {
      if (bodyRef.current) {
        bodyRef.current.focus();
        bodyRef.current.setSelectionRange(start + before.length, start + before.length + selected.length);
      }
    }, 0);
  };

  const parsePending = (existing: string[], raw: string): string[] | null => {
    const trimmed = raw.trim();
    if (!trimmed) return existing;
    const { valid, invalid } = parseRecipientTokens(trimmed);
    if (invalid.length > 0) {
      setRecipientError(`Invalid email address: ${invalid[0]}`);
      return null;
    }
    const merged = [...existing];
    for (const addr of valid) {
      if (!merged.includes(addr)) merged.push(addr);
    }
    return merged;
  };

  const handleSend = async () => {
    const nextTo = parsePending(data.to, toInput);
    if (!nextTo) return;
    const nextCc = parsePending(data.cc, ccInput);
    if (!nextCc) return;
    const nextBcc = parsePending(data.bcc, bccInput);
    if (!nextBcc) return;

    if (nextTo.length === 0) {
      setRecipientError('Please add at least one valid recipient.');
      return;
    }

    setRecipientError(null);
    const updatedData = { ...data, to: nextTo, cc: nextCc, bcc: nextBcc };
    setComposeData(updatedData);
    setToInput('');
    setCcInput('');
    setBccInput('');

    const payload = {
      ...updatedData,
      bodyHtml: renderSimpleBodyHtml(updatedData.body),
      attachmentIds: attachments.map((item) => item.id).filter((id): id is string => Boolean(id)),
      attachments,
    };
    setIsSending(true);
    try {
      await sendEmail(payload);
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) return null;

  if (isMinimized) {
    return (
      <div className="fixed bottom-0 right-4 sm:right-8 z-50 w-72 bg-light-surface-container-high dark:bg-dark-surface-container-high rounded-t-2xl shadow-xl border border-b-0 border-light-border dark:border-dark-border flex items-center justify-between px-4 py-2.5">
        <button
          type="button"
          onClick={minimizeCompose}
          className="text-sm font-medium text-light-on-surface dark:text-dark-on-surface truncate flex-1 text-left cursor-pointer"
        >
          {data.subject || 'New message'}
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={minimizeCompose}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Restore compose"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCloseAndFlush}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Close compose"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={data.subject ? `Compose: ${data.subject}` : 'New message'}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !isSending) handleCloseAndFlush();
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isSending) {
          e.preventDefault();
          void handleSend();
        }
      }}
      className={`fixed z-50 bg-light-surface dark:bg-dark-surface flex flex-col overflow-hidden transition-all duration-200 ${
        isMaximized
          ? 'inset-0 sm:inset-6 sm:rounded-[28px] sm:shadow-2xl sm:border sm:border-light-border sm:dark:border-dark-border'
          : 'inset-0 sm:inset-auto sm:bottom-0 sm:right-8 sm:w-[560px] sm:h-[620px] sm:max-h-[85vh] sm:rounded-t-[24px] sm:shadow-2xl sm:border sm:border-b-0 sm:border-light-border sm:dark:border-dark-border'
      }`}
    >
      <datalist id="bansify-recent-contacts">
        {recentContacts.map((c) => (
          <option key={c.email} value={c.email}>
            {c.name ? `${c.name} <${c.email}>` : c.email}
          </option>
        ))}
      </datalist>

      <div className="px-4 sm:px-5 pt-4 pb-3 flex items-center justify-between shrink-0 bg-light-surface-container-high dark:bg-dark-surface-container-high">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCloseAndFlush}
            className="sm:hidden w-9 h-9 rounded-full flex items-center justify-center text-light-on-surface dark:text-dark-on-surface cursor-pointer"
            aria-label="Back"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-lg sm:text-base font-medium text-light-on-surface dark:text-dark-on-surface">
            {data.subject ? data.subject : 'New message'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={minimizeCompose}
            className="hidden sm:flex p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
            title="Minimize"
            aria-label="Minimize compose"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={maximizeCompose}
            className="hidden sm:flex p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
            title={isMaximized ? 'Default view' : 'Full screen'}
            aria-label="Toggle fullscreen compose"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleCloseAndFlush}
            className="hidden sm:flex p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
            title="Save and close"
            aria-label="Save and close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col px-4 py-3 gap-3 overflow-y-auto">
        {recipientError && (
          <div role="alert" className="px-3 py-2 rounded-xl bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-medium">
            {recipientError}
          </div>
        )}

        <RecipientFieldRow
          label="To"
          recipients={data.to}
          inputValue={toInput}
          placeholder={data.to.length === 0 ? 'Add recipients' : ''}
          invalid={Boolean(recipientError)}
          onInputChange={(val) => {
            setToInput(val);
            if (recipientError) setRecipientError(null);
          }}
          onCommit={(raw) => commitRecipientTokens('to', raw)}
          onRemove={(email) => handleRemoveRecipient('to', email)}
          trailing={
            <div className="flex items-center gap-1 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <button
                type="button"
                onClick={() => setShowCc((v) => !v)}
                className="px-2 py-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                {showCc ? 'Hide Cc' : 'Cc'}
              </button>
              <button
                type="button"
                onClick={() => setShowBcc((v) => !v)}
                className="px-2 py-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                {showBcc ? 'Hide Bcc' : 'Bcc'}
              </button>
            </div>
          }
        />

        {showCc && (
          <RecipientFieldRow
            label="Cc"
            recipients={data.cc}
            inputValue={ccInput}
            placeholder="Cc recipients"
            onInputChange={setCcInput}
            onCommit={(raw) => commitRecipientTokens('cc', raw)}
            onRemove={(email) => handleRemoveRecipient('cc', email)}
          />
        )}

        {showBcc && (
          <RecipientFieldRow
            label="Bcc"
            recipients={data.bcc}
            inputValue={bccInput}
            placeholder="Bcc recipients"
            onInputChange={setBccInput}
            onCommit={(raw) => commitRecipientTokens('bcc', raw)}
            onRemove={(email) => handleRemoveRecipient('bcc', email)}
          />
        )}

        <div className="rounded-2xl bg-light-surface-container dark:bg-dark-surface-container px-4 py-3">
          <input
            type="text"
            value={data.subject}
            onChange={(e) => setComposeData({ ...data, subject: e.target.value })}
            placeholder="Subject"
            className="w-full bg-transparent text-sm font-medium text-light-on-surface dark:text-dark-on-surface outline-none placeholder:text-light-on-surface-variant/60 dark:placeholder:text-dark-on-surface-variant/60"
          />
        </div>

        {(attachments.length > 0 || isUploading) && (
          <div className="flex flex-wrap gap-2">
            {attachments.map((item) => (
              <span
                key={item.id ?? item.name}
                className="inline-flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-[11px] text-light-on-surface dark:text-dark-on-surface"
              >
                <Paperclip className="w-3 h-3 opacity-70" />
                <span className="max-w-[180px] truncate">{item.name}</span>
                <span className="opacity-60">{formatBytes(item.size)}</span>
                <button
                  type="button"
                  onClick={() => item.id && void handleRemoveAttachment(item.id)}
                  className="p-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                  aria-label={`Remove ${item.name}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {isUploading && <span className="text-[11px] opacity-70 self-center">Uploading…</span>}
          </div>
        )}

        <div className="flex-1 min-h-[200px] rounded-2xl bg-light-surface-container dark:bg-dark-surface-container px-4 py-3 flex flex-col">
          <ComposeFormatToolbar
            showSignatureInsert={Boolean(userPreferences.signature && !data.body.includes(userPreferences.signature))}
            showPreview={showPreview}
            onWrap={applyWrap}
            onInsertSignature={() =>
              setComposeData({
                ...data,
                body: `${data.body}${data.body.trim() ? '\n\n' : ''}-- \n${userPreferences.signature}`,
              })
            }
            onTogglePreview={() => {
              if (!data.body.trim() && !showPreview) {
                showToast('Write a message to preview it');
                return;
              }
              setShowPreview((v) => !v);
            }}
          />

          <textarea
            ref={bodyRef}
            value={data.body}
            onChange={(e) => setComposeData({ ...data, body: e.target.value })}
            placeholder="Compose email"
            className={`w-full flex-1 bg-transparent text-sm leading-relaxed text-light-on-surface dark:text-dark-on-surface outline-none resize-none placeholder:text-light-on-surface-variant/60 dark:placeholder:text-dark-on-surface-variant/60 ${
              showPreview ? 'hidden' : ''
            }`}
          />
          {showPreview && (
            <div
              className="w-full flex-1 text-sm leading-relaxed text-light-on-surface dark:text-dark-on-surface overflow-y-auto space-y-2"
              dangerouslySetInnerHTML={{ __html: renderSimpleBodyHtml(data.body) }}
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1 shrink-0">
          <button
            type="button"
            onClick={discardCompose}
            className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-rose-600 dark:text-card-rose text-xs font-semibold transition-colors cursor-pointer"
            title="Discard draft"
            aria-label="Discard draft"
          >
            <Trash2 className="w-4 h-4" />
            <span>Discard</span>
          </button>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => void handlePickFiles(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-xs font-semibold text-light-on-surface dark:text-dark-on-surface transition-colors disabled:opacity-50 cursor-pointer"
              aria-label="Attach files"
              title="Attach files"
            >
              <Paperclip className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={isSending}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-card-mint text-on-card-mint text-sm font-bold hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer shadow-sm"
            aria-label="Send email"
          >
            <Send className="w-4 h-4" />
            <span>{isSending ? 'Sending…' : 'Send message'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
