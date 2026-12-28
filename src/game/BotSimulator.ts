import { gridDisk } from 'h3-js';
import { FACTIONS } from './factions';
import type { GameStateAdapter } from './GameStateAdapter';
import type { Difficulty } from './saveManager';
import type { FactionId } from './types';

const FRONTIER_CAP = 500;
const HOME_SAMPLE_CAP = 40;
const COLONY_CHANCE = 0.006;

const DIFFICULTY_CFG: Record<Difficulty, { intervalMs: number; minSteps: number; extraChance: number; contestPlayer: number }> = {
  chill: { intervalMs: 240, minSteps: 1, extraChance: 0.15, contestPlayer: 0.05 },
  normal: { intervalMs: 110, minSteps: 1, extraChance: 0.65, contestPlayer: 0.12 },
  aggressive: { intervalMs: 55, minSteps: 2, extraChance: 0.9, contestPlayer: 0.28 },
};

/**
 * Single-player AI simulator. Selects `aiCount` distinct nations stratified across
 * continents. Respects hit-based shields (chips 1 layer per attack click).
 */
export class BotSimulator {
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly frontiers = new Map<FactionId, number[]>();
  private readonly homeTiles = new Map<FactionId, number[]>();
  private activePool: FactionId[] = [];
  private difficulty: Difficulty = 'normal';
  private aiCount = 24;

  constructor(
    private readonly adapter: GameStateAdapter,
    private readonly playerFaction: () => FactionId | null,
  ) {
    this.buildHomeSamples();
    this.selectRivals();
  }

  get enabled(): boolean {
    return this.timer !== null;
  }

  configure(opts: { difficulty: Difficulty; aiCount: number }): void {
    this.difficulty = opts.difficulty;
    this.aiCount = Math.max(4, Math.min(80, opts.aiCount));
    this.selectRivals();
    if (this.enabled) {
      this.stopTimer();
      this.startTimer();
    }
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    if (on) {
      this.rebuild();
      if (this.activePool.length === 0) this.selectRivals();
      this.startTimer();
    } else {
      this.stopTimer();
    }
  }

  resetPool(): void {
    this.frontiers.clear();
    this.selectRivals();
  }

  private startTimer(): void {
    const cfg = DIFFICULTY_CFG[this.difficulty];
    this.timer = setInterval(() => this.tick(), cfg.intervalMs);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private buildHomeSamples(): void {
    const { countries, countryIndices } = this.adapter.land;
    const seen = new Int32Array(countries.length);
    for (let i = 0; i < countryIndices.length; i++) {
      const ci = countryIndices[i];
      const c = countries[ci];
      if (!c || c.tiles === 0) continue;
      const k = ++seen[ci];
      let list = this.homeTiles.get(c.id);
      if (!list) this.homeTiles.set(c.id, (list = []));
      if (list.length < HOME_SAMPLE_CAP) list.push(i);
      else {
        const j = (Math.random() * k) | 0;
        if (j < HOME_SAMPLE_CAP) list[j] = i;
      }
    }
  }

  private selectRivals(): void {
    const player = this.playerFaction();
    const byRegion = new Map<number, FactionId[]>();
    for (const f of FACTIONS) {
      if (f.id === player || f.tiles < 5) continue;
      let list = byRegion.get(f.region);
      if (!list) byRegion.set(f.region, (list = []));
      list.push(f.id);
    }
    for (const [reg, list] of byRegion.entries()) {
      list.sort((a, b) => {
        const fa = FACTIONS.find((x) => x.id === a)?.tiles ?? 0;
        const fb = FACTIONS.find((x) => x.id === b)?.tiles ?? 0;
        return fb * (0.4 + Math.random()) - fa * (0.4 + Math.random());
      });
      byRegion.set(reg, list);
    }
    const regions = Array.from(byRegion.keys()).sort(() => Math.random() - 0.5);
    const chosen: FactionId[] = [];
    const cursors = new Map<number, number>();
    let added = true;
    while (chosen.length < this.aiCount && added) {
      added = false;
      for (const r of regions) {
        if (chosen.length >= this.aiCount) break;
        const list = byRegion.get(r)!;
        const idx = cursors.get(r) ?? 0;
        if (idx < list.length) {
          chosen.push(list[idx]);
          cursors.set(r, idx + 1);
          added = true;
        }
      }
    }
    this.activePool = chosen;
  }

  private rebuild(): void {
    this.frontiers.clear();
    const seen = new Map<FactionId, number>();
    const n = this.adapter.land.cells.length;
    for (let i = 0; i < n; i++) {
      const o = this.adapter.ownerOf(i);
      if (!o) continue;
      const list = this.frontier(o);
      const k = (seen.get(o) ?? 0) + 1;
      seen.set(o, k);
      if (list.length < FRONTIER_CAP) list.push(i);
      else {
        const j = (Math.random() * k) | 0;
        if (j < FRONTIER_CAP) list[j] = i;
      }
    }
  }

  private frontier(id: FactionId): number[] {
    let list = this.frontiers.get(id);
    if (!list) this.frontiers.set(id, (list = []));
    return list;
  }

  private tick(): void {
    const cfg = DIFFICULTY_CFG[this.difficulty];
    const steps = cfg.minSteps + (Math.random() < cfg.extraChance ? 1 : 0);
    for (let s = 0; s < steps; s++) this.step(cfg.contestPlayer);
  }

  private step(contestPlayer: number): void {
    if (this.activePool.length === 0) return;
    const player = this.playerFaction();
    const fid = this.activePool[(Math.random() * this.activePool.length) | 0];
    if (fid === player) return;
    const list = this.frontier(fid);

    if (list.length === 0 || Math.random() < COLONY_CHANCE) {
      this.seed(fid, list);
      return;
    }
    for (let attempt = 0; attempt < 6 && list.length; attempt++) {
      const k = (Math.random() * list.length) | 0;
      const tile = list[k];
      if (this.adapter.ownerOf(tile) !== fid) {
        swapRemove(list, k);
        continue;
      }
      const target = this.pickNeighbor(tile, fid, player, contestPlayer);
      if (target === -2) {
        swapRemove(list, k);
        continue;
      }
      if (target < 0) continue;
      const outcome = this.adapter.claimWithOutcome(target, fid, { source: 'bot' });
      if (outcome.event) this.remember(list, target);
      return;
    }
  }

  private pickNeighbor(tile: number, fid: FactionId, player: FactionId | null, contestPlayer: number): number {
    const { cells, index } = this.adapter.land;
    const free: number[] = [];
    const enemy: number[] = [];
    for (const c of gridDisk(cells[tile], 1)) {
      const j = index.get(c);
      if (j === undefined || j === tile) continue;
      const o = this.adapter.ownerOf(j);
      if (o === null) free.push(j);
      else if (o !== fid) enemy.push(j);
    }
    if (free.length) return free[(Math.random() * free.length) | 0];
    if (!enemy.length) return -2;
    const e = enemy[(Math.random() * enemy.length) | 0];
    const contest = this.adapter.ownerOf(e) === player ? contestPlayer : 0.25;
    return Math.random() < contest ? e : -1;
  }

  private seed(fid: FactionId, list: number[]): void {
    const homes = this.homeTiles.get(fid);
    if (homes && homes.length) {
      for (let i = 0; i < Math.min(8, homes.length); i++) {
        const t = homes[(Math.random() * homes.length) | 0];
        if (this.adapter.ownerOf(t) === null) {
          this.adapter.claim(t, fid, { source: 'bot' });
          this.remember(list, t);
          return;
        }
      }
    }
    const n = this.adapter.land.cells.length;
    for (let i = 0; i < 16; i++) {
      const t = (Math.random() * n) | 0;
      if (this.adapter.ownerOf(t) === null) {
        this.adapter.claim(t, fid, { source: 'bot' });
        this.remember(list, t);
        return;
      }
    }
  }

  private remember(list: number[], tile: number): void {
    if (list.length < FRONTIER_CAP) list.push(tile);
    else list[(Math.random() * FRONTIER_CAP) | 0] = tile;
  }
}

function swapRemove(list: number[], k: number): void {
  list[k] = list[list.length - 1];
  list.pop();
}
