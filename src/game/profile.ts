import { createStore } from '../lib/store';
import type { BadgeId, RippleStyle, ThemeId } from './cosmetics';
import type { FactionId } from './types';

export interface Profile {
  factionId: FactionId | null;
  totalCaptures: number;
  bestStreak: number;
  bestTerritory: number;
  regionsCaptured: number[];
  questsNotified: string[];
  questsClaimed: string[];
  ripples: RippleStyle[];
  themes: ThemeId[];
  badges: BadgeId[];
  ripple: RippleStyle;
  theme: ThemeId;
  muted: boolean;
  botsEnabled: boolean;
}

export const DEFAULT_PROFILE: Profile = {
  factionId: null,
  totalCaptures: 0,
  bestStreak: 0,
  bestTerritory: 0,
  regionsCaptured: [],
  questsNotified: [],
  questsClaimed: [],
  ripples: ['ring'],
  themes: ['abyss'],
  badges: [],
  ripple: 'ring',
  theme: 'abyss',
  muted: false,
  botsEnabled: true,
};

export const profileStore = createStore<Profile>(DEFAULT_PROFILE, { persistKey: 'hexglobe.profile.v1' });

export interface Toast {
  id: number;
  title: string;
  body: string;
  color?: string;
}

export interface Session {
  streak: number;
  /** performance.now() of the last tap, drives the streak decay bar. */
  lastTapAt: number;
  hoverTile: number;
  pickerOpen: boolean;
  toasts: Toast[];
}

export const sessionStore = createStore<Session>({
  streak: 0,
  lastTapAt: 0,
  hoverTile: -1,
  pickerOpen: false,
  toasts: [],
});
