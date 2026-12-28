import { gridDisk } from 'h3-js';
import { FACTIONS } from './factions';
import type { GameStateAdapter } from './GameStateAdapter';
import type { FactionId } from './types';

const FRONTIER_CAP = 500;
const COLONY_CHANCE = 0.012;

/**
 * Lightweight local "other players" simulation. Each bot faction grows from a frontier
 * sample of its own tiles, preferring unclaimed neighbours and occasionally contesting
 * borders, so the map organically fills with blobs that push against each other.
 */
export class BotSimulator {
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly frontiers = new Map<FactionId, number[]>();

  constructor(
    private readonly adapter: GameStateAdapter,
    private readonly playerFaction: () => FactionId | null,
    private readonly intervalMs = 110,
  ) {}

  get enabled(): boolean {
    return this.timer !== null;
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    if (on) {
      this.rebuild();
      this.timer = setInterval(() => this.tick(), this.intervalMs);
    } else {
      clearInterval(this.timer!);
      this.timer = null;
    }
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
      // Reservoir sampling keeps a uniform sample of each faction's tiles.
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
    const steps = Math.random() < 0.35 ? 2 : 1;
    for (let s = 0; s < steps; s++) this.step();
  }

  private step(): void {
    const player = this.playerFaction();
    const bots = FACTIONS.filter((f) => f.id !== player);
    const fid = bots[(Math.random() * bots.length) | 0].id;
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
      const target = this.pickNeighbor(tile, fid, player);
      if (target === -2) {
        swapRemove(list, k); // fully interior tile
        continue;
      }
      if (target < 0) continue;
      this.adapter.claim(target, fid, { source: 'bot' });
      this.remember(list, target);
      return;
    }
  }

  private pickNeighbor(tile: number, fid: FactionId, player: FactionId | null): number {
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
    const contest = this.adapter.ownerOf(e) === player ? 0.1 : 0.3;
    return Math.random() < contest ? e : -1;
  }

  private seed(fid: FactionId, list: number[]): void {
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
