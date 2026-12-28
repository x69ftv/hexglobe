import { MAX_TILE_SHIELDS } from './abilities';
import { FACTIONS, factionByCountryId, countryIdOf } from './factions';
import type { ClaimEvent, ClaimSource, FactionId, LandData, ProvinceConqueredEvent } from './types';

export type ClaimListener = (events: ClaimEvent[]) => void;
export type SnapshotListener = () => void;
export type ShieldListener = () => void;
export type ProvinceConqueredListener = (ev: ProvinceConqueredEvent) => void;

export interface ClaimOptions {
  source?: ClaimSource;
}

export interface ClaimOutcome {
  event: ClaimEvent | null;
  hitShield: boolean;
  remainingShields: number;
}

const PROVINCE_COOLDOWN_MS = 300_000; // 5 minutes anti-farm cooldown per province

/**
 * Single seam between gameplay/rendering and authoritative world state.
 * - Owners: Uint16Array of countryId (0 = unclaimed, 1..N)
 * - Shields: Uint8Array of hit-based shield layers (0..8 per tile, zero timers)
 * - Province Conquest: O(1) incremental tracking of 100% province ownership
 * - Land Value: O(1) incremental weighted score per country
 */
export interface GameStateAdapter {
  readonly land: LandData;
  readonly mode: 'local' | 'remote';
  connect(): Promise<void>;
  disconnect(): void;
  ownerOf(tileIndex: number): FactionId | null;
  countryIdOfTile(tileIndex: number): number;
  shieldOfTile(tileIndex: number): number;
  getShieldsArray(): Uint8Array;
  landValueOfTile(tileIndex: number): number; // 1.0..2.0
  /** Claims a tile or chips 1 shield off an enemy-shielded tile. */
  claim(tileIndex: number, factionId: FactionId, opts?: ClaimOptions): ClaimEvent | null;
  claimWithOutcome(tileIndex: number, factionId: FactionId, opts?: ClaimOptions): ClaimOutcome;
  /** Adds +1 hit-based shield layer (max 8/tile) to a friendly tile. */
  addShield(tileIndex: number, factionId: FactionId): boolean;
  grantProvinceShields(tiles: number[], cid: number): number;
  subscribe(listener: ClaimListener): () => void;
  subscribeSnapshot(listener: SnapshotListener): () => void;
  subscribeShields(listener: ShieldListener): () => void;
  subscribeProvinceConquered(listener: ProvinceConqueredListener): () => void;
  counts(): ReadonlyMap<FactionId, number>;
  countsByCountryId(): Int32Array;
  valueByCountryId(): Float32Array;
  totalClaimed(): number;
  exportOwners(): Uint16Array;
  exportShields(): Uint8Array;
  loadOwners(owners: Uint16Array, shields?: Uint8Array): void;
  reset(): void;
}

export class LocalGameStateAdapter implements GameStateAdapter {
  readonly mode: 'local' | 'remote' = 'local';
  protected readonly owners: Uint16Array;
  protected readonly shields: Uint8Array;
  private readonly countsArr: Int32Array;
  private readonly valuesArr: Float32Array;
  private readonly provTiles: number[][];
  private readonly provCounts: Map<number, number>[];
  private readonly provOwner: Int32Array;
  private readonly provCooldownUntil: Float64Array;
  private readonly listeners = new Set<ClaimListener>();
  private readonly snapshotListeners = new Set<SnapshotListener>();
  private readonly shieldListeners = new Set<ShieldListener>();
  private readonly provinceListeners = new Set<ProvinceConqueredListener>();
  private claimed = 0;

  constructor(readonly land: LandData) {
    const n = land.cells.length;
    const pCount = land.provinces.length;
    this.owners = new Uint16Array(n);
    this.shields = new Uint8Array(n);
    this.countsArr = new Int32Array(FACTIONS.length + 1);
    this.valuesArr = new Float32Array(FACTIONS.length + 1);

    this.provTiles = Array.from({ length: pCount }, () => []);
    this.provCounts = Array.from({ length: pCount }, () => new Map<number, number>());
    this.provOwner = new Int32Array(pCount);
    this.provCooldownUntil = new Float64Array(pCount);
    for (let i = 0; i < n; i++) {
      const pi = land.provinceIndices[i];
      if (pi < pCount) this.provTiles[pi].push(i);
    }
  }

  async connect(): Promise<void> {}
  disconnect(): void {}

  ownerOf(tileIndex: number): FactionId | null {
    const cid = this.owners[tileIndex];
    return cid > 0 ? factionByCountryId(cid)?.id ?? null : null;
  }

  countryIdOfTile(tileIndex: number): number {
    return this.owners[tileIndex] ?? 0;
  }

  shieldOfTile(tileIndex: number): number {
    return this.shields[tileIndex] ?? 0;
  }

  getShieldsArray(): Uint8Array {
    return this.shields;
  }

  landValueOfTile(tileIndex: number): number {
    return (this.land.landValues[tileIndex] ?? 10) / 10;
  }

  addShield(tileIndex: number, factionId: FactionId): boolean {
    const cid = countryIdOf(factionId);
    if (cid <= 0 || tileIndex < 0 || tileIndex >= this.owners.length) return false;
    if (this.owners[tileIndex] !== cid) return false;
    if (this.shields[tileIndex] >= MAX_TILE_SHIELDS) return false;
    this.shields[tileIndex]++;
    this.emitShields();
    return true;
  }

  grantProvinceShields(tiles: number[], cid: number): number {
    let added = 0;
    for (let i = 0; i < tiles.length; i++) {
      const idx = tiles[i];
      if (idx >= 0 && idx < this.owners.length && this.owners[idx] === cid && this.shields[idx] < MAX_TILE_SHIELDS) {
        this.shields[idx]++;
        added++;
      }
    }
    if (added > 0) this.emitShields();
    return added;
  }

  claim(tileIndex: number, factionId: FactionId, opts: ClaimOptions = {}): ClaimEvent | null {
    return this.claimWithOutcome(tileIndex, factionId, opts).event;
  }

  claimWithOutcome(tileIndex: number, factionId: FactionId, opts: ClaimOptions = {}): ClaimOutcome {
    const cid = countryIdOf(factionId);
    if (cid <= 0 || tileIndex < 0 || tileIndex >= this.owners.length) {
      return { event: null, hitShield: false, remainingShields: 0 };
    }
    const prevCid = this.owners[tileIndex];
    // Hit-based shield: attacking an enemy-shielded tile chips 1 shield instead of capturing.
    if (prevCid > 0 && prevCid !== cid && this.shields[tileIndex] > 0) {
      this.shields[tileIndex]--;
      this.emitShields();
      return { event: null, hitShield: true, remainingShields: this.shields[tileIndex] };
    }
    const ev = this.applyByCountryId(tileIndex, cid, opts.source ?? 'player', this.mode === 'local');
    if (ev) this.emit([ev]);
    return { event: ev, hitShield: false, remainingShields: this.shields[tileIndex] };
  }

  subscribe(listener: ClaimListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  subscribeSnapshot(listener: SnapshotListener): () => void {
    this.snapshotListeners.add(listener);
    return () => this.snapshotListeners.delete(listener);
  }

  subscribeShields(listener: ShieldListener): () => void {
    this.shieldListeners.add(listener);
    return () => this.shieldListeners.delete(listener);
  }

  subscribeProvinceConquered(listener: ProvinceConqueredListener): () => void {
    this.provinceListeners.add(listener);
    return () => this.provinceListeners.delete(listener);
  }

  counts(): ReadonlyMap<FactionId, number> {
    const m = new Map<FactionId, number>();
    for (let i = 0; i < FACTIONS.length; i++) {
      const f = FACTIONS[i];
      const n = this.countsArr[f.countryId];
      if (n > 0) m.set(f.id, n);
    }
    return m;
  }

  countsByCountryId(): Int32Array {
    return this.countsArr;
  }

  valueByCountryId(): Float32Array {
    return this.valuesArr;
  }

  totalClaimed(): number {
    return this.claimed;
  }

  exportOwners(): Uint16Array {
    return new Uint16Array(this.owners);
  }

  exportShields(): Uint8Array {
    return new Uint8Array(this.shields);
  }

  loadOwners(next: Uint16Array, nextShields?: Uint8Array): void {
    if (next.length !== this.owners.length) return;
    this.owners.set(next);
    if (nextShields && nextShields.length === this.shields.length) {
      this.shields.set(nextShields);
    } else {
      this.shields.fill(0);
    }
    this.rebuildCounts();
    this.emitSnapshot();
    this.emitShields();
  }

  reset(): void {
    this.owners.fill(0);
    this.shields.fill(0);
    this.provCooldownUntil.fill(0);
    this.rebuildCounts();
    this.emitSnapshot();
    this.emitShields();
  }

  protected applyByCountryId(
    tileIndex: number,
    cid: number,
    source: ClaimSource,
    checkProvince = false,
  ): ClaimEvent | null {
    if (tileIndex < 0 || tileIndex >= this.owners.length) return null;
    const f = factionByCountryId(cid);
    if (!f) return null;
    const prevCid = this.owners[tileIndex];
    const val = (this.land.landValues[tileIndex] ?? 10) / 10;

    if (prevCid !== cid) {
      if (prevCid > 0) {
        this.countsArr[prevCid]--;
        this.valuesArr[prevCid] = Math.max(0, this.valuesArr[prevCid] - val);
      } else {
        this.claimed++;
      }
      this.countsArr[cid]++;
      this.valuesArr[cid] += val;
      this.owners[tileIndex] = cid;

      // Update incremental O(1) province ownership counts.
      const pi = this.land.provinceIndices[tileIndex];
      if (pi < this.provCounts.length) {
        const map = this.provCounts[pi];
        if (prevCid > 0) {
          const pc = (map.get(prevCid) ?? 1) - 1;
          if (pc <= 0) map.delete(prevCid);
          else map.set(prevCid, pc);
        }
        const nc = (map.get(cid) ?? 0) + 1;
        map.set(cid, nc);

        const totalTiles = this.provTiles[pi].length;
        if (checkProvince && totalTiles > 0 && nc === totalTiles) {
          if (this.provOwner[pi] !== cid) {
            this.provOwner[pi] = cid;
            const now = Date.now();
            if (now >= this.provCooldownUntil[pi]) {
              this.provCooldownUntil[pi] = now + PROVINCE_COOLDOWN_MS;
              const pDef = this.land.provinces[pi];
              const bonusTokens = Math.max(8, Math.min(45, Math.round(totalTiles * (pDef?.avgValue ?? 1) * 0.65)));
              const tiles = this.provTiles[pi];
              this.grantProvinceShields(tiles, cid);
              this.provinceListeners.forEach((l) =>
                l({ provinceId: pi, provinceName: pDef?.name ?? 'Province', countryId: cid, bonusTokens, tiles }),
              );
            }
          }
        } else if (this.provOwner[pi] === prevCid && prevCid !== cid) {
          this.provOwner[pi] = 0;
        }
      }
    }

    return {
      tileIndex,
      cell: this.land.cells[tileIndex],
      factionId: f.id,
      countryId: cid,
      previous: prevCid > 0 ? factionByCountryId(prevCid)?.id ?? null : null,
      previousCountryId: prevCid,
      source,
      at: Date.now(),
    };
  }

  protected emit(events: ClaimEvent[]): void {
    this.listeners.forEach((l) => l(events));
  }

  protected emitSnapshot(): void {
    this.snapshotListeners.forEach((l) => l());
  }

  protected emitShields(): void {
    this.shieldListeners.forEach((l) => l());
  }

  protected rebuildCounts(): void {
    this.countsArr.fill(0);
    this.valuesArr.fill(0);
    this.provOwner.fill(0);
    for (let p = 0; p < this.provCounts.length; p++) this.provCounts[p].clear();
    this.claimed = 0;

    const maxCid = FACTIONS.length;
    for (let i = 0; i < this.owners.length; i++) {
      const cid = this.owners[i];
      if (cid > 0 && cid <= maxCid) {
        this.countsArr[cid]++;
        this.valuesArr[cid] += (this.land.landValues[i] ?? 10) / 10;
        this.claimed++;
        const pi = this.land.provinceIndices[i];
        if (pi < this.provCounts.length) {
          const map = this.provCounts[pi];
          map.set(cid, (map.get(cid) ?? 0) + 1);
        }
      } else {
        this.owners[i] = 0;
      }
    }
    for (let p = 0; p < this.provCounts.length; p++) {
      const map = this.provCounts[p];
      if (map.size === 1) {
        const [cid, count] = map.entries().next().value as [number, number];
        if (count === this.provTiles[p].length) this.provOwner[p] = cid;
      }
    }
  }
}
