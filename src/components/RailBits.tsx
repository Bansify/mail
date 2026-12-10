// =============================================================================
// Shared bits of the shell: the folder icon item type, expressive scalloped
// SVG badges, pill starburst decorations, and pastel avatar palettes.
// =============================================================================

import React from 'react';

export interface RailItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

/**
 * Symmetric 12-lobe wavy cookie badge path matching the Bansify Browser
 * header buttons (Back / Menu).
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
