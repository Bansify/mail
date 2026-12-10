import React, { useEffect, useState } from 'react';
import { Ban, Check, Clock, Columns, ImageOff, PenLine } from 'lucide-react';
import { useMail } from '../context/MailContext';

export const SettingsPreferencesSection: React.FC<{ visible: boolean }> = ({ visible }) => {
  const { userPreferences, updateUserPreferences, unblockSender, showToast } = useMail();
  const [signatureDraft, setSignatureDraft] = useState(userPreferences.signature);
  const [savingSig, setSavingSig] = useState(false);

  useEffect(() => {
    setSignatureDraft(userPreferences.signature);
  }, [userPreferences.signature]);

  if (!visible) return null;

  const handleSaveSignature = async () => {
    setSavingSig(true);
    const ok = await updateUserPreferences({ signature: signatureDraft.trim() });
    setSavingSig(false);
    if (ok) showToast('Signature saved');
  };

  return (
    <section className="space-y-2.5">
      <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-light-primary dark:text-dark-primary">
        Compose, Privacy &amp; Layout
      </h3>

      <div className="rounded-[20px] overflow-hidden flex flex-col gap-[2px]">
        {/* Signature */}
        <div className="p-4 bg-light-surface-container dark:bg-dark-surface-container space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-card-mint text-on-card-mint flex items-center justify-center shrink-0">
                <PenLine className="w-5 h-5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">Email signature</p>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Appended automatically to new messages and replies
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={savingSig}
              onClick={() => void handleSaveSignature()}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              {savingSig ? 'Saving…' : 'Save'}
            </button>
          </div>
          <textarea
            value={signatureDraft}
            onChange={(e) => setSignatureDraft(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Write a default signature (e.g. Best regards, Your Name)"
            className="w-full rounded-xl bg-light-surface dark:bg-dark-surface border border-light-outline-variant/70 dark:border-dark-outline-variant/70 p-3 text-xs text-light-on-surface dark:text-dark-on-surface outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary resize-none"
          />
        </div>

        {/* Privacy: Block remote images */}
        <button
          type="button"
          role="switch"
          aria-checked={userPreferences.blockExternalImages}
          onClick={() => void updateUserPreferences({ blockExternalImages: !userPreferences.blockExternalImages })}
          className="w-full text-left flex items-center gap-3.5 p-4 bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors cursor-pointer"
        >
          <span className="w-10 h-10 rounded-xl bg-card-purple text-on-card-purple flex items-center justify-center shrink-0">
            <ImageOff className="w-5 h-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
              Ask before displaying external images
            </span>
            <span className="block text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Blocks remote tracking pixels until you click Show images
            </span>
          </span>
          <span
            className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
              userPreferences.blockExternalImages
                ? 'bg-light-primary dark:bg-dark-primary justify-end'
                : 'bg-light-surface-container-highest dark:bg-dark-surface-container-highest justify-start'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-full ${
                userPreferences.blockExternalImages ? 'bg-white dark:bg-dark-on-primary' : 'bg-light-outline dark:bg-dark-outline'
              }`}
            />
          </span>
        </button>

        {/* Split view layout */}
        <div className="p-4 bg-light-surface-container dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-card-blue text-on-card-blue flex items-center justify-center shrink-0">
              <Columns className="w-5 h-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">Reading pane layout</p>
              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Synced to your account preferences
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                ['none', 'No split'],
                ['vertical', 'Right'],
                ['horizontal', 'Below'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => void updateUserPreferences({ splitView: mode })}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                  userPreferences.splitView === mode
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Undo send window */}
        <div className="p-4 bg-light-surface-container dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-card-peach text-on-card-peach flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">Undo Send cancellation period</p>
              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Hold outgoing mail briefly so mistakes can be recalled
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {([0, 5, 10] as const).map((secs) => (
              <button
                key={secs}
                type="button"
                onClick={() => void updateUserPreferences({ undoSendSeconds: secs })}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                  userPreferences.undoSendSeconds === secs
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {secs === 0 ? 'Off' : `${secs}s`}
              </button>
            ))}
          </div>
        </div>

        {/* Blocked senders */}
        <div className="p-4 bg-light-surface-container dark:bg-dark-surface-container space-y-2">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-card-rose text-on-card-rose flex items-center justify-center shrink-0">
              <Ban className="w-5 h-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                Blocked senders ({userPreferences.blockedSenders.length})
              </p>
              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Incoming mail from blocked addresses goes automatically to Spam
              </p>
            </div>
          </div>
          {userPreferences.blockedSenders.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {userPreferences.blockedSenders.map((addr) => (
                <span
                  key={addr}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-light-surface dark:bg-dark-surface border border-light-outline-variant/60 dark:border-dark-outline-variant/60"
                >
                  <span>{addr}</span>
                  <button
                    type="button"
                    onClick={() => void unblockSender(addr)}
                    className="font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                  >
                    Unblock
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
