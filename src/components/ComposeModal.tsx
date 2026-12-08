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
import { ScallopBadge, ScallopWatermark, StarburstEmblem } from './RailBits';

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

  // Automatically reveal Cc / Bcc rows if a reopened draft already has recipients there.
  useEffect(() => {
    if (!isOpen) return;
    if (data.cc.length > 0) setShowCc(true);
    if (data.bcc.length > 0) setShowBcc(true);
  }, [isOpen, data.cc.length, data.bcc.length]);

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
    const cleanTo = toInput.trim().replace(/,/g, '');
    if (cleanTo && !finalTo.includes(cleanTo)) {
      finalTo.push(cleanTo);
    }

    const finalCc = [...data.cc];
    const cleanCc = ccInput.trim().replace(/,/g, '');
    if (cleanCc && !finalCc.includes(cleanCc)) {
      finalCc.push(cleanCc);
    }

    const finalBcc = [...data.bcc];
    const cleanBcc = bccInput.trim().replace(/,/g, '');
    if (cleanBcc && !finalBcc.includes(cleanBcc)) {
      finalBcc.push(cleanBcc);
    }

    if (finalTo.length === 0) {
      showToast('Please specify at least one recipient.');
      return;
    }

    setToInput('');
    setCcInput('');
    setBccInput('');
    setIsSending(true);
    await sendEmail({
      ...data,
      to: finalTo,
      cc: finalCc,
      bcc: finalBcc,
    });
    setIsSending(false);
  };

  return (
    <div
      className={`fixed z-50 transition-all duration-200 shadow-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface flex flex-col inset-0 sm:inset-auto ${
        isMaximized
          ? 'sm:inset-5 sm:rounded-[28px] sm:overflow-hidden'
          : isMinimized
          ? 'sm:bottom-0 sm:right-20 sm:w-80 sm:h-13 sm:rounded-t-[22px] sm:overflow-hidden'
          : 'sm:bottom-0 sm:right-20 sm:w-[600px] sm:h-[580px] sm:rounded-t-[28px] sm:overflow-hidden'
      }`}
    >
      <ScallopWatermark className="-top-10 -right-10 w-44 h-44 pointer-events-none" />

      {/* Expressive Mobile Top Bar (12-scallop Back + Pill Header + Discard) */}
      <div className="relative z-10 sm:hidden px-3.5 pt-3 pb-2 flex items-center gap-2.5 select-none shrink-0">
        <button
          type="button"
          onClick={closeCompose}
          className="relative w-12 h-12 shrink-0 flex items-center justify-center text-light-on-surface dark:text-dark-on-surface hover:opacity-90 cursor-pointer"
          aria-label="Back"
        >
          <ScallopBadge className="absolute inset-0 w-full h-full text-light-surface-container dark:text-dark-surface-container" />
          <ArrowLeft className="relative z-10 w-5 h-5" strokeWidth={2.1} />
        </button>

        <div className="flex-1 min-w-0 h-12 px-4 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2 overflow-hidden">
          <div className="min-w-0">
            <span className="block text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
              {data.subject ? data.subject : 'Compose'}
            </span>
          </div>
          <StarburstEmblem className="w-7 h-7 text-light-surface-container-high dark:text-dark-surface-container-high opacity-85 shrink-0" />
        </div>

        <button
          type="button"
          onClick={discardCompose}
          className="w-11 h-11 shrink-0 rounded-full bg-rose-500/10 dark:bg-card-rose/15 border border-rose-500/30 dark:border-card-rose/35 flex items-center justify-center text-rose-600 dark:text-card-rose hover:opacity-90 cursor-pointer"
          aria-label="Discard draft"
          title="Discard draft"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Desktop Dock Header */}
      <div
        className="relative z-10 hidden sm:flex h-13 px-4 bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant/60 dark:border-dark-outline-variant/40 items-center justify-between cursor-pointer select-none shrink-0"
        onClick={isMinimized ? minimizeCompose : undefined}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="relative w-7 h-7 flex items-center justify-center shrink-0">
            <ScallopBadge
              bordered={false}
              className="absolute inset-0 w-full h-full text-card-mint"
            />
            <Send className="relative z-10 w-3.5 h-3.5 text-on-card-mint" />
          </span>
          <span className="text-sm font-bold text-light-on-surface dark:text-dark-on-surface truncate">
            {data.subject ? data.subject : 'New Message'}
          </span>
        </div>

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

      {/* Compose Form Body */}
      <div
        className={`relative z-10 flex-1 min-h-0 flex-col overflow-y-auto overscroll-contain px-3.5 sm:px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] gap-3 ${
          isMinimized ? 'flex sm:hidden' : 'flex'
        }`}
      >
        {/* Grouped Segmented Header Cards (From / To / Cc / Bcc / Subject) */}
        <div className="flex flex-col gap-[2px] rounded-[20px] overflow-hidden shrink-0">
          {/* From row */}
          <div className="flex items-center justify-between px-4 py-2.5 bg-light-surface-container dark:bg-dark-surface-container rounded-t-[20px] rounded-b-[4px] text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant font-semibold w-12 shrink-0">
                From
              </span>
              <span className="font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                {currentUser.email}
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-card-purple text-on-card-purple font-mono text-[10px] font-bold shrink-0">
              Bansify
            </span>
          </div>

          {/* To field */}
          <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 bg-light-surface-container dark:bg-dark-surface-container rounded-[4px] min-h-[46px]">
            <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant w-12 shrink-0">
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

            <div className="flex items-center gap-1.5 text-xs font-semibold">
              {!showCc && (
                <button
                  type="button"
                  onClick={() => setShowCc(true)}
                  className="px-2.5 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-card-mint cursor-pointer"
                >
                  Cc
                </button>
              )}
              {!showBcc && (
                <button
                  type="button"
                  onClick={() => setShowBcc(true)}
                  className="px-2.5 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-card-mint cursor-pointer"
                >
                  Bcc
                </button>
              )}
            </div>
          </div>

          {/* Cc field */}
          {showCc && (
            <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 bg-light-surface-container dark:bg-dark-surface-container rounded-[4px] min-h-[44px]">
              <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant w-12 shrink-0">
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
            <div className="flex flex-wrap items-center gap-1.5 px-4 py-2.5 bg-light-surface-container dark:bg-dark-surface-container rounded-[4px] min-h-[44px]">
              <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant w-12 shrink-0">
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
          <div className="flex items-center gap-2 px-4 py-3 bg-light-surface-container dark:bg-dark-surface-container rounded-t-[4px] rounded-b-[20px]">
            <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant w-12 shrink-0">
              Subj
            </span>
            <input
              type="text"
              value={data.subject}
              onChange={(e) => setComposeData({ ...data, subject: e.target.value })}
              placeholder="Subject"
              className="flex-1 bg-transparent text-sm font-semibold text-light-on-surface dark:text-dark-on-surface placeholder:text-light-outline dark:placeholder:text-dark-outline focus:outline-none"
            />
          </div>
        </div>

        {/* Spacious Body Editor Card */}
        <div className="flex-1 min-h-[220px] rounded-[24px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/50 p-4 flex flex-col">
          <textarea
            value={data.body}
            onChange={(e) => setComposeData({ ...data, body: e.target.value })}
            placeholder="Compose email"
            className="w-full flex-1 bg-transparent resize-none text-[15px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-outline dark:placeholder:text-dark-outline focus:outline-none leading-relaxed"
          />
        </div>

        {/* Bottom Action Bar */}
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
