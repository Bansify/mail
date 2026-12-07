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
import { ScallopBadge } from './RailBits';

export interface AccountAvatarButtonProps {
  variant: 'mobile' | 'desktop';
  /** Tighter sizing for the narrow right-hand dock and mobile header. */
  compact?: boolean;
  onOpen: (anchor: HTMLElement) => void;
}

export const AccountAvatarButton: React.FC<AccountAvatarButtonProps> = ({ variant, compact = false, onOpen }) => {
  const { currentUser, accounts } = useMail();

  const outerSize = compact ? 'h-10 w-10' : variant === 'mobile' ? 'h-9 w-9' : 'h-11 w-11';
  const innerSize = compact ? 'h-7 w-7 text-xs' : variant === 'mobile' ? 'h-6 w-6 text-xs' : 'h-8 w-8 text-xs';
  const label =
    accounts.length > 1 ? `Accounts (${accounts.length})` : variant === 'mobile' ? 'Account details' : 'User profile';

  return (
    <button
      type="button"
      onClick={(event) => onOpen(event.currentTarget)}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full transition-opacity hover:opacity-90 cursor-pointer ${outerSize}`}
      aria-label={label}
      aria-haspopup="dialog"
      title={accounts.length > 1 ? 'Switch account (Shift+A)' : 'Account'}
    >
      <ScallopBadge className="absolute inset-0 w-full h-full text-light-surface-container-high dark:text-dark-surface-container-high" />
      <span
        className={`relative z-10 ${innerSize} flex items-center justify-center overflow-hidden rounded-full bg-light-primary-container dark:bg-dark-primary-container font-bold tracking-tight text-white`}
      >
        {currentUser.avatarUrl ? (
          <img
            src={currentUser.avatarUrl}
            alt=""
            className="h-full w-full object-cover"
            referrerPolicy="no-referrer"
          />
        ) : (
          currentUser.avatarText
        )}
      </span>
    </button>
  );
};
