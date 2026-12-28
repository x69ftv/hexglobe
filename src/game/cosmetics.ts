export type RippleStyle = 'ring' | 'double' | 'hex' | 'shockwave';
export type ThemeId =
  | 'orbital-dark'
  | 'paradox-parchment'
  | 'tactical-neon'
  | 'imperial-crimson'
  | 'winter-campaign';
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
  /** High-visibility two-tier border colors */
  borderOuter: string;
  borderInner: string;
  borderProvince: string;
  /** CSS backdrop + HUD accent variables */
  bgInner: string;
  bgOuter: string;
  hudAccent: string;
  hudBorder: string;
  oceanTint: number; // 0..1 blend toward theme deep/shallow palette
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
    id: 'orbital-dark',
    name: 'Orbital Dark',
    atmosphere: '#5496f0',
    deep: '#040a17',
    shallow: '#0f3057',
    grid: '#699ee8',
    land: '#28303b',
    borderOuter: '#020617',
    borderInner: '#94a3b8',
    borderProvince: '#0f172a',
    bgInner: '#0a1324',
    bgOuter: '#020308',
    hudAccent: '#38bdf8',
    hudBorder: 'rgba(255,255,255,0.12)',
    oceanTint: 0.16,
  },
  {
    id: 'paradox-parchment',
    name: 'Paradox Parchment',
    atmosphere: '#e6c27a',
    deep: '#2b2418',
    shallow: '#5f4d32',
    grid: '#b59358',
    land: '#8a7654',
    borderOuter: '#1c1208',
    borderInner: '#cdb588',
    borderProvince: '#3c2a15',
    bgInner: '#241c11',
    bgOuter: '#0a0704',
    hudAccent: '#eab308',
    hudBorder: 'rgba(234,194,122,0.28)',
    oceanTint: 0.62,
  },
  {
    id: 'tactical-neon',
    name: 'Tactical Neon',
    atmosphere: '#22d3ee',
    deep: '#020810',
    shallow: '#083344',
    grid: '#22d3ee',
    land: '#1e293b',
    borderOuter: '#020617',
    borderInner: '#38bdf8',
    borderProvince: '#f59e0b',
    bgInner: '#051923',
    bgOuter: '#010408',
    hudAccent: '#22d3ee',
    hudBorder: 'rgba(34,211,238,0.26)',
    oceanTint: 0.48,
  },
  {
    id: 'imperial-crimson',
    name: 'Imperial Crimson',
    atmosphere: '#f59e0b',
    deep: '#19080c',
    shallow: '#45121d',
    grid: '#e5a93b',
    land: '#351c20',
    borderOuter: '#120306',
    borderInner: '#d4a64a',
    borderProvince: '#7f1d1d',
    bgInner: '#210a0f',
    bgOuter: '#070203',
    hudAccent: '#f59e0b',
    hudBorder: 'rgba(245,158,11,0.28)',
    oceanTint: 0.56,
  },
  {
    id: 'winter-campaign',
    name: 'Winter Campaign',
    atmosphere: '#cfe9ff',
    deep: '#0d1926',
    shallow: '#2b4a66',
    grid: '#b7d7f2',
    land: '#445463',
    borderOuter: '#0b1220',
    borderInner: '#9dbbd4',
    borderProvince: '#1e3a5f',
    bgInner: '#132232',
    bgOuter: '#050a12',
    hudAccent: '#93c5fd',
    hudBorder: 'rgba(191,219,254,0.26)',
    oceanTint: 0.52,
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

export const themeById = (id: ThemeId): AtmosphereTheme =>
  THEMES.find((t) => t.id === id) ?? THEMES[0];
export const badgeById = (id: BadgeId): BadgeDef | undefined => BADGES.find((b) => b.id === id);
export const rippleById = (id: RippleStyle): RippleDef => RIPPLES.find((r) => r.id === id) ?? RIPPLES[0];
