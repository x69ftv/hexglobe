import { FACTIONS, factionIndex } from './factions';
import { LocalGameStateAdapter, type ClaimOptions } from './GameStateAdapter';
import type { ClaimEvent, FactionId, LandData } from './types';

/**
 * Reference WebSocket adapter (not wired by default). It mirrors server state into the
 * local store and sends optimistic claims upstream.
 *
 * Wire protocol (JSON):
 *   server -> client  { t: 'snapshot', owners: string }            // one char per tile, '.' = none, 'a'+factionIndex
 *   server -> client  { t: 'claims', c: [tileIndex, factionIndex][] }
 *   client -> server  { t: 'claim', i: tileIndex, f: factionIndex }
 */
export class RemoteGameStateAdapter extends LocalGameStateAdapter {
  override readonly mode = 'remote' as const;
  private socket: WebSocket | null = null;

  constructor(
    land: LandData,
    private readonly url: string,
  ) {
    super(land, { persist: false });
  }

  override connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.socket = ws;
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('WebSocket connection failed'));
      ws.onmessage = (msg) => this.onMessage(String(msg.data));
    });
  }

  override disconnect(): void {
    this.socket?.close();
    this.socket = null;
  }

  override claim(tileIndex: number, factionId: FactionId, opts?: ClaimOptions): ClaimEvent | null {
    const ev = super.claim(tileIndex, factionId, opts);
    if (ev && this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ t: 'claim', i: tileIndex, f: factionIndex(factionId) }));
    }
    return ev;
  }

  private onMessage(data: string): void {
    const msg = JSON.parse(data) as { t: string; owners?: string; c?: [number, number][] };
    if (msg.t === 'snapshot' && msg.owners) {
      const list: { tileIndex: number; factionId: FactionId }[] = [];
      for (let i = 0; i < msg.owners.length; i++) {
        const fi = msg.owners.charCodeAt(i) - 97;
        if (fi >= 0 && fi < FACTIONS.length) list.push({ tileIndex: i, factionId: FACTIONS[fi].id });
      }
      this.ingest(list, 'remote');
    } else if (msg.t === 'claims' && msg.c) {
      this.ingest(
        msg.c.filter(([, f]) => f >= 0 && f < FACTIONS.length).map(([i, f]) => ({ tileIndex: i, factionId: FACTIONS[f].id })),
        'remote',
      );
    }
  }
}
