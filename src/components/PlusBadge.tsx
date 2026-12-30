import React from 'react';

interface VerifiedTickProps {
  size?: number;
  className?: string;
  title?: string;
}

export const VerifiedTick: React.FC<VerifiedTickProps> = ({
  size = 15,
  className = '',
  title = 'Verified Bansify account',
}) => (
  <svg
    className={`bansify-verified-tick shrink-0 ${className}`.trim()}
    viewBox="0 0 24 24"
    width={size}
    height={size}
    role="img"
    aria-label="Verified"
  >
    <title>{title}</title>
    <path
      fill="#1d9bf0"
      d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34Z"
    />
    <path
      fill="#ffffff"
      d="m10.5 16.5-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7Z"
    />
  </svg>
);

interface PlusAvatarFrameProps {
  active: boolean;
  className?: string;
  children: React.ReactNode;
}

export const PlusAvatarFrame: React.FC<PlusAvatarFrameProps> = ({
  active,
  className = '',
  children,
}) => {
  if (!active) return <>{children}</>;
  return (
    <span className={`bansify-plus-avatar-wrap ${className}`.trim()}>
      <span className="bansify-plus-ring" aria-hidden="true" />
      <span className="bansify-plus-avatar-inner">{children}</span>
    </span>
  );
};
