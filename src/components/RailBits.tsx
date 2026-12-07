// =============================================================================
// Shared bits of the shell: the dock item type, app tile, expressive scalloped
// SVG badges/watermarks, and deterministic pastel avatar palettes.
// =============================================================================

import React, { useState } from 'react';

export interface RailItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  url?: string;
  logoSrc?: string;
}

/** 16-petal soft scalloped badge path used across Bansify Mail and Browser. */
export const SCALLOP_PATH =
  'M50,4 C57,4 60,11 67,13 C74,15 80,10 85,17 C90,24 86,31 89,38 C92,45 97,47 96,54 C95,61 88,63 85,70 C82,77 86,83 80,88 C74,93 67,89 60,92 C53,95 51,98 44,96 C37,94 36,88 29,86 C22,84 16,88 11,82 C6,76 10,69 7,62 C4,55 2,52 4,45 C6,38 12,37 14,30 C16,23 11,17 18,12 C25,7 32,11 39,8 C46,5 43,4 50,4 Z';

export const ScallopBadge: React.FC<{ className?: string; stroke?: boolean }> = ({ className = '', stroke = false }) => (
  <svg aria-hidden="true" viewBox="0 0 100 100" className={className}>
    <path
      fill="currentColor"
      d={SCALLOP_PATH}
      stroke={stroke ? 'currentColor' : undefined}
      strokeWidth={stroke ? '3' : undefined}
    />
  </svg>
);

export const ScallopWatermark: React.FC<{ className?: string }> = ({
  className = '-top-8 -right-10 w-52 h-52',
}) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 100 100"
    className={`pointer-events-none absolute text-light-on-surface dark:text-dark-on-surface opacity-[0.045] ${className}`}
  >
    <path fill="currentColor" d={SCALLOP_PATH} />
  </svg>
);

const AVATAR_PALETTES = [
  'bg-card-blue text-on-card-blue',
  'bg-card-purple text-on-card-purple',
  'bg-card-mint text-on-card-mint',
  'bg-card-peach text-on-card-peach',
  'bg-card-rose text-on-card-rose',
  'bg-card-cyan text-on-card-cyan',
] as const;

export function avatarPalette(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
}

export function groupedRowRadius(index: number, total: number): string {
  if (total <= 1) return 'rounded-[20px]';
  if (index === 0) return 'rounded-t-[20px] rounded-b-[4px]';
  if (index === total - 1) return 'rounded-t-[4px] rounded-b-[20px]';
  return 'rounded-[4px]';
}

export const DockTile: React.FC<{ item: RailItem; active?: boolean }> = ({ item, active }) => {
  const [failed, setFailed] = useState(false);
  const Icon = item.icon;
  return (
    <span
      className={`w-[36px] h-[36px] rounded-[12px] bg-light-primary-container dark:bg-dark-surface-container-high overflow-hidden flex items-center justify-center ring-1 ring-black/5 dark:ring-white/10 transition group-hover:brightness-110 ${
        active ? 'outline outline-2 outline-offset-2 outline-card-mint' : ''
      }`}
    >
      {item.logoSrc && !failed ? (
        <img
          src={item.logoSrc}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <Icon className="w-1/2 h-1/2 text-white dark:text-card-mint" strokeWidth={1.75} />
      )}
    </span>
  );
};
