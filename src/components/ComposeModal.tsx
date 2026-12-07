import React, { useState, useEffect } from 'react';
import {
  X,
  Minus,
  Maximize2,
  Minimize2,
  Send,
  Trash2,
  ArrowLeft,
} from 'lucide-react';
import { useMail } from '../context/MailContext';
import { ScallopBadge } from './RailBits';

export const ComposeModal: React.FC = () => {
  const {
    composeState,
    closeCompose,
    minimizeCompose,
    maximizeCompose,
    setComposeData,
    sendEmail,
    saveDraft,
    discardCompose,
    currentUser,
    showToast,
  } = useMail();

  const [toInput, setToInput] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [ccInput, setCcInput] = useState('');
  const [bccInput, setBccInput] = useState('');
  const [isSending, setIsSending] = useState(false);

  const { data, isOpen, isMinimized, isMaximized } = composeState;

  // Auto-save draft on changes (every 2 seconds)
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      saveDraft(data);
    }, 2000);
    return () => clearTimeout(timer);
  }, [data, isOpen, saveDraft]);

  if (!isOpen) return null;

  const handleAddRecipient = (type: 'to' | 'cc' | 'bcc', value: string) => {
    const clean = value.trim().replace(/,/g, '');
    if (!clean) return;

    if (type === 'to') {
      if (!data.to.includes(clean)) {
        setComposeData({ ...data, to: [...data.to, clean] });
      }
      setToInput('');
    } else if (type === 'cc') {
      if (!data.cc.includes(clean)) {
        setComposeData({ ...data, cc: [...data.cc, clean] });
      }
      setCcInput('');
    } else if (type === 'bcc') {
      if (!data.bcc.includes(clean)) {
        setComposeData({ ...data, bcc: [...data.bcc, clean] });
      }
      setBccInput('');
    }
  };

  const handleRemoveRecipient = (type: 'to' | 'cc' | 'bcc', val: string) => {
    if (type === 'to') {
      setComposeData({ ...data, to: data.to.filter((t) => t !== val) });
    } else if (type === 'cc') {
      setComposeData({ ...data, cc: data.cc.filter((t) => t !== val) });
    } else if (type === 'bcc') {
      setComposeData({ ...data, bcc: data.bcc.filter((t) => t !== val) });
    }
  };

  const handleSend = async () => {
    const finalTo = [...data.to];
    if (toInput.trim() && !finalTo.includes(toInput.trim())) {
      finalTo.push(toInput.trim());
    }

    if (finalTo.length === 0) {
      showToast('Please specify at least one recipient.');
      return;
    }

    setIsSending(true);
    await sendEmail({
      ...data,
      to: finalTo,
    });
    setIsSending(false);
  };

  return (
    <div
      className={`fixed z-50 transition-all duration-200 shadow-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface flex flex-col inset-0 sm:inset-auto ${
        isMaximized
          ? 'sm:inset-6 sm:rounded-[24px] sm:overflow-hidden'
          : isMinimized
          ? 'sm:bottom-0 sm:right-20 sm:w-72 sm:h-12 sm:rounded-t-[20px] sm:overflow-hidden'
          : 'sm:bottom-0 sm:right-20 sm:w-[580px] sm:h-[540px] sm:rounded-t-[24px] sm:overflow-hidden'
      }`}
    >
      {/* Mobile Top Bar */}
      <div className="sm:hidden px-4 pt-3 pb-2 bg-light-surface dark:bg-dark-surface flex items-center justify-between select-none">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={closeCompose}
            className="relative w-11 h-11 flex items-center justify-center text-light-on-surface dark:text-dark-on-surface cursor-pointer"
            aria-label="Back"
          >
            <ScallopBadge className="absolute inset-0 w-full h-full text-light-surface-container dark:text-dark-surface-container" />
            <ArrowLeft className="relative z-10 w-5 h-5" />
          </button>
          <span className="text-lg font-bold text-light-on-surface dark:text-dark-on-surface">
            Compose
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={discardCompose}
            className="w-10 h-10 flex items-center justify-center rounded-full bg-light-surface-container dark:bg-dark-surface-container text-rose-600 dark:text-card-rose cursor-pointer"
            aria-label="Discard draft"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={isSending}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-card-mint text-on-card-mint font-semibold text-sm disabled:opacity-50 cursor-pointer"
            aria-label="Send email"
          >
            <Send className="w-4 h-4" />
            <span>{isSending ? 'Sending…' : 'Send'}</span>
          </button>
        </div>
      </div>

      {/* Desktop Dock Header */}
      <div
        className="hidden sm:flex h-12 px-4 bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant/50 dark:border-dark-outline-variant/40 items-center justify-between cursor-pointer select-none"
        onClick={isMinimized ? minimizeCompose : undefined}
      >
        <span className="text-xs font-bold text-light-on-surface dark:text-dark-on-surface truncate">
          {data.subject ? data.subject : 'New Message'}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              minimizeCompose();
            }}
            className="p-1.5 rounded-full hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
            aria-label="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              maximizeCompose();
            }}
            className="p-1.5 rounded-full hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
            aria-label={isMaximized ? 'Restore size' : 'Maximize'}
          >
            {isMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              closeCompose();
            }}
            className="p-1.5 rounded-full hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Compose Form Fields */}
      {(!isMinimized || window.innerWidth < 640) && (
        <div className="flex-1 flex flex-col overflow-hidden bg-light-surface dark:bg-dark-surface">
          {/* From indicator on Mobile */}
          <div className="sm:hidden flex items-center px-4 py-2.5 border-b border-light-outline-variant/40 dark:border-dark-outline-variant/30 text-xs">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant font-medium w-12">
              From
            </span>
            <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              {currentUser.email}
            </span>
          </div>

          {/* To field */}
          <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-light-outline-variant/40 dark:border-dark-outline-variant/30 min-h-[44px]">
            <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant w-12 sm:w-10">
              To
            </span>

            {data.to.map((recipient) => (
              <span
                key={recipient}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-card-blue text-on-card-blue text-xs font-semibold"
              >
                {recipient}
                <button
                  type="button"
                  onClick={() => handleRemoveRecipient('to', recipient)}
                  className="cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            <input
              type="email"
              value={toInput}
              onChange={(e) => setToInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  handleAddRecipient('to', toInput);
                }
              }}
              onBlur={() => handleAddRecipient('to', toInput)}
              placeholder={data.to.length === 0 ? 'Recipients' : ''}
              className="flex-1 min-w-[120px] bg-transparent text-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-outline dark:placeholder:text-dark-outline focus:outline-none"
            />

            <div className="flex items-center gap-2 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {!showCc && (
                <button
                  type="button"
                  onClick={() => setShowCc(true)}
                  className="hover:text-light-primary dark:hover:text-card-mint cursor-pointer"
                >
                  Cc
                </button>
              )}
              {!showBcc && (
                <button
                  type="button"
                  onClick={() => setShowBcc(true)}
                  className="hover:text-light-primary dark:hover:text-card-mint cursor-pointer"
                >
                  Bcc
                </button>
              )}
            </div>
          </div>

          {/* Cc field */}
          {showCc && (
            <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-light-outline-variant/40 dark:border-dark-outline-variant/30 min-h-[40px]">
              <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant w-12 sm:w-10">
                Cc
              </span>
              {data.cc.map((recipient) => (
                <span
                  key={recipient}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-card-purple text-on-card-purple text-xs font-semibold"
                >
                  {recipient}
                  <button type="button" onClick={() => handleRemoveRecipient('cc', recipient)}>
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <input
                type="email"
                value={ccInput}
                onChange={(e) => setCcInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleAddRecipient('cc', ccInput);
                  }
                }}
                onBlur={() => handleAddRecipient('cc', ccInput)}
                placeholder="Carbon copy"
                className="flex-1 min-w-[120px] bg-transparent text-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-outline dark:placeholder:text-dark-outline focus:outline-none"
              />
            </div>
          )}

          {/* Bcc field */}
          {showBcc && (
            <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-light-outline-variant/40 dark:border-dark-outline-variant/30 min-h-[40px]">
              <span className="text-xs font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant w-12 sm:w-10">
                Bcc
              </span>
              {data.bcc.map((recipient) => (
                <span
                  key={recipient}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-card-cyan text-on-card-cyan text-xs font-semibold"
                >
                  {recipient}
                  <button type="button" onClick={() => handleRemoveRecipient('bcc', recipient)}>
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <input
                type="email"
                value={bccInput}
                onChange={(e) => setBccInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleAddRecipient('bcc', bccInput);
                  }
                }}
                onBlur={() => handleAddRecipient('bcc', bccInput)}
                placeholder="Blind carbon copy"
                className="flex-1 min-w-[120px] bg-transparent text-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-outline dark:placeholder:text-dark-outline focus:outline-none"
              />
            </div>
          )}

          {/* Subject field */}
          <div className="px-4 py-2.5 border-b border-light-outline-variant/40 dark:border-dark-outline-variant/30">
            <input
              type="text"
              value={data.subject}
              onChange={(e) => setComposeData({ ...data, subject: e.target.value })}
              placeholder="Subject"
              className="w-full bg-transparent text-sm font-semibold text-light-on-surface dark:text-dark-on-surface placeholder:text-light-outline dark:placeholder:text-dark-outline focus:outline-none"
            />
          </div>

          {/* Body editor */}
          <div className="flex-1 p-4 overflow-y-auto">
            <textarea
              value={data.body}
              onChange={(e) => setComposeData({ ...data, body: e.target.value })}
              placeholder="Compose email"
              className="w-full h-full bg-transparent resize-none text-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-outline dark:placeholder:text-dark-outline focus:outline-none leading-relaxed"
            />
          </div>

          {/* Desktop Bottom Toolbar */}
          <div className="hidden sm:flex px-4 py-3 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/30 items-center justify-between bg-light-surface-container-low dark:bg-dark-surface-container-low">
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={isSending}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-card-mint text-on-card-mint text-xs font-bold hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSending ? 'Sending…' : 'Send'}</span>
            </button>

            <button
              type="button"
              onClick={discardCompose}
              className="w-9 h-9 rounded-full flex items-center justify-center bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-rose-600 dark:text-card-rose cursor-pointer"
              title="Discard draft"
              aria-label="Discard draft"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
