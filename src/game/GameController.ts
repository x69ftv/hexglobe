import { gridDisk } from 'h3-js';
import { sound } from '../audio/soundEngine';
import type { BotSimulator } from './BotSimulator';
import type { RippleStyle, ThemeId } from './cosmetics';
import { factionById } from './factions';
import type { GameStateAdapter } from './GameStateAdapter';
import { profileStore, sessionStore, type Profile } from './profile';
import { isQuestComplete, QUESTS } from './quests';
import type { FactionId } from './types';

export const STREAK_WINDOW_MS = 1100;
const TERRITORY_SCAN_CAP = 600;

export interface TapResult {
  factionId: FactionId;
  streak: number;
  captured: boolean;
}

let toastId = 1;

/** Orchestrates input -> state -> feedback. Owns no rendering. */
export class GameController {
  private lastTapAt = 0;
  private streakTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    readonly adapter: GameStateAdapter,
    readonly bots: BotSimulator,
  ) {
    const p = profileStore.get();
    sound.setMuted(p.muted);
    bots.setEnabled(p.botsEnabled);
    if (!p.factionId) sessionStore.set({ pickerOpen: true });
  }

  get land() {
    return this.adapter.land;
  }

  handleTap(tileIndex: number): TapResult | null {
    const p = profileStore.get();
    const fid = p.factionId;
    if (!fid) {
      sessionStore.set({ pickerOpen: true });
      return null;
    }

    const now = performance.now();
    const streak = now - this.lastTapAt < STREAK_WINDOW_MS ? sessionStore.get().streak + 1 : 1;
    this.lastTapAt = now;
    clearTimeout(this.streakTimer);
    this.streakTimer = setTimeout(() => sessionStore.set({ streak: 0 }), STREAK_WINDOW_MS + 60);

    const previous = this.adapter.ownerOf(tileIndex);
    this.adapter.claim(tileIndex, fid, { source: 'player' });
    const captured = previous !== fid;

    const patch: Partial<Profile> = {};
    if (streak > p.bestStreak) patch.bestStreak = streak;
    if (captured) {
      patch.totalCaptures = p.totalCaptures + 1;
      const region = this.land.regions[tileIndex];
      if (!p.regionsCaptured.includes(region)) patch.regionsCaptured = [...p.regionsCaptured, region];
      const size = this.territorySize(tileIndex, fid);
      if (size > p.bestTerritory) patch.bestTerritory = size;
    }
    if (Object.keys(patch).length) profileStore.set(patch);
    sessionStore.set({ streak, lastTapAt: now });

    sound.pop(streak, captured);
    this.checkQuests();
    return { factionId: fid, streak, captured };
  }

  /** Size of the connected same-faction component containing `start` (BFS over h3.gridDisk). */
  territorySize(start: number, fid: FactionId): number {
    const { cells, index } = this.land;
    const seen = new Set<number>([start]);
    const queue = [start];
    while (queue.length && seen.size < TERRITORY_SCAN_CAP) {
      const cur = queue.pop()!;
      for (const c of gridDisk(cells[cur], 1)) {
        const j = index.get(c);
        if (j === undefined || seen.has(j) || this.adapter.ownerOf(j) !== fid) continue;
        seen.add(j);
        queue.push(j);
      }
    }
    return seen.size;
  }

  claimQuest(id: string): void {
    const p = profileStore.get();
    const q = QUESTS.find((x) => x.id === id);
    if (!q || !isQuestComplete(q, p) || p.questsClaimed.includes(id)) return;
    const { ripple, theme, badge } = q.reward;
    profileStore.set({
      questsClaimed: [...p.questsClaimed, id],
      ripples: ripple && !p.ripples.includes(ripple) ? [...p.ripples, ripple] : p.ripples,
      themes: theme && !p.themes.includes(theme) ? [...p.themes, theme] : p.themes,
      badges: badge && !p.badges.includes(badge) ? [...p.badges, badge] : p.badges,
      // Equip new cosmetics immediately so the unlock is felt.
      ripple: ripple ?? p.ripple,
      theme: theme ?? p.theme,
    });
    sound.reward();
  }

  setFaction(id: FactionId): void {
    profileStore.set({ factionId: id });
    sessionStore.set({ pickerOpen: false, streak: 0 });
    sound.tick();
  }

  setTheme(id: ThemeId): void {
    if (!profileStore.get().themes.includes(id)) return;
    profileStore.set({ theme: id });
    sound.tick();
  }

  setRipple(id: RippleStyle): void {
    if (!profileStore.get().ripples.includes(id)) return;
    profileStore.set({ ripple: id });
    sound.tick();
  }

  toggleMute(): void {
    const muted = !profileStore.get().muted;
    profileStore.set({ muted });
    sound.setMuted(muted);
    if (!muted) sound.tick();
  }

  toggleBots(): void {
    const botsEnabled = !profileStore.get().botsEnabled;
    profileStore.set({ botsEnabled });
    this.bots.setEnabled(botsEnabled);
    sound.tick();
  }

  dispose(): void {
    this.bots.setEnabled(false);
    this.adapter.disconnect();
    clearTimeout(this.streakTimer);
  }

  private checkQuests(): void {
    const p = profileStore.get();
    const fresh = QUESTS.filter((q) => isQuestComplete(q, p) && !p.questsNotified.includes(q.id));
    if (!fresh.length) return;
    const color = factionById(p.factionId)?.color;
    profileStore.set({ questsNotified: [...p.questsNotified, ...fresh.map((q) => q.id)] });
    const toasts = fresh.map((q) => ({ id: toastId++, title: `Quest complete · ${q.title}`, body: q.reward.label, color }));
    sessionStore.set((s) => ({ toasts: [...s.toasts, ...toasts] }));
    toasts.forEach((t) =>
      setTimeout(() => sessionStore.set((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), 4200),
    );
    sound.chime();
  }
}
