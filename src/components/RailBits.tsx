// =============================================================================
// Shared bits of the shell: the dock item type, app tile, expressive scalloped
// SVG badges/watermarks, pill wave decorations, and pastel avatar palettes.
// =============================================================================

import React, { useState } from 'react';

export interface RailItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  url?: string;
  logoSrc?: string;
}

/**
 * Symmetric 12-lobe wavy cookie badge path matching the Bansify Browser
 * header buttons (Back / Menu / Help / Profile).
 */
export const SCALLOP_PATH = (() => {
  const cx = 50;
  const cy = 50;
  const lobes = 12;
  const rOuter = 46;
  const rInner = 39.5;
  const points = 120;
  const parts: string[] = [];
  for (let i = 0; i < points; i++) {
    const theta = (i / points) * Math.PI * 2 - Math.PI / 2;
    const wave = (Math.cos(lobes * theta) + 1) / 2;
    const r = rInner + (rOuter - rInner) * wave;
    const x = (cx + r * Math.cos(theta)).toFixed(2);
    const y = (cy + r * Math.sin(theta)).toFixed(2);
    parts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
  }
  return `${parts.join(' ')} Z`;
})();

/**
 * 12-pointed starburst emblem used inside the right edge of header/search pills.
 */
export const STARBURST_PATH = (() => {
  const cx = 50;
  const cy = 50;
  const spikes = 12;
  const rOuter = 44;
  const rInner = 31;
  const parts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const theta = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    const x = (cx + r * Math.cos(theta)).toFixed(2);
    const y = (cy + r * Math.sin(theta)).toFixed(2);
    parts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
  }
  return `${parts.join(' ')} Z`;
})();

export const ScallopBadge: React.FC<{ className?: string; bordered?: boolean }> = ({
  className = '',
  bordered = true,
}) => (
  <svg aria-hidden="true" viewBox="0 0 100 100" className={className}>
    <path
      fill="currentColor"
      d={SCALLOP_PATH}
      className={bordered ? 'stroke-light-outline-variant dark:stroke-dark-outline-variant' : undefined}
      strokeWidth={bordered ? '3.2' : undefined}
      strokeLinejoin="round"
    />
  </svg>
);

export const StarburstEmblem: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg aria-hidden="true" viewBox="0 0 100 100" className={className}>
    <path
      d={STARBURST_PATH}
      fill="currentColor"
      className="stroke-light-outline-variant dark:stroke-dark-outline-variant"
      strokeWidth="3.5"
      strokeLinejoin="round"
    />
  </svg>
);

export const ScallopWatermark: React.FC<{ className?: string }> = ({
  className = '-top-8 -right-10 w-52 h-52',
}) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 100 100"
    className={`pointer-events-none absolute text-light-on-surface dark:text-dark-on-surface opacity-[0.05] ${className}`}
  >
    <path
      fill="currentColor"
      d={STARBURST_PATH}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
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
