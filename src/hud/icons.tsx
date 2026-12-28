import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const IconQuests = (p: P) => (
  <svg {...base} {...p}><path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z" /></svg>
);
export const IconPalette = (p: P) => (
  <svg {...base} {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 0 0 17" fill="currentColor" fillOpacity="0.25" /><path d="M3.5 12h17" /></svg>
);
export const IconSound = (p: P) => (
  <svg {...base} {...p}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4 4 0 0 1 0 6" /><path d="M18 6.5a7.5 7.5 0 0 1 0 11" /></svg>
);
export const IconMute = (p: P) => (
  <svg {...base} {...p}><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></svg>
);
export const IconBots = (p: P) => (
  <svg {...base} {...p}><rect x="5" y="8" width="14" height="11" rx="3" /><path d="M12 4.5V8" /><circle cx="12" cy="4" r="1" /><circle cx="9.5" cy="13" r="1" fill="currentColor" /><circle cx="14.5" cy="13" r="1" fill="currentColor" /></svg>
);
export const IconChevron = (p: P) => (
  <svg {...base} width={14} height={14} {...p}><path d="M6 9l6 6 6-6" /></svg>
);
export const IconLock = (p: P) => (
  <svg {...base} width={12} height={12} {...p}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);
export const IconCheck = (p: P) => (
  <svg {...base} width={13} height={13} strokeWidth={2.4} {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
export const IconClose = (p: P) => (
  <svg {...base} width={14} height={14} {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>
);
export const Hex = ({ color, size = 12, className = '' }: { color: string; size?: number; className?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
    <path d="M12 1.5l9.1 5.25v10.5L12 22.5l-9.1-5.25V6.75z" fill={color} />
  </svg>
);
