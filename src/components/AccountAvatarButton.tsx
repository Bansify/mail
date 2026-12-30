// =============================================================================
// The profile avatar in the header and dock.
//
// Google's rule: the avatar is the entry point of the account sheet. The button
// hands its own element to the caller, because the shared widget positions its
// card directly under whichever avatar was tapped (mobile search-bar avatar vs
// desktop top-right avatar).
// =============================================================================

import React from 'react';
import { useMail } from '../context/MailContext';
import { PlusAvatarFrame } from './PlusBadge';

export interface AccountAvatarButtonProps {
  variant: 'mobile' | 'desktop';
  /** Tighter sizing for the narrow right-hand dock and mobile header. */
  compact?: boolean;
  onOpen: (anchor: HTMLElement) => void;
}

export const AccountAvatarButton: React.FC<AccountAvatarButtonProps> = ({ variant, compact = false, onOpen }) => {
  const { currentUser, accounts, hasPlus, hasVerifiedBadge } = useMail();
  const showRing = hasPlus || hasVerifiedBadge;

  const sizeClass = compact ? 'h-11 w-11 text-sm' : variant === 'mobile' ? 'h-10 w-10 text-xs' : 'h-11 w-11 text-sm';
  const label =
    accounts.length > 1 ? `Accounts (${accounts.length})` : variant === 'mobile' ? 'Account details' : 'User profile';

  return (
    <button
      type="button"
      onClick={(event) => onOpen(event.currentTarget)}
      className={`relative inline-flex shrink-0 items-center justify-center p-0 rounded-full transition-transform active:scale-95 hover:opacity-90 cursor-pointer ${showRing ? '' : sizeClass}`}
      aria-label={label}
      aria-haspopup="dialog"
      title={accounts.length > 1 ? 'Switch account (Shift+A)' : 'Account'}
    >
      <PlusAvatarFrame active={showRing}>
        <span className={`${showRing ? (compact || variant === 'desktop' ? 'h-9 w-9 text-xs' : 'h-8 w-8 text-xs') : 'h-full w-full'} flex items-center justify-center overflow-hidden rounded-full bg-light-primary-container dark:bg-dark-primary-container font-bold tracking-tight text-white`}>
          {currentUser.avatarUrl ? (
            <img
              src={currentUser.avatarUrl}
              alt=""
              className="h-full w-full object-cover block"
              referrerPolicy="no-referrer"
            />
          ) : (
            currentUser.avatarText
          )}
        </span>
      </PlusAvatarFrame>
      {accounts.length > 1 && (
        <span
          aria-hidden="true"
          className="absolute -bottom-0.5 -right-0.5 z-20 min-w-[16px] h-4 px-1 rounded-full bg-card-mint text-on-card-mint font-mono text-[10px] font-bold flex items-center justify-center ring-2 ring-light-surface dark:ring-dark-surface tabular-nums"
        >
          +{accounts.length - 1}
        </span>
      )}
    </button>
  );
};
