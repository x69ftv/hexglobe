import { useEffect, useState } from 'react';
import { BADGE_BY_ID } from '../../shared/badges.js';

function BadgeSvg({ id, size }: { id: string; size: number }) {
  switch (id) {
    case 'TESTER':
      // Teal & gold flask/gear crest
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <defs>
            <linearGradient id="bdgTesterBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#14b8a6" />
              <stop offset="100%" stopColor="#0f766e" />
            </linearGradient>
          </defs>
          <path d="M16 2.5L26 7.5V16.5C26 22.5 21.5 27 16 29.5C10.5 27 6 22.5 6 16.5V7.5L16 2.5Z" fill="#042f2e" stroke="#fbbf24" strokeWidth="1.8" />
          <path d="M16 4.8L24 8.8V16.2C24 21.2 20.3 25 16 27.1C11.7 25 8 21.2 8 16.2V8.8L16 4.8Z" fill="url(#bdgTesterBg)" opacity="0.9" />
          <rect x="13" y="8" width="6" height="2.4" rx="1" fill="#fde68a" />
          <path d="M14 10.4H18V14.2L22 21.4C22.7 22.7 21.8 24.2 20.3 24.2H11.7C10.2 24.2 9.3 22.7 10 21.4L14 14.2V10.4Z" fill="#0f172a" stroke="#fde68a" strokeWidth="1.2" />
          <path d="M12.2 18.8H19.8L21 21.3C21.3 22 20.8 22.8 20 22.8H12C11.2 22.8 10.7 22 11 21.3L12.2 18.8Z" fill="#2dd4bf" />
          <circle cx="14.5" cy="21" r="1" fill="#fef08a" />
          <circle cx="18" cy="20.4" r="0.8" fill="#fef08a" />
        </svg>
      );
    case 'FOUNDER':
      // Crimson & gold royal crown
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <defs>
            <linearGradient id="bdgFounderBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
          </defs>
          <circle cx="16" cy="16" r="13.5" fill="url(#bdgFounderBg)" stroke="#fbbf24" strokeWidth="2" />
          <path d="M7.5 21.5L6.5 11.5L12 15.5L16 8.5L20 15.5L25.5 11.5L24.5 21.5H7.5Z" fill="#fde047" stroke="#78350f" strokeWidth="1.2" strokeLinejoin="round" />
          <rect x="8" y="21.5" width="16" height="3.2" rx="1.2" fill="#f59e0b" stroke="#78350f" strokeWidth="1" />
          <circle cx="16" cy="8" r="1.6" fill="#fef9c3" />
          <circle cx="16" cy="18.2" r="1.5" fill="#e11d48" />
        </svg>
      );
    case 'EMPEROR':
      // Imperial double-eagle emblem
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <circle cx="16" cy="16" r="13.5" fill="#1e1b4b" stroke="#f59e0b" strokeWidth="2" />
          <path d="M16 11L11.5 9L5 12L8.5 15.5L5.5 19L11.5 18L13.5 24H18.5L20.5 18L26.5 19L23.5 15.5L27 12L20.5 9L16 11Z" fill="#fbbf24" stroke="#78350f" strokeWidth="1" strokeLinejoin="round" />
          <circle cx="12.5" cy="10" r="1.6" fill="#fde047" />
          <circle cx="19.5" cy="10" r="1.6" fill="#fde047" />
          <path d="M13.5 15H18.5L16 20.5L13.5 15Z" fill="#b91c1c" stroke="#fef08a" strokeWidth="0.9" />
          <circle cx="16" cy="7.2" r="1.8" fill="#fef08a" />
        </svg>
      );
    case 'MEDIAN':
      // Kurdish sun & lion crest
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <circle cx="16" cy="16" r="13.5" fill="#7c2d12" stroke="#fde047" strokeWidth="2" />
          <path d="M16 4L17.9 10.5L23.5 6.5L20.8 12.6L27.5 12L22 15.8L27.5 19.5L20.8 19L23.5 25L17.9 21L16 27.5L14.1 21L8.5 25L11.2 19L4.5 19.5L10 15.8L4.5 12L11.2 12.6L8.5 6.5L14.1 10.5L16 4Z" fill="#facc15" />
          <circle cx="16" cy="16" r="5.5" fill="#fef08a" stroke="#92400e" strokeWidth="1.2" />
          <circle cx="16" cy="16" r="2.8" fill="#dc2626" opacity="0.85" />
        </svg>
      );
    case 'CONQUEROR':
      // Crossed golden swords
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <circle cx="16" cy="16" r="13.5" fill="#431407" stroke="#fb923c" strokeWidth="2" />
          <path d="M7 25L23 9L25 7L23 11L9 25Z" fill="#fde047" stroke="#78350f" strokeWidth="1" />
          <path d="M25 25L9 9L7 7L9 11L23 25Z" fill="#f59e0b" stroke="#78350f" strokeWidth="1" />
          <path d="M9.5 19.5L12.5 22.5M22.5 19.5L19.5 22.5" stroke="#fef08a" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="7.5" cy="24.5" r="1.6" fill="#fef08a" />
          <circle cx="24.5" cy="24.5" r="1.6" fill="#fef08a" />
        </svg>
      );
    case 'SCHOLAR':
      // Glowing laurel & scroll
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <circle cx="16" cy="16" r="13.5" fill="#082f49" stroke="#38bdf8" strokeWidth="2" />
          <path d="M8 22C5.5 18 5.8 11.5 9.5 8.5M24 22C26.5 18 26.2 11.5 22.5 8.5" fill="none" stroke="#7dd3fc" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="11" y="9" width="10" height="14" rx="2" fill="#fef3c7" stroke="#b45309" strokeWidth="1.2" />
          <path d="M13 13H19M13 16H19M13 19H17" stroke="#92400e" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="16" cy="7.5" r="1.8" fill="#fde047" />
        </svg>
      );
    case 'DEFENDER':
      // Iron & gold tower shield
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <path d="M16 3L27 7V15.5C27 22.2 22.1 27 16 29.5C9.9 27 5 22.2 5 15.5V7L16 3Z" fill="#334155" stroke="#fbbf24" strokeWidth="2" />
          <path d="M16 6L24 9V15.2C24 20.4 20.5 24.4 16 26.5C11.5 24.4 8 20.4 8 15.2V9L16 6Z" fill="#64748b" />
          <path d="M16 6V26.5M8 14.5H24" stroke="#fde047" strokeWidth="2" />
          <circle cx="16" cy="14.5" r="2.6" fill="#fef08a" stroke="#78350f" strokeWidth="1" />
        </svg>
      );
    case 'VETERAN':
      // Gold star chevron
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
          <circle cx="16" cy="16" r="13.5" fill="#172554" stroke="#eab308" strokeWidth="2" />
          <path d="M16 5.5L18.4 11L24.4 11.4L19.8 15.2L21.3 21L16 17.8L10.7 21L12.2 15.2L7.6 11.4L13.6 11L16 5.5Z" fill="#fde047" stroke="#78350f" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M8.5 21.5L16 26L23.5 21.5" fill="none" stroke="#f59e0b" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      return null;
  }
}

export function BadgeIcon({
  id,
  size = 16,
  interactive = true,
  className = '',
}: {
  id?: string | null;
  size?: number;
  interactive?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setOpen(false), 2400);
    return () => clearTimeout(t);
  }, [open]);

  if (!id) return null;
  const def = BADGE_BY_ID.get(id);
  if (!def) return null;

  const label = `${def.name}: ${def.description}`;

  if (!interactive) {
    return (
      <span className={`inline-flex shrink-0 items-center ${className}`} title={label} aria-label={label}>
        <BadgeSvg id={id} size={size} />
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex shrink-0 cursor-pointer items-center ${className}`}
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        setOpen((v) => !v);
      }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <BadgeSvg id={id} size={size} />
      {open && (
        <span className="glass pointer-events-none absolute bottom-full left-1/2 z-50 mb-1.5 w-44 -translate-x-1/2 rounded-xl px-2.5 py-1.5 text-left shadow-xl">
          <span className="block text-[10.5px] font-bold" style={{ color: def.accent }}>{def.name}</span>
          <span className="block text-[9.5px] leading-snug text-white/80">{def.description}</span>
        </span>
      )}
    </span>
  );
}
