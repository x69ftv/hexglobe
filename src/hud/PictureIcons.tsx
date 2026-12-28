/**
 * Detailed multi-color illustrated SVG picture icons replacing primitive shapes
 * across the HUD, Ability Dock, Leaderboard, Tooltips, and Alert Banners.
 */

export function PicShield({ size = 20, count, className = '' }: { size?: number; count?: number; className?: string }) {
  const high = (count ?? 0) >= 6;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <defs>
        <linearGradient id={high ? 'shGold' : 'shBlue'} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={high ? '#fef08a' : '#bae6fd'} />
          <stop offset="50%" stopColor={high ? '#f59e0b' : '#0284c7'} />
          <stop offset="100%" stopColor={high ? '#92400e' : '#1e3a8a'} />
        </linearGradient>
      </defs>
      <path d="M16 2.5L27 6.5V15C27 21.8 22.1 26.8 16 29.5C9.9 26.8 5 21.8 5 15V6.5L16 2.5Z" fill="#0f172a" stroke={high ? '#fde047' : '#7dd3fc'} strokeWidth="1.6" />
      <path d="M16 4.8L25 8V15C25 20.5 21 24.7 16 27.1C11 24.7 7 20.5 7 15V8L16 4.8Z" fill={`url(#${high ? 'shGold' : 'shBlue'})`} />
      <path d="M16 5.5L23.5 8.2L16 17V5.5Z" fill="#fff" opacity="0.22" />
      {count !== undefined && (
        <text x="16" y="20.2" textAnchor="middle" fontSize="13.5" fontWeight="900" fill="#fff" stroke="#020617" strokeWidth="2.8" paintOrder="stroke">
          {count}
        </text>
      )}
    </svg>
  );
}

export function PicCrown({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <defs>
        <linearGradient id="crG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="60%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
      </defs>
      <path d="M4 23L3 10L10.5 15L16 6L21.5 15L29 10L28 23H4Z" fill="url(#crG)" stroke="#451a03" strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="4" y="23.5" width="24" height="4.5" rx="1.8" fill="#d97706" stroke="#451a03" strokeWidth="1.2" />
      <circle cx="16" cy="5.5" r="2.2" fill="#fef08a" stroke="#451a03" strokeWidth="1" />
      <circle cx="16" cy="19.5" r="2" fill="#ef4444" />
      <circle cx="9.5" cy="20" r="1.4" fill="#38bdf8" />
      <circle cx="22.5" cy="20" r="1.4" fill="#38bdf8" />
    </svg>
  );
}

export function PicShatteredCrown({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <path d="M4 23L3 11L10 15L13.5 8L15 18L13 23H4Z" fill="#f87171" stroke="#450a0a" strokeWidth="1.3" />
      <path d="M18.5 7L22 15L29 10L28 23H17.5L19.5 16L18.5 7Z" fill="#b91c1c" stroke="#450a0a" strokeWidth="1.3" />
      <path d="M16 5L14 13L18 19L15 28" stroke="#fef08a" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function PicBomb({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <defs>
        <radialGradient id="bombOrb" cx="35%" cy="32%" r="65%">
          <stop offset="0%" stopColor="#64748b" />
          <stop offset="55%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#020617" />
        </radialGradient>
      </defs>
      <path d="M19 8C20.5 5 23 4.5 25 5.5" stroke="#d97706" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="26" cy="5.5" r="3" fill="#f97316" />
      <circle cx="26" cy="5.5" r="1.4" fill="#fef08a" />
      <rect x="12.5" y="7" width="6" height="4" rx="1" fill="#475569" stroke="#0f172a" strokeWidth="1" />
      <circle cx="15" cy="19" r="10.2" fill="url(#bombOrb)" stroke="#334155" strokeWidth="1.2" />
      <path d="M9.5 15.5A6.5 6.5 0 0 1 13.5 12" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

export function PicFlask({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <rect x="12" y="3" width="8" height="3.2" rx="1.2" fill="#cbd5e1" stroke="#334155" strokeWidth="1" />
      <path d="M13 6.2H19V11.5L26 23.5C27.2 25.6 25.7 28 23.2 28H8.8C6.3 28 4.8 25.6 6 23.5L13 11.5V6.2Z" fill="#0f172a" stroke="#6ee7b7" strokeWidth="1.4" />
      <path d="M10 18.2H22L24.5 23.2C25.2 24.6 24.2 26.2 22.6 26.2H9.4C7.8 26.2 6.8 24.6 7.5 23.2L10 18.2Z" fill="#10b981" />
      <circle cx="13" cy="22.5" r="1.4" fill="#a7f3d0" />
      <circle cx="18.5" cy="24" r="1.1" fill="#a7f3d0" />
    </svg>
  );
}

export function PicSpear({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <path d="M5 27L21 11" stroke="#92400e" strokeWidth="3" strokeLinecap="round" />
      <path d="M5 27L21 11" stroke="#fcd34d" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
      <path d="M27.5 4.5L21 17L17.5 14.5L15 11L27.5 4.5Z" fill="#fde047" stroke="#78350f" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M27.5 4.5L17.5 14.5" stroke="#fff" strokeWidth="1" opacity="0.7" />
    </svg>
  );
}

export function PicLightning({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <defs>
        <linearGradient id="boltG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <path d="M18.5 2.5L6.5 17.5H15L12.5 29.5L25.5 13.5H16.5L18.5 2.5Z" fill="url(#boltG)" stroke="#78350f" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

export function PicQuizBeacon({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <circle cx="16" cy="16" r="14" fill="#f59e0b" opacity="0.22" />
      <circle cx="16" cy="16" r="11" fill="#0f172a" stroke="#fde047" strokeWidth="2.2" />
      <text x="16" y="21.5" textAnchor="middle" fontSize="16" fontWeight="900" fill="#fde047">?</text>
      <circle cx="25" cy="7" r="3" fill="#ef4444" stroke="#fef08a" strokeWidth="1.2" />
    </svg>
  );
}

export function PicAccount({ size = 20, loggedIn = false, className = '' }: { size?: number; loggedIn?: boolean; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <circle cx="16" cy="16" r="13.5" fill={loggedIn ? '#0c4a6e' : '#1e293b'} stroke={loggedIn ? '#38bdf8' : '#94a3b8'} strokeWidth="1.8" />
      <circle cx="16" cy="12.5" r="4.6" fill={loggedIn ? '#bae6fd' : '#cbd5e1'} />
      <path d="M8.5 25.2C10 20.5 12.6 18.8 16 18.8C19.4 18.8 22 20.5 23.5 25.2" fill={loggedIn ? '#38bdf8' : '#94a3b8'} />
    </svg>
  );
}

export function PicCoin({ size = 16, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <circle cx="16" cy="16" r="13" fill="#f59e0b" stroke="#fef08a" strokeWidth="2" />
      <circle cx="16" cy="16" r="9.2" fill="#d97706" stroke="#78350f" strokeWidth="1.2" />
      <path d="M16 10L18.2 14.2L22.5 16L18.2 17.8L16 22L13.8 17.8L9.5 16L13.8 14.2L16 10Z" fill="#fef08a" />
    </svg>
  );
}

export function PicGem({ size = 14, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <polygon points="8,5 24,5 30,13 16,28 2,13" fill="#f59e0b" stroke="#fef08a" strokeWidth="1.5" strokeLinejoin="round" />
      <polygon points="8,5 24,5 19,13 13,13" fill="#fef08a" opacity="0.65" />
      <polygon points="13,13 19,13 16,28" fill="#b45309" opacity="0.55" />
    </svg>
  );
}

export function PicTrophy({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <path d="M9 6H23V14C23 18.2 19.9 21 16 21C12.1 21 9 18.2 9 14V6Z" fill="#facc15" stroke="#78350f" strokeWidth="1.4" />
      <path d="M9 8H5.5C5.5 13 7 15.5 9.5 16" fill="none" stroke="#f59e0b" strokeWidth="2.2" />
      <path d="M23 8H26.5C26.5 13 25 15.5 22.5 16" fill="none" stroke="#f59e0b" strokeWidth="2.2" />
      <rect x="13.5" y="21" width="5" height="4" fill="#d97706" />
      <rect x="10" y="24.8" width="12" height="3.2" rx="1.2" fill="#f59e0b" stroke="#78350f" strokeWidth="1.2" />
    </svg>
  );
}

export function PicChat({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <path d="M5 7C5 5.3 6.3 4 8 4H24C25.7 4 27 5.3 27 7V19C27 20.7 25.7 22 24 22H13L7 27.5V22H8C6.3 22 5 20.7 5 19V7Z" fill="#0284c7" stroke="#bae6fd" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="10" y="10" width="12" height="2.4" rx="1.2" fill="#e0f2fe" />
      <rect x="10" y="14.6" width="8" height="2.4" rx="1.2" fill="#7dd3fc" />
    </svg>
  );
}
