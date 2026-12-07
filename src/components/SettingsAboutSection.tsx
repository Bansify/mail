import React from 'react';
import { Info, ShieldCheck } from 'lucide-react';

export const SettingsAboutSection: React.FC<{ visible: boolean }> = ({ visible }) => {
  if (!visible) return null;

  return (
    <section className="space-y-2.5">
      <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.14em] text-light-primary dark:text-dark-primary">
        Privacy &amp; About
      </h3>

      <div className="rounded-[20px] overflow-hidden flex flex-col gap-[2px]">
        <div className="flex items-center gap-3.5 p-4 rounded-t-[20px] rounded-b-[4px] bg-light-surface-container dark:bg-dark-surface-container">
          <span className="w-10 h-10 rounded-xl bg-card-mint text-on-card-mint flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
              Sandboxed message reader
            </p>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
              HTML emails open in an isolated CSP frame with scripts disabled and no service-worker caching.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3.5 p-4 rounded-t-[4px] rounded-b-[20px] bg-light-surface-container dark:bg-dark-surface-container">
          <span className="w-10 h-10 rounded-xl bg-card-peach text-on-card-peach flex items-center justify-center shrink-0">
            <Info className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
              About Bansify Mail
            </p>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Fast webmail for your @bansify.com address • Powered by Cloudflare Workers &amp; D1
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
