export type RippleStyle = 'ring' | 'double' | 'hex' | 'shockwave';
export type ThemeId = 'abyss' | 'aurora' | 'ember' | 'glacier' | 'solar';
export type BadgeId = 'pathfinder' | 'globetrotter' | 'rapid' | 'centurion' | 'cartographer' | 'warden';

export interface RippleDef {
  id: RippleStyle;
  name: string;
  description: string;
}

export interface AtmosphereTheme {
  id: ThemeId;
  name: string;
  atmosphere: string;
  deep: string;
  shallow: string;
  grid: string;
  land: string;
  /** CSS backdrop gradient stops behind the canvas. */
  bgInner: string;
  bgOuter: string;
}

export interface BadgeDef {
  id: BadgeId;
  name: string;
  glyph: string;
  description: string;
}

export const RIPPLES: RippleDef[] = [
  { id: 'ring', name: 'Ring', description: 'A clean expanding ring.' },
  { id: 'double', name: 'Double Pulse', description: 'Two staggered echo rings.' },
  { id: 'hex', name: 'Hex Shock', description: 'A hexagonal shock front.' },
  { id: 'shockwave', name: 'Shockwave', description: 'A heavy filled blast wave.' },
];

export const THEMES: AtmosphereTheme[] = [
  {
    id: 'abyss', name: 'Abyss',
    atmosphere: '#4f8fe8', deep: '#03060d', shallow: '#0b1a33', grid: '#5f8fd6', land: '#262a31',
    bgInner: '#0a1324', bgOuter: '#020308',
  },
  {
    id: 'aurora', name: 'Aurora',
    atmosphere: '#3fe0b0', deep: '#020a0a', shallow: '#0a2626', grid: '#4fd1b0', land: '#252b2b',
    bgInner: '#06191a', bgOuter: '#010505',
  },
  {
    id: 'ember', name: 'Ember',
    atmosphere: '#ff8a4c', deep: '#0a0504', shallow: '#22120b', grid: '#d8875a', land: '#2c2725',
    bgInner: '#1c0d07', bgOuter: '#050202',
  },
  {
    id: 'glacier', name: 'Glacier',
    atmosphere: '#bfe6ff', deep: '#04080d', shallow: '#13222f', grid: '#a9cbe6', land: '#2a2e33',
    bgInner: '#101b26', bgOuter: '#03050a',
  },
  {
    id: 'solar', name: 'Solar',
    atmosphere: '#ffd36b', deep: '#080705', shallow: '#1f190b', grid: '#d9b45a', land: '#2b2924',
    bgInner: '#1a1407', bgOuter: '#050402',
  },
];

export const BADGES: BadgeDef[] = [
  { id: 'pathfinder', name: 'Pathfinder', glyph: '◆', description: 'Claimed your first 25 tiles.' },
  { id: 'globetrotter', name: 'Globetrotter', glyph: '◎', description: 'Held land on 3 continents.' },
  { id: 'rapid', name: 'Rapid Fire', glyph: '⟫', description: 'Hit a 15-tap streak.' },
  { id: 'centurion', name: 'Centurion', glyph: '✦', description: 'Captured 100 tiles.' },
  { id: 'warden', name: 'Warden', glyph: '⬢', description: 'Held a 30-hex territory.' },
  { id: 'cartographer', name: 'Cartographer', glyph: '✧', description: 'Left a mark on 6 continents.' },
];

export const themeById = (id: ThemeId): AtmosphereTheme => THEMES.find((t) => t.id === id) ?? THEMES[0];
export const badgeById = (id: BadgeId): BadgeDef | undefined => BADGES.find((b) => b.id === id);
export const rippleById = (id: RippleStyle): RippleDef => RIPPLES.find((r) => r.id === id) ?? RIPPLES[0];
