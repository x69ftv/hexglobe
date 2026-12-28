import { GLOBE_RADIUS } from '../globe/geo';
import { createStore } from '../lib/store';
import type { BadgeId, RippleStyle, ThemeId } from './cosmetics';
import type { AbilityId } from './abilities';
import type { Difficulty, SaveSlotId } from './saveManager';
import type { ActiveFormation, FactionId } from './types';
import type { ChatMessage, ConnectionState } from './WebSocketGameStateAdapter';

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
  themes: ['orbital-dark'],
  badges: [],
  ripple: 'ring',
  theme: 'orbital-dark',
  muted: false,
  botsEnabled: true,
  bordersVisible: true,
};

export const profileStore = createStore<Profile>(DEFAULT_PROFILE, { persistKey: 'hexglobe.profile.v4' });

export interface Toast {
  id: number;
  title: string;
  body: string;
  color?: string;
  kind?: 'default' | 'province' | 'shield' | 'formation' | 'collapse' | 'auth';
}

export interface WarFeedEntry {
  id: number;
  kind: 'capture' | 'shield' | 'formation' | 'collapse' | 'quiz';
  text: string;
  countryId?: number;
  formableId?: string;
  at: number;
}

export interface GlobalAlert {
  id: number;
  kind: 'formation' | 'collapse';
  title: string;
  subtitle: string;
  formableId?: string;
  color: string;
}

export interface QuizProvinceTarget {
  id: number;
  name: string;
  lat: number;
  lng: number;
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
  province?: QuizProvinceTarget | null;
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
  province?: QuizProvinceTarget | null;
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
  blockedReason: string | null;
  // Troops / clicks (guests hard-capped at 40)
  clicks: number;
  maxClicks: number;
  regenRate: number;
  underdogBoost: number;
  overchargeUntil: number;
  fillFlashSeq: number;
  // Formables & collapse
  activeFormations: Record<number, ActiveFormation>;
  formationCooldowns: Record<number, number>;
  // Abilities & Chat / Events
  armedAbility: AbilityId | null;
  cooldowns: Record<AbilityId, number>;
  actionCooldownUntil: number;
  chatMessages: ChatMessage[];
  eventFeed: WarFeedEntry[];
  chatTab: 'chat' | 'events';
  chatOpen: boolean;
  chatUnread: number;
  eventsUnread: number;
  chatCooldownUntil: number;
  chatError: string | null;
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
  formationsOpen: boolean;
  accountOpen: boolean;
  shopOpen: boolean;
  leaderboardExpanded: boolean;
  fps: number;
  toasts: Toast[];
  warFeed: WarFeedEntry[];
  warTickerOpen: boolean;
  globalAlert: GlobalAlert | null;
  flyTarget: FlyTarget | null;
}

export const sessionStore = createStore<Session>({
  mode: 'menu',
  activeSlot: null,
  difficulty: 'normal',
  aiCount: 24,
  lastSavedAt: null,
  connection: { status: 'offline', online: 0 },
  blockedReason: null,
  clicks: 40,
  maxClicks: 40,
  regenRate: 1.0,
  underdogBoost: 0,
  overchargeUntil: 0,
  fillFlashSeq: 0,
  activeFormations: {},
  formationCooldowns: {},
  armedAbility: null,
  cooldowns: { bomb: 0, fill: 0, shield: 0, spear: 0, overcharge: 0 },
  actionCooldownUntil: 0,
  chatMessages: [],
  eventFeed: [],
  chatTab: 'chat',
  chatOpen: false,
  chatUnread: 0,
  eventsUnread: 0,
  chatCooldownUntil: 0,
  chatError: null,
  soloQuiz: null,
  megaQuiz: null,
  leaderboardSort: 'tiles',
  zoomDist: GLOBE_RADIUS * 2.15,
  streak: 0,
  lastTapAt: 0,
  hoverTile: -1,
  pickerOpen: false,
  pauseOpen: false,
  settingsOpen: false,
  formationsOpen: false,
  accountOpen: false,
  shopOpen: false,
  leaderboardExpanded: false,
  fps: 60,
  toasts: [],
  warFeed: [],
  warTickerOpen: false,
  globalAlert: null,
  flyTarget: null,
});

export type ExclusiveDrawer = 'formations' | 'chat' | 'leaderboard' | 'shop' | 'account' | 'settings' | null;

/** Opens one HUD drawer/modal at a time so mobile & desktop stay clean and uncrowded. */
export function openExclusiveDrawer(target: ExclusiveDrawer): void {
  const s = sessionStore.get();
  const next = (key: Exclude<ExclusiveDrawer, null>, cur: boolean) => (target === key ? !cur : false);
  sessionStore.set({
    formationsOpen: next('formations', s.formationsOpen),
    chatOpen: next('chat', s.chatOpen),
    chatUnread: target === 'chat' && !s.chatOpen && s.chatTab === 'chat' ? 0 : s.chatUnread,
    eventsUnread: target === 'chat' && !s.chatOpen && s.chatTab === 'events' ? 0 : s.eventsUnread,
    chatError: target === 'chat' ? null : s.chatError,
    leaderboardExpanded: next('leaderboard', s.leaderboardExpanded),
    shopOpen: next('shop', s.shopOpen),
    accountOpen: next('account', s.accountOpen),
    settingsOpen: next('settings', s.settingsOpen),
    pauseOpen: false,
  });
}
