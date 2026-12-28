import { authStore } from './auth';
import { countryIdOf } from './factions';
import { LocalGameStateAdapter, type ClaimOptions, type ClaimOutcome } from './GameStateAdapter';
import { decodeUint16Rle } from './rle';
import type { ActiveFormation, ClaimEvent, FactionId, LandData, ProvinceConqueredEvent } from './types';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface ConnectionState {
  status: ConnectionStatus;
  online: number;
}

export interface Contributor {
  countryId: number;
  clicks: number;
  badge?: string;
}

export interface ChatMessage {
  id: string;
  countryId: number;
  name: string;
  badge?: string;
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

export type FormationBroadcastEvent =
  | { type: 'snapshot'; formations: Record<number, ActiveFormation> }
  | { type: 'formed'; countryId: number; formation: ActiveFormation; byName: string }
  | { type: 'collapsed'; countryId: number; formableId: string; empireName: string; originalName: string; cooldownUntil: number }
  | { type: 'error'; message: string };

export type StatusListener = (state: ConnectionState) => void;
export type MegaListener = (msg: MegaEventMsg) => void;
export type AbilityBroadcastListener = (ev: AbilityBroadcastEvent) => void;
export type ChatListener = (msgs: ChatMessage[], isHistory: boolean) => void;
export type ChatErrorListener = (message: string) => void;
export type BlockedListener = (code: string, message: string) => void;
export type FormationListener = (ev: FormationBroadcastEvent) => void;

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

const DUP_IP_MSG = 'Duplicate Session Blocked: Only 1 browser per IP is allowed.';

export class WebSocketGameStateAdapter extends LocalGameStateAdapter {
  override readonly mode = 'remote' as const;
  private socket: WebSocket | null = null;
  private disposed = false;
  private blocked = false;
  private probedIpv4: string | null = null;
  private reconnectDelay = 1000;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private connState: ConnectionState = { status: 'connecting', online: 0 };
  private contributors: Contributor[] = [];
  private readonly statusListeners = new Set<StatusListener>();
  private readonly megaListeners = new Set<MegaListener>();
  private readonly abilityListeners = new Set<AbilityBroadcastListener>();
  private readonly chatListeners = new Set<ChatListener>();
  private readonly chatErrorListeners = new Set<ChatErrorListener>();
  private readonly blockedListeners = new Set<BlockedListener>();
  private readonly formationListeners = new Set<FormationListener>();
  private readonly remoteProvinceListeners = new Set<(ev: ProvinceConqueredEvent) => void>();

  constructor(
    land: LandData,
    private readonly url = defaultWsUrl(),
  ) {
    super(land);
  }

  getConnectionState(): ConnectionState { return this.connState; }
  getContributors(): Contributor[] { return this.contributors; }

  subscribeStatus(l: StatusListener): () => void { this.statusListeners.add(l); l(this.connState); return () => this.statusListeners.delete(l); }
  subscribeMega(l: MegaListener): () => void { this.megaListeners.add(l); return () => this.megaListeners.delete(l); }
  subscribeAbilityBroadcast(l: AbilityBroadcastListener): () => void { this.abilityListeners.add(l); return () => this.abilityListeners.delete(l); }
  subscribeChat(l: ChatListener): () => void { this.chatListeners.add(l); return () => this.chatListeners.delete(l); }
  subscribeChatError(l: ChatErrorListener): () => void { this.chatErrorListeners.add(l); return () => this.chatErrorListeners.delete(l); }
  subscribeBlocked(l: BlockedListener): () => void { this.blockedListeners.add(l); return () => this.blockedListeners.delete(l); }
  subscribeFormations(l: FormationListener): () => void { this.formationListeners.add(l); return () => this.formationListeners.delete(l); }
  override subscribeProvinceConquered(l: (ev: ProvinceConqueredEvent) => void): () => void {
    this.remoteProvinceListeners.add(l);
    return () => this.remoteProvinceListeners.delete(l);
  }

  sendRaw(payload: object): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(payload));
  }

  sendAuth(): void {
    const auth = authStore.get();
    this.sendRaw({ t: 'auth', token: auth.token, guestName: auth.guestName });
  }

  sendSetBadge(badgeId: string): void {
    this.sendRaw({ t: 'set_badge', badgeId });
  }

  sendFormEmpire(countryId: number, formableId: string): void {
    this.sendRaw({ t: 'form_empire', countryId, formableId });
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

  sendChat(text: string, factionId: FactionId): void {
    const c = countryIdOf(factionId);
    if (c > 0 && text.trim()) this.sendRaw({ t: 'chat_send', text: text.trim().slice(0, 200), countryId: c });
  }

  private setConnState(patch: Partial<ConnectionState>): void {
    this.connState = { ...this.connState, ...patch };
    this.statusListeners.forEach((l) => l(this.connState));
  }

  override async connect(): Promise<void> {
    this.disposed = false;
    this.blocked = false;
    if (!this.probedIpv4) {
      try {
        const ac = new AbortController();
        const t = setTimeout(() => ac.abort(), 1200);
        const res = await fetch('https://api4.ipify.org?format=json', { signal: ac.signal });
        clearTimeout(t);
        if (res.ok) {
          const data = (await res.json()) as { ip?: string };
          if (data.ip && /^\d{1,3}(\.\d{1,3}){3}$/.test(data.ip)) this.probedIpv4 = data.ip;
        }
      } catch { /* non-blocking */ }
    }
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
    if (this.disposed || this.blocked) return;
    clearTimeout(this.reconnectTimer);
    this.setConnState({ status: this.connState.online === 0 ? 'connecting' : 'reconnecting' });

    const wsUrl = this.probedIpv4
      ? `${this.url}${this.url.includes('?') ? '&' : '?'}ipv4=${encodeURIComponent(this.probedIpv4)}`
      : this.url;
    const ws = new WebSocket(wsUrl);
    this.socket = ws;

    ws.onopen = () => {
      if (this.disposed) { ws.close(); return; }
      this.reconnectDelay = 1000;
      this.setConnState({ status: 'live' });
      this.sendAuth();
    };
    ws.onmessage = (event) => this.handleMessage(String(event.data));
    ws.onclose = (ev) => {
      if (this.disposed) return;
      if (ev.code === 4002 || ev.code === 4003 || ev.code === 4004) {
        this.blocked = true;
        if (ev.code === 4003 || ev.reason === 'IP_LIMIT_EXCEEDED') {
          this.blockedListeners.forEach((l) => l('IP_LIMIT_EXCEEDED', DUP_IP_MSG));
        }
        this.setConnState({ status: 'offline', online: 0 });
        return;
      }
      this.setConnState({ status: 'reconnecting' });
      this.scheduleReconnect();
    };
    ws.onerror = () => { /* onclose handles reconnect */ };
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.blocked) return;
    clearTimeout(this.reconnectTimer);
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(this.reconnectDelay * 1.8, 8000);
    this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
  }

  private handleMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try { msg = JSON.parse(raw); } catch { return; }

    const t = msg.t as string;
    if (t === 'blocked') {
      this.blocked = true;
      const code = String(msg.code ?? 'blocked');
      const message =
        code === 'IP_LIMIT_EXCEEDED' || code === 'ip_limit'
          ? DUP_IP_MSG
          : String(msg.message ?? 'Connection blocked by server.');
      this.blockedListeners.forEach((l) => l(code, message));
      this.setConnState({ status: 'offline', online: 0 });
    } else if (t === 'snapshot' && typeof msg.ownersRle === 'string') {
      const owners = decodeUint16Rle(msg.ownersRle, this.land.tileCount);
      const shieldsU16 = typeof msg.shieldsRle === 'string' ? decodeUint16Rle(msg.shieldsRle, this.land.tileCount) : null;
      if (owners) this.loadOwners(owners, shieldsU16 ? Uint8Array.from(shieldsU16) : undefined);
      if (msg.activeFormations && typeof msg.activeFormations === 'object') {
        this.formationListeners.forEach((l) => l({ type: 'snapshot', formations: msg.activeFormations as Record<number, ActiveFormation> }));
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
    } else if (t === 'shield_spawn' && Array.isArray(msg.updates)) {
      for (const [idx, val] of msg.updates as [number, number][]) {
        if (idx >= 0 && idx < this.shields.length) this.shields[idx] = Math.max(0, Math.min(8, val));
      }
      this.emitShields();
    } else if (t === 'ability_bomb') {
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
      this.abilityListeners.forEach((l) => l({ type: 'bomb', target: msg.target as number, claimed, shieldHits, countryId: c }));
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
    } else if (t === 'formation_formed') {
      const formation: ActiveFormation = {
        formableId: String(msg.formableId),
        name: String(msg.name),
        color: String(msg.color),
        atlasIndex: Number(msg.atlasIndex),
        formedAt: Number(msg.formedAt ?? Date.now()),
        controlledKeys: Array.isArray(msg.controlledKeys) ? (msg.controlledKeys as string[]) : [],
      };
      this.formationListeners.forEach((l) => l({ type: 'formed', countryId: Number(msg.countryId), formation, byName: String(msg.byName ?? 'Commander') }));
    } else if (t === 'formation_collapsed') {
      this.formationListeners.forEach((l) => l({
        type: 'collapsed',
        countryId: Number(msg.countryId),
        formableId: String(msg.formableId),
        empireName: String(msg.empireName),
        originalName: String(msg.originalName),
        cooldownUntil: Number(msg.cooldownUntil ?? Date.now() + 60_000),
      }));
    } else if (t === 'formation_error') {
      this.formationListeners.forEach((l) => l({ type: 'error', message: String(msg.message ?? 'Cannot form empire.') }));
    } else if (t === 'province_conquered') {
      const tiles = (msg.tiles as number[]) ?? [];
      const c = msg.c as number;
      this.grantProvinceShields(tiles, c);
      this.remoteProvinceListeners.forEach((l) =>
        l({ provinceId: msg.provId as number, provinceName: msg.name as string, countryId: c, bonusTokens: (msg.bonusTokens as number) ?? 20, tiles }),
      );
    } else if (t === 'auth_state') {
      if (Array.isArray(msg.badges)) {
        authStore.set({
          badges: msg.badges as string[],
          activeBadge: typeof msg.activeBadge === 'string' ? msg.activeBadge : authStore.get().activeBadge,
        });
      }
    } else if (t === 'badges_updated') {
      const badges = Array.isArray(msg.badges) ? (msg.badges as string[]) : authStore.get().badges;
      const activeBadge = typeof msg.activeBadge === 'string' ? msg.activeBadge : authStore.get().activeBadge;
      authStore.set({ badges, activeBadge });
    } else if (t === 'action_throttled') {
      // Silent server rate-limit ack — never disconnect
      return;
    } else if (t === 'chat_history' && Array.isArray(msg.messages)) {
      this.chatListeners.forEach((l) => l(msg.messages as ChatMessage[], true));
    } else if (t === 'chat_message') {
      const cm: ChatMessage = {
        id: String(msg.id ?? Date.now()),
        countryId: Number(msg.countryId ?? 0),
        name: String(msg.name ?? 'Commander'),
        badge: typeof msg.badge === 'string' ? msg.badge : '',
        text: String(msg.text ?? ''),
        at: Number(msg.at ?? Date.now()),
      };
      this.chatListeners.forEach((l) => l([cm], false));
    } else if (t === 'chat_error') {
      this.chatErrorListeners.forEach((l) => l(String(msg.message ?? 'Chat unavailable.')));
    } else if (t === 'presence') {
      if (Array.isArray(msg.contributors)) this.contributors = msg.contributors as Contributor[];
      if (typeof msg.online === 'number') this.setConnState({ online: msg.online });
    } else if (t === 'mega_countdown' || t === 'mega_question' || t === 'mega_answer_ack' || t === 'mega_results') {
      this.megaListeners.forEach((l) => l(msg as MegaEventMsg));
    }
  }
}
