import { countryIdOf } from './factions';
import { LocalGameStateAdapter, type ClaimOptions, type ClaimOutcome } from './GameStateAdapter';
import { decodeUint16Rle } from './rle';
import type { ClaimEvent, FactionId, LandData, ProvinceConqueredEvent } from './types';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface ConnectionState {
  status: ConnectionStatus;
  online: number;
}

export interface Contributor {
  countryId: number;
  clicks: number;
}

export interface ChatMessage {
  id: string;
  countryId: number;
  name: string;
  text: string;
  at: number;
  system?: boolean;
}

export interface MegaEventMsg {
  t: 'mega_countdown' | 'mega_question' | 'mega_answer_ack' | 'mega_results';
  [key: string]: unknown;
}

export interface AbilityBroadcastEvent {
  type: 'bomb' | 'shield' | 'spear' | 'shield_hit';
  target?: number;
  tile?: number;
  claimed?: number[];
  shieldHits?: [number, number][];
  countryId: number;
}

export type StatusListener = (state: ConnectionState) => void;
export type MegaListener = (msg: MegaEventMsg) => void;
export type AbilityBroadcastListener = (ev: AbilityBroadcastEvent) => void;
export type ChatListener = (msgs: ChatMessage[], isHistory: boolean) => void;

export function defaultWsUrl(): string {
  const envUrl = import.meta.env.VITE_WS_URL as string | undefined;
  if (envUrl) return envUrl;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function defaultStatusUrl(): string {
  const envUrl = import.meta.env.VITE_WS_URL as string | undefined;
  if (envUrl) {
    const httpUrl = envUrl.replace(/^ws/i, 'http').replace(/\/+$/, '');
    return httpUrl.toLowerCase().endsWith('/ws') ? `${httpUrl.slice(0, -3)}/status` : `${httpUrl}/status`;
  }
  return '/status';
}

/**
 * Single-lobby Global Multiplayer WebSocket adapter.
 * Authoritatively syncs tile claims, hit-based shields (0..8), Bombs, Spears,
 * Province Conquest bonuses, Global Chat, contributors, and Mega Quizzes.
 */
export class WebSocketGameStateAdapter extends LocalGameStateAdapter {
  override readonly mode = 'remote' as const;
  private socket: WebSocket | null = null;
  private disposed = false;
  private reconnectDelay = 1000;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private connState: ConnectionState = { status: 'connecting', online: 0 };
  private contributors: Contributor[] = [];
  private readonly statusListeners = new Set<StatusListener>();
  private readonly megaListeners = new Set<MegaListener>();
  private readonly abilityListeners = new Set<AbilityBroadcastListener>();
  private readonly chatListeners = new Set<ChatListener>();
  private readonly remoteProvinceListeners = new Set<(ev: ProvinceConqueredEvent) => void>();

  constructor(
    land: LandData,
    private readonly url = defaultWsUrl(),
  ) {
    super(land);
  }

  getConnectionState(): ConnectionState { return this.connState; }
  getContributors(): Contributor[] { return this.contributors; }

  subscribeStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.connState);
    return () => this.statusListeners.delete(listener);
  }

  subscribeMega(listener: MegaListener): () => void {
    this.megaListeners.add(listener);
    return () => this.megaListeners.delete(listener);
  }

  subscribeAbilityBroadcast(listener: AbilityBroadcastListener): () => void {
    this.abilityListeners.add(listener);
    return () => this.abilityListeners.delete(listener);
  }

  subscribeChat(listener: ChatListener): () => void {
    this.chatListeners.add(listener);
    return () => this.chatListeners.delete(listener);
  }

  override subscribeProvinceConquered(listener: (ev: ProvinceConqueredEvent) => void): () => void {
    this.remoteProvinceListeners.add(listener);
    return () => this.remoteProvinceListeners.delete(listener);
  }

  sendRaw(payload: object): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
    }
  }

  sendBomb(target: number, tiles: number[], factionId: FactionId): void {
    const c = countryIdOf(factionId);
    if (c > 0) this.sendRaw({ t: 'ability_bomb', target, tiles, c });
  }

  sendShield(tileIndex: number, factionId: FactionId): void {
    const c = countryIdOf(factionId);
    if (c > 0) this.sendRaw({ t: 'ability_shield', i: tileIndex, c });
  }

  sendSpear(tiles: number[], factionId: FactionId): void {
    const c = countryIdOf(factionId);
    if (c > 0) this.sendRaw({ t: 'ability_spear', tiles, c });
  }

  sendChat(text: string, name: string, factionId: FactionId): void {
    const c = countryIdOf(factionId);
    if (c > 0 && text.trim()) this.sendRaw({ t: 'chat_send', text: text.trim().slice(0, 200), name, countryId: c });
  }

  private setConnState(patch: Partial<ConnectionState>): void {
    this.connState = { ...this.connState, ...patch };
    this.statusListeners.forEach((l) => l(this.connState));
  }

  override async connect(): Promise<void> {
    this.disposed = false;
    this.openSocket();
  }

  override disconnect(): void {
    this.disposed = true;
    clearTimeout(this.reconnectTimer);
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.close();
      this.socket = null;
    }
    this.setConnState({ status: 'offline', online: 0 });
  }

  override claim(tileIndex: number, factionId: FactionId, opts?: ClaimOptions): ClaimEvent | null {
    return this.claimWithOutcome(tileIndex, factionId, opts).event;
  }

  override claimWithOutcome(tileIndex: number, factionId: FactionId, opts?: ClaimOptions): ClaimOutcome {
    const out = super.claimWithOutcome(tileIndex, factionId, opts);
    if (this.socket?.readyState === WebSocket.OPEN) {
      const c = countryIdOf(factionId);
      if (c > 0 && (out.event || out.hitShield)) {
        this.socket.send(JSON.stringify({ t: 'claim', i: tileIndex, c }));
      }
    }
    return out;
  }

  private openSocket(): void {
    if (this.disposed) return;
    clearTimeout(this.reconnectTimer);
    this.setConnState({ status: this.connState.online === 0 ? 'connecting' : 'reconnecting' });

    const ws = new WebSocket(this.url);
    this.socket = ws;

    ws.onopen = () => {
      if (this.disposed) { ws.close(); return; }
      this.reconnectDelay = 1000;
      this.setConnState({ status: 'live' });
    };
    ws.onmessage = (event) => this.handleMessage(String(event.data));
    ws.onclose = () => {
      if (this.disposed) return;
      this.setConnState({ status: 'reconnecting' });
      this.scheduleReconnect();
    };
    ws.onerror = () => { /* onclose handles reconnect */ };
  }

  private scheduleReconnect(): void {
    if (this.disposed) return;
    clearTimeout(this.reconnectTimer);
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectDelay * 1.8, 8000);
    this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
  }

  private handleMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try { msg = JSON.parse(raw); } catch { return; }

    const t = msg.t as string;
    if (t === 'snapshot' && typeof msg.ownersRle === 'string') {
      const owners = decodeUint16Rle(msg.ownersRle, this.land.cells.length);
      const shieldsU16 = typeof msg.shieldsRle === 'string' ? decodeUint16Rle(msg.shieldsRle, this.land.cells.length) : null;
      if (owners) {
        this.loadOwners(owners, shieldsU16 ? Uint8Array.from(shieldsU16) : undefined);
      }
      if (Array.isArray(msg.contributors)) this.contributors = msg.contributors as Contributor[];
      if (typeof msg.online === 'number') this.setConnState({ status: 'live', online: msg.online });
    } else if (t === 'claim' && typeof msg.i === 'number' && typeof msg.c === 'number') {
      const ev = this.applyByCountryId(msg.i, msg.c, 'remote', false);
      if (ev) this.emit([ev]);
    } else if (t === 'shield_hit' && typeof msg.i === 'number' && typeof msg.shields === 'number') {
      this.shields[msg.i] = Math.max(0, Math.min(8, msg.shields as number));
      this.emitShields();
      this.abilityListeners.forEach((l) => l({ type: 'shield_hit', tile: msg.i as number, countryId: (msg.c as number) ?? 0 }));
    } else if (t === 'ability_bomb') {
      const claimed = (msg.claimed as number[]) ?? [];
      const shieldHits = (msg.shieldHits as [number, number][]) ?? [];
      const c = msg.c as number;
      const target = msg.target as number;
      if (shieldHits.length) {
        for (const [idx, rem] of shieldHits) this.shields[idx] = Math.max(0, Math.min(8, rem));
        this.emitShields();
      }
      const events: ClaimEvent[] = [];
      for (const idx of claimed) {
        const ev = this.applyByCountryId(idx, c, 'remote', false);
        if (ev) events.push(ev);
      }
      if (events.length) this.emit(events);
      this.abilityListeners.forEach((l) => l({ type: 'bomb', target, claimed, shieldHits, countryId: c }));
    } else if (t === 'ability_shield' && typeof msg.i === 'number' && typeof msg.shields === 'number') {
      this.shields[msg.i] = Math.max(0, Math.min(8, msg.shields as number));
      this.emitShields();
      this.abilityListeners.forEach((l) => l({ type: 'shield', tile: msg.i as number, countryId: (msg.c as number) ?? 0 }));
    } else if (t === 'ability_spear') {
      const claimed = (msg.claimed as number[]) ?? [];
      const shieldHits = (msg.shieldHits as [number, number][]) ?? [];
      const c = msg.c as number;
      if (shieldHits.length) {
        for (const [idx, rem] of shieldHits) this.shields[idx] = Math.max(0, Math.min(8, rem));
        this.emitShields();
      }
      const events: ClaimEvent[] = [];
      for (const idx of claimed) {
        const ev = this.applyByCountryId(idx, c, 'remote', false);
        if (ev) events.push(ev);
      }
      if (events.length) this.emit(events);
      this.abilityListeners.forEach((l) => l({ type: 'spear', claimed, shieldHits, countryId: c }));
    } else if (t === 'province_conquered') {
      const tiles = (msg.tiles as number[]) ?? [];
      const c = msg.c as number;
      this.grantProvinceShields(tiles, c);
      this.remoteProvinceListeners.forEach((l) =>
        l({
          provinceId: msg.provId as number,
          provinceName: msg.name as string,
          countryId: c,
          bonusTokens: (msg.bonusTokens as number) ?? 20,
          tiles,
        }),
      );
    } else if (t === 'chat_history' && Array.isArray(msg.messages)) {
      this.chatListeners.forEach((l) => l(msg.messages as ChatMessage[], true));
    } else if (t === 'chat_message') {
      const cm: ChatMessage = {
        id: String(msg.id ?? Date.now()),
        countryId: Number(msg.countryId ?? 0),
        name: String(msg.name ?? 'Commander'),
        text: String(msg.text ?? ''),
        at: Number(msg.at ?? Date.now()),
      };
      this.chatListeners.forEach((l) => l([cm], false));
    } else if (t === 'presence') {
      if (Array.isArray(msg.contributors)) this.contributors = msg.contributors as Contributor[];
      if (typeof msg.online === 'number') this.setConnState({ online: msg.online });
    } else if (t === 'mega_countdown' || t === 'mega_question' || t === 'mega_answer_ack' || t === 'mega_results') {
      this.megaListeners.forEach((l) => l(msg as MegaEventMsg));
    }
  }
}
