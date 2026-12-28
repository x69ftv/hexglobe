import { createStore } from '../lib/store';
import { ABILITY_BY_ID, MAX_PLAYER_SHIELDS, type AbilityId } from './abilities';

export const BASE_MAX_CLICKS = 80;
export const GUEST_MAX_TROOPS = 40;
export const BASE_REGEN_PER_SEC = 1.0;
export const MAX_UNDERDOG_BOOST = 0.35;
/** Harder, toned-down upgrade caps: Click Tank max +40 (120 total), Regen max +0.20/s. */
export const MAX_CLICK_TANK_LEVEL = 8;
export const MAX_REGEN_LEVEL = 10;

export interface MilestoneTiers {
  captures: number;
  regions: number;
  territory: number;
}

export interface EconomyState {
  tokens: number;
  /** Accumulates land-value-weighted captures toward +1 Token per 8.0 units. */
  captureDrip: number;
  /** Accumulates passive land-value-weighted holding time toward slow Token drips. */
  holdDripSec: number;
  clickTankLevel: number;
  regenLevel: number;
  abilities: Record<AbilityId, number>;
  milestoneTiers: MilestoneTiers;
}

export const DEFAULT_ECONOMY: EconomyState = {
  tokens: 50,
  captureDrip: 0,
  holdDripSec: 0,
  clickTankLevel: 0,
  regenLevel: 0,
  abilities: {
    bomb: 1,
    fill: 1,
    shield: 12,
    spear: 1,
    overcharge: 1,
  },
  milestoneTiers: {
    captures: 0,
    regions: 0,
    territory: 0,
  },
};

export const economyStore = createStore<EconomyState>(DEFAULT_ECONOMY, {
  persistKey: 'hexglobe.economy.v2',
});

/** +5 max clicks per level, capped at +40 (120 total); Guests are hard-capped at 40 troops. */
export function getMaxClicks(e: EconomyState = economyStore.get(), isGuest = false): number {
  const normal = BASE_MAX_CLICKS + Math.min(e.clickTankLevel, MAX_CLICK_TANK_LEVEL) * 5;
  return isGuest ? Math.min(GUEST_MAX_TROOPS, normal) : normal;
}

/** Steep 1.85^level cost curve so upgrades require sustained long-term play. */
export function clickTankCost(level: number): number {
  return Math.round(140 * Math.pow(1.85, level));
}

export function regenTuningCost(level: number): number {
  return Math.round(200 * Math.pow(1.85, level));
}

/** +0.02 clicks/sec per level, capped at +0.20/s total. */
export function computeRegenRate(
  countryShare: number,
  regenLevel: number,
  overcharged: boolean,
): { total: number; base: number; underdogBoost: number; upgradeBoost: number } {
  const underdogBoost = countryShare < 0.01 ? MAX_UNDERDOG_BOOST * (1 - Math.max(0, countryShare) / 0.01) : 0;
  const upgradeBoost = Math.min(regenLevel, MAX_REGEN_LEVEL) * 0.02;
  const raw = BASE_REGEN_PER_SEC + underdogBoost + upgradeBoost;
  return {
    total: overcharged ? raw * 2 : raw,
    base: BASE_REGEN_PER_SEC,
    underdogBoost,
    upgradeBoost,
  };
}

export const CAPTURE_TIERS = [
  { target: 40, reward: 30 },
  { target: 120, reward: 55 },
  { target: 300, reward: 85 },
  { target: 750, reward: 130 },
  { target: 1600, reward: 190 },
  { target: 3500, reward: 280 },
];

export const REGION_TIERS = [
  { target: 2, reward: 30 },
  { target: 4, reward: 60 },
  { target: 6, reward: 110 },
  { target: 7, reward: 180 },
];

export const TERRITORY_TIERS = [
  { target: 15, reward: 30 },
  { target: 45, reward: 60 },
  { target: 110, reward: 100 },
  { target: 260, reward: 160 },
  { target: 600, reward: 250 },
];

export interface ActiveMilestone {
  key: keyof MilestoneTiers;
  title: string;
  description: string;
  progress: number;
  target: number;
  reward: number;
  complete: boolean;
  maxed: boolean;
}

export function getActiveMilestones(
  totalCaptures: number,
  regionsCount: number,
  bestTerritory: number,
  tiers: MilestoneTiers = economyStore.get().milestoneTiers,
): ActiveMilestone[] {
  const cTier = CAPTURE_TIERS[Math.min(tiers.captures, CAPTURE_TIERS.length - 1)];
  const cMaxed = tiers.captures >= CAPTURE_TIERS.length;
  const rTier = REGION_TIERS[Math.min(tiers.regions, REGION_TIERS.length - 1)];
  const rMaxed = tiers.regions >= REGION_TIERS.length;
  const tTier = TERRITORY_TIERS[Math.min(tiers.territory, TERRITORY_TIERS.length - 1)];
  const tMaxed = tiers.territory >= TERRITORY_TIERS.length;

  return [
    {
      key: 'captures',
      title: 'Expansionist',
      description: cMaxed ? 'All capture tiers cleared' : `Claim ${cTier.target.toLocaleString()} total tiles`,
      progress: cMaxed ? cTier.target : Math.min(totalCaptures, cTier.target),
      target: cTier.target,
      reward: cTier.reward,
      complete: !cMaxed && totalCaptures >= cTier.target,
      maxed: cMaxed,
    },
    {
      key: 'regions',
      title: 'World Traveler',
      description: rMaxed ? 'All continent tiers cleared' : `Capture land across ${rTier.target} continents`,
      progress: rMaxed ? rTier.target : Math.min(regionsCount, rTier.target),
      target: rTier.target,
      reward: rTier.reward,
      complete: !rMaxed && regionsCount >= rTier.target,
      maxed: rMaxed,
    },
    {
      key: 'territory',
      title: 'Connected Empire',
      description: tMaxed ? 'All territory tiers cleared' : `Connect ${tTier.target.toLocaleString()} adjacent tiles`,
      progress: tMaxed ? tTier.target : Math.min(bestTerritory, tTier.target),
      target: tTier.target,
      reward: tTier.reward,
      complete: !tMaxed && bestTerritory >= tTier.target,
      maxed: tMaxed,
    },
  ];
}

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  icon: 'crown' | 'flag' | 'globe' | 'shield' | 'sparkles' | 'flame';
  unlocked: (stats: AchievementStats) => boolean;
}

export interface AchievementStats {
  totalCaptures: number;
  provincesConquered: number;
  shieldsPlaced: number;
  quizzesWon: number;
  bestStreak: number;
  regionsCount: number;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-province', name: 'Governor', description: 'Conquer your first full province', icon: 'flag', unlocked: (s) => s.provincesConquered >= 1 },
  { id: 'fortress', name: 'Fortress Builder', description: 'Place 15 shield layers', icon: 'shield', unlocked: (s) => s.shieldsPlaced >= 15 },
  { id: 'scholar', name: 'Cartographer Mind', description: 'Win 3 quizzes', icon: 'sparkles', unlocked: (s) => s.quizzesWon >= 3 },
  { id: 'hot-hand', name: 'Rapid Hand', description: 'Reach a 20-tap streak', icon: 'flame', unlocked: (s) => s.bestStreak >= 20 },
  { id: 'global', name: 'Global Footprint', description: 'Hold land on 5 continents', icon: 'globe', unlocked: (s) => s.regionsCount >= 5 },
  { id: 'sovereign', name: 'Sovereign', description: 'Capture 500 total tiles', icon: 'crown', unlocked: (s) => s.totalCaptures >= 500 },
];

export function addTokens(amount: number): void {
  if (amount <= 0) return;
  economyStore.set((s) => ({ tokens: Math.round(s.tokens + amount) }));
}

export function addAbility(id: AbilityId, count = 1): void {
  economyStore.set((s) => {
    const cur = s.abilities[id] ?? 0;
    const next = id === 'shield' ? Math.min(MAX_PLAYER_SHIELDS, cur + count) : cur + count;
    return { abilities: { ...s.abilities, [id]: next } };
  });
}

export function consumeAbility(id: AbilityId): boolean {
  const s = economyStore.get();
  if ((s.abilities[id] ?? 0) <= 0) return false;
  economyStore.set({
    abilities: { ...s.abilities, [id]: s.abilities[id] - 1 },
  });
  return true;
}

/** Slow tightened capture drip: +1 Token per 8.0 land-value units (~4-8 tiles). */
export function recordCaptureDrip(landValueMult = 1.0): boolean {
  const s = economyStore.get();
  const next = s.captureDrip + landValueMult;
  if (next >= 8.0) {
    economyStore.set({ captureDrip: next - 8.0, tokens: s.tokens + 1 });
    return true;
  }
  s.captureDrip = next;
  return false;
}

/** Slow passive drip weighted by total held Land Value. */
export function tickHoldDrip(weightedLandValue: number, dtSec: number): void {
  if (weightedLandValue <= 0) return;
  const s = economyStore.get();
  const ratePerSec = Math.min(0.06, 0.004 + weightedLandValue / 14000);
  const next = s.holdDripSec + ratePerSec * dtSec;
  if (next >= 1) {
    const whole = Math.floor(next);
    economyStore.set({ holdDripSec: next - whole, tokens: s.tokens + whole });
  } else {
    s.holdDripSec = next;
  }
}

export function buyClickTank(): boolean {
  const s = economyStore.get();
  if (s.clickTankLevel >= MAX_CLICK_TANK_LEVEL) return false;
  const cost = clickTankCost(s.clickTankLevel);
  if (s.tokens < cost) return false;
  economyStore.set({ tokens: s.tokens - cost, clickTankLevel: s.clickTankLevel + 1 });
  return true;
}

export function buyRegenTuning(): boolean {
  const s = economyStore.get();
  if (s.regenLevel >= MAX_REGEN_LEVEL) return false;
  const cost = regenTuningCost(s.regenLevel);
  if (s.tokens < cost) return false;
  economyStore.set({ tokens: s.tokens - cost, regenLevel: s.regenLevel + 1 });
  return true;
}

export function buyAbility(id: AbilityId): boolean {
  const def = ABILITY_BY_ID.get(id);
  if (!def) return false;
  const s = economyStore.get();
  const cur = s.abilities[id] ?? 0;
  if (id === 'shield' && cur >= MAX_PLAYER_SHIELDS) return false;
  if (s.tokens < def.cost) return false;
  economyStore.set({
    tokens: s.tokens - def.cost,
    abilities: { ...s.abilities, [id]: cur + 1 },
  });
  return true;
}

export function claimMilestone(key: keyof MilestoneTiers, progress: number): number {
  const s = economyStore.get();
  const table = key === 'captures' ? CAPTURE_TIERS : key === 'regions' ? REGION_TIERS : TERRITORY_TIERS;
  const idx = s.milestoneTiers[key];
  if (idx >= table.length) return 0;
  const tier = table[idx];
  if (progress < tier.target) return 0;
  economyStore.set({
    tokens: s.tokens + tier.reward,
    milestoneTiers: { ...s.milestoneTiers, [key]: idx + 1 },
  });
  return tier.reward;
}
