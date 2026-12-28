import type { BadgeId, RippleStyle, ThemeId } from './cosmetics';
import type { Profile } from './profile';

export interface QuestReward {
  ripple?: RippleStyle;
  theme?: ThemeId;
  badge?: BadgeId;
  label: string;
}

export interface QuestDef {
  id: string;
  title: string;
  description: string;
  target: number;
  metric: (p: Profile) => number;
  reward: QuestReward;
}

export const QUESTS: QuestDef[] = [
  {
    id: 'claim25',
    title: 'Landfall',
    description: 'Claim 25 tiles',
    target: 25,
    metric: (p) => p.totalCaptures,
    reward: { ripple: 'double', badge: 'pathfinder', label: 'Double Pulse ripple · Pathfinder badge' },
  },
  {
    id: 'connect10',
    title: 'Foothold',
    description: 'Connect 10 adjacent hexes',
    target: 10,
    metric: (p) => p.bestTerritory,
    reward: { theme: 'aurora', label: 'Aurora atmosphere' },
  },
  {
    id: 'regions3',
    title: 'Three Shores',
    description: 'Capture land across 3 continents',
    target: 3,
    metric: (p) => p.regionsCaptured.length,
    reward: { theme: 'ember', badge: 'globetrotter', label: 'Ember atmosphere · Globetrotter badge' },
  },
  {
    id: 'streak15',
    title: 'Rapid Fire',
    description: 'Reach a 15-tap streak',
    target: 15,
    metric: (p) => p.bestStreak,
    reward: { ripple: 'hex', badge: 'rapid', label: 'Hex Shock ripple · Rapid Fire badge' },
  },
  {
    id: 'connect30',
    title: 'Heartland',
    description: 'Hold a 30-hex connected territory',
    target: 30,
    metric: (p) => p.bestTerritory,
    reward: { ripple: 'shockwave', badge: 'warden', label: 'Shockwave ripple · Warden badge' },
  },
  {
    id: 'claim100',
    title: 'Centurion',
    description: 'Claim 100 tiles',
    target: 100,
    metric: (p) => p.totalCaptures,
    reward: { theme: 'glacier', badge: 'centurion', label: 'Glacier atmosphere · Centurion badge' },
  },
  {
    id: 'regions6',
    title: 'Cartographer',
    description: 'Capture land on 6 continents',
    target: 6,
    metric: (p) => p.regionsCaptured.length,
    reward: { theme: 'solar', badge: 'cartographer', label: 'Solar atmosphere · Cartographer badge' },
  },
];

export const questProgress = (q: QuestDef, p: Profile) => Math.min(q.metric(p), q.target);
export const isQuestComplete = (q: QuestDef, p: Profile) => q.metric(p) >= q.target;
export const hasUnclaimedRewards = (p: Profile) =>
  QUESTS.some((q) => isQuestComplete(q, p) && !p.questsClaimed.includes(q.id));
