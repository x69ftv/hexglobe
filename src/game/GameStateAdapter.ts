import { FACTIONS, factionIndex } from './factions';
import type { ClaimEvent, ClaimSource, FactionId, LandData } from './types';

export type ClaimListener = (events: ClaimEvent[]) => void;

export interface ClaimOptions {
  source?: ClaimSource;
}

/**
 * The single seam between gameplay/rendering and wherever authoritative world state lives.
 * Renderer + HUD only ever talk to this interface, so swapping the local store for a
 * WebSocket backend (see RemoteGameStateAdapter) requires no UI changes.
 */
export interface GameStateAdapter {
  readonly land: LandData;
  readonly mode: 'local' | 'remote';
  connect(): Promise<void>;
  disconnect(): void;
  ownerOf(tileIndex: number): FactionId | null;
  /** Optimistically claims a tile and emits a ClaimEvent synchronously. */
  claim(tileIndex: number, factionId: FactionId, opts?: ClaimOptions): ClaimEvent | null;
  /** Listeners receive batches of claim events (local, bot, or remote). */
  subscribe(listener: ClaimListener): () => void;
  counts(): ReadonlyMap<FactionId, number>;
  totalClaimed(): number;
  reset(): void;
}

const STORAGE_KEY = 'hexglobe.world.v1';
const UNCLAIMED = 46; // '.'
const BASE_CHAR = 97; // 'a'

/** In-memory world with debounced localStorage persistence. */
export class LocalGameStateAdapter implements GameStateAdapter {
  readonly mode: 'local' | 'remote' = 'local';
  protected readonly owners: Int16Array;
  private readonly countsArr: Int32Array;
  private readonly listeners = new Set<ClaimListener>();
  private claimed = 0;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    readonly land: LandData,
    private readonly options: { persist?: boolean } = {},
  ) {
    this.owners = new Int16Array(land.cells.length).fill(-1);
    this.countsArr = new Int32Array(FACTIONS.length);
    if (options.persist !== false) this.load();
    this.rebuildCounts();
  }

  async connect(): Promise<void> {}

  disconnect(): void {
    this.flush();
  }

  ownerOf(tileIndex: number): FactionId | null {
    const o = this.owners[tileIndex];
    return o >= 0 ? FACTIONS[o].id : null;
  }

  claim(tileIndex: number, factionId: FactionId, opts: ClaimOptions = {}): ClaimEvent | null {
    const ev = this.apply(tileIndex, factionId, opts.source ?? 'player');
    if (ev) this.emit([ev]);
    return ev;
  }

  subscribe(listener: ClaimListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  counts(): ReadonlyMap<FactionId, number> {
    const m = new Map<FactionId, number>();
    FACTIONS.forEach((f, i) => m.set(f.id, this.countsArr[i]));
    return m;
  }

  totalClaimed(): number {
    return this.claimed;
  }

  reset(): void {
    this.owners.fill(-1);
    this.rebuildCounts();
    this.scheduleSave();
  }

  /** Applies authoritative state from elsewhere (e.g. a server) as one batch. */
  protected ingest(list: { tileIndex: number; factionId: FactionId }[], source: ClaimSource): void {
    const events: ClaimEvent[] = [];
    for (const c of list) {
      const ev = this.apply(c.tileIndex, c.factionId, source);
      if (ev) events.push(ev);
    }
    if (events.length) this.emit(events);
  }

  private apply(tileIndex: number, factionId: FactionId, source: ClaimSource): ClaimEvent | null {
    if (tileIndex < 0 || tileIndex >= this.owners.length) return null;
    const fi = factionIndex(factionId);
    if (fi < 0) return null;
    const prev = this.owners[tileIndex];
    if (prev !== fi) {
      if (prev >= 0) this.countsArr[prev]--;
      else this.claimed++;
      this.countsArr[fi]++;
      this.owners[tileIndex] = fi;
      this.scheduleSave();
    }
    return {
      tileIndex,
      cell: this.land.cells[tileIndex],
      factionId,
      previous: prev >= 0 ? FACTIONS[prev].id : null,
      source,
      at: Date.now(),
    };
  }

  private emit(events: ClaimEvent[]): void {
    this.listeners.forEach((l) => l(events));
  }

  private rebuildCounts(): void {
    this.countsArr.fill(0);
    this.claimed = 0;
    for (let i = 0; i < this.owners.length; i++) {
      const o = this.owners[i];
      if (o >= 0) {
        this.countsArr[o]++;
        this.claimed++;
      }
    }
  }

  private scheduleSave(): void {
    if (this.options.persist === false) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 2000);
  }

  private flush(): void {
    if (this.options.persist === false) return;
    clearTimeout(this.saveTimer);
    const codes = new Uint8Array(this.owners.length);
    for (let i = 0; i < codes.length; i++) codes[i] = this.owners[i] < 0 ? UNCLAIMED : BASE_CHAR + this.owners[i];
    try {
      localStorage.setItem(STORAGE_KEY, new TextDecoder().decode(codes));
    } catch {
      /* storage full / unavailable */
    }
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw || raw.length !== this.owners.length) return;
      for (let i = 0; i < raw.length; i++) {
        const c = raw.charCodeAt(i);
        const fi = c - BASE_CHAR;
        this.owners[i] = c !== UNCLAIMED && fi >= 0 && fi < FACTIONS.length ? fi : -1;
      }
    } catch {
      /* ignore */
    }
  }
}
