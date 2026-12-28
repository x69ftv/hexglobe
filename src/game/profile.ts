import { createStore } from '../lib/store';
import type { BadgeId, RippleStyle, ThemeId } from './cosmetics';
import type { AbilityId } from './abilities';
import type { Difficulty, SaveSlotId } from './saveManager';
import type { ChatMessage, ConnectionState } from './WebSocketGameStateAdapter';
import type { FactionId } from './types';

export type GameMode = 'menu' | 'singleplayer' | 'multiplayer';
export type LeaderboardSort = 'tiles' | 'value';

export interface Profile {
  factionId: FactionId | null;
  playerName: string;
  totalCaptures: number;
  provincesConquered: number;
  shieldsPlaced: number;
  quizzesWon: number;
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
  bordersVisible: boolean;
}

export const DEFAULT_PROFILE: Profile = {
  factionId: null,
  playerName: 'Commander',
  totalCaptures: 0,
  provincesConquered: 0,
  shieldsPlaced: 0,
  quizzesWon: 0,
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
  bordersVisible: true,
};

export const profileStore = createStore<Profile>(DEFAULT_PROFILE, { persistKey: 'hexglobe.profile.v3' });

export interface Toast {
  id: number;
  title: string;
  body: string;
  color?: string;
  kind?: 'default' | 'province' | 'shield';
}

export interface FlyTarget {
  lat: number;
  lng: number;
  distance?: number;
  seq: number;
}

export interface QuizQuestion {
  id: string;
  category: string;
  prompt: string;
  flagCode?: string | null;
  options: string[];
  answer?: number;
}

export interface QuizRewardItem {
  kind: 'ability' | 'tokens';
  ability?: AbilityId;
  amount?: number;
}

export interface SoloQuizState {
  phase: 'ready' | 'active' | 'result';
  question: QuizQuestion;
  endsAt: number;
  selected: number | null;
  correct: boolean | null;
  reward: QuizRewardItem | null;
}

export interface MegaStanding {
  id: string;
  name: string;
  countryId: number;
  score: number;
}

export interface MegaQuizState {
  phase: 'countdown' | 'question' | 'results';
  eventId: string;
  joined: boolean;
  startsAt?: number;
  qIdx?: number;
  total: number;
  question?: QuizQuestion;
  endsAt?: number;
  selected?: number | null;
  lastCorrect?: boolean | null;
  lastCorrectIndex?: number;
  myScore: number;
  standings?: MegaStanding[];
  winnerCount?: number;
  isTie?: boolean;
  rewardMultiplier?: number;
  rewards?: QuizRewardItem[];
}

export interface Session {
  mode: GameMode;
  activeSlot: SaveSlotId | null;
  difficulty: Difficulty;
  aiCount: number;
  lastSavedAt: number | null;
  connection: ConnectionState;
  // Click energy (80 base + max 40 from Click Tank = 120 cap)
  clicks: number;
  maxClicks: number;
  regenRate: number;
  underdogBoost: number;
  overchargeUntil: number;
  fillFlashSeq: number;
  // Abilities & Chat
  armedAbility: AbilityId | null;
  cooldowns: Record<AbilityId, number>;
  chatMessages: ChatMessage[];
  chatOpen: boolean;
  chatUnread: number;
  chatCooldownUntil: number;
  // Quizzes
  soloQuiz: SoloQuizState | null;
  megaQuiz: MegaQuizState | null;
  // UI & HUD
  leaderboardSort: LeaderboardSort;
  zoomDist: number;
  streak: number;
  lastTapAt: number;
  hoverTile: number;
  pickerOpen: boolean;
  pauseOpen: boolean;
  settingsOpen: boolean;
  leaderboardExpanded: boolean;
  fps: number;
  toasts: Toast[];
  flyTarget: FlyTarget | null;
}

export const sessionStore = createStore<Session>({
  mode: 'menu',
  activeSlot: null,
  difficulty: 'normal',
  aiCount: 24,
  lastSavedAt: null,
  connection: { status: 'offline', online: 0 },
  clicks: 80,
  maxClicks: 80,
  regenRate: 1.0,
  underdogBoost: 0,
  overchargeUntil: 0,
  fillFlashSeq: 0,
  armedAbility: null,
  cooldowns: { bomb: 0, fill: 0, shield: 0, spear: 0, overcharge: 0 },
  chatMessages: [],
  chatOpen: false,
  chatUnread: 0,
  chatCooldownUntil: 0,
  soloQuiz: null,
  megaQuiz: null,
  leaderboardSort: 'tiles',
  zoomDist: 4.3,
  streak: 0,
  lastTapAt: 0,
  hoverTile: -1,
  pickerOpen: false,
  pauseOpen: false,
  settingsOpen: false,
  leaderboardExpanded: false,
  fps: 60,
  toasts: [],
  flyTarget: null,
});
