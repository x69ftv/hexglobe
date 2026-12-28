import { getHexNeighbors } from './hexGrid';
import {
  COLLAPSE_COOLDOWN_MS,
  FORMABLES,
  FORMABLE_BY_ID,
  buildFormableTileSets,
  evaluateFormableProgress,
  isAllowedStart,
  type FormableEvaluation,
  type FormableTileSet,
} from '../../shared/formables.js';
import { sound } from '../audio/soundEngine';
import { warMusic } from '../audio/warMusic';
import { GLOBE_RADIUS } from '../globe/geo';
import type { RGB } from '../lib/color';
import {
  ABILITY_BY_ID,
  getBombTiles,
  getShieldPreviewTiles,
  getSpearTiles,
  MAX_TILE_SHIELDS,
  OVERCHARGE_DURATION_MS,
  type AbilityId,
} from './abilities';
import { authStore, refreshAuth } from './auth';
import { BotSimulator } from './BotSimulator';
import type { RippleStyle, ThemeId } from './cosmetics';
import {
  addTokens,
  claimMilestone,
  computeRegenRate,
  consumeAbility,
  economyStore,
  getMaxClicks,
  recordCaptureDrip,
  tickHoldDrip,
  type MilestoneTiers,
} from './economy';
import { countryIdOf, FACTIONS, factionByCountryId, factionById, factionRgb } from './factions';
import {
  LocalGameStateAdapter,
  type ClaimListener,
  type GameStateAdapter,
  type ShieldListener,
  type SnapshotListener,
} from './GameStateAdapter';
import { profileStore, sessionStore, type GlobalAlert, type Profile, type Toast, type WarFeedEntry } from './profile';
import { QuizController } from './QuizController';
import { loadSinglePlayerSlot, saveSinglePlayerSlot, type Difficulty, type SaveSlotId } from './saveManager';
import { settingsStore } from './settings';
import type { ActiveFormation, ClaimEvent, FactionId, LandData, ProvinceConqueredEvent } from './types';
import { WebSocketGameStateAdapter, type AbilityBroadcastListener } from './WebSocketGameStateAdapter';

export const STREAK_WINDOW_MS = 1100;
export const ACTION_DEBOUNCE_MS = 300;
const TERRITORY_SCAN_CAP = 600;
const AUTOSAVE_INTERVAL_MS = 30_000;
const SP_SHIELD_DROP_MS = 20_000;

export interface TapResult {
  factionId: FactionId;
  streak: number;
  captured: boolean;
  hitShield?: boolean;
  bombUsed?: boolean;
  spearUsed?: boolean;
  shieldUsed?: boolean;
  tiles?: number[];
}

export interface FxCallbacks {
  getCenters: () => Float32Array;
  getAimDir: () => [number, number, number] | null;
  spawnBombShockwave: (tileIndex: number, color: RGB) => void;
  spawnSpark: (tileIndex: number) => void;
  setPreview: (tiles: number[], mode: 0 | 1 | 2 | 3) => void;
  refreshCountry: (countryId: number) => void;
}

let toastId = 1;
let alertId = 1;
let flySeq = 1;
let warFeedId = 1;

export class GameController {
  readonly localAdapter: LocalGameStateAdapter;
  readonly remoteAdapter: WebSocketGameStateAdapter;
  readonly bots: BotSimulator;
  readonly quizzes: QuizController;
  readonly formableTileSets: Map<string, FormableTileSet>;
  private activeAdapter: GameStateAdapter;
  private readonly claimSubscribers = new Set<ClaimListener>();
  private readonly snapshotSubscribers = new Set<SnapshotListener>();
  private readonly shieldSubscribers = new Set<ShieldListener>();
  private readonly abilityFxSubscribers = new Set<AbilityBroadcastListener>();
  private adapterUnsubs: (() => void)[] = [];
  private statusUnsub: (() => void) | null = null;
  private authUnsub: (() => void) | null = null;
  private autoSaveTimer: ReturnType<typeof setInterval> | undefined;
  private spShieldTimer: ReturnType<typeof setInterval> | undefined;
  private regenTimer: ReturnType<typeof setInterval> | undefined;
  private alertTimer: ReturnType<typeof setTimeout> | undefined;
  private lastRegenAt = performance.now();
  private lastTapAt = 0;
  private streakTimer: ReturnType<typeof setTimeout> | undefined;
  private fx: FxCallbacks | null = null;

  constructor(readonly land: LandData) {
    this.localAdapter = new LocalGameStateAdapter(land);
    this.remoteAdapter = new WebSocketGameStateAdapter(land);
    this.bots = new BotSimulator(this.localAdapter, () => profileStore.get().factionId);
    this.quizzes = new QuizController(this.remoteAdapter, land);
    this.formableTileSets = buildFormableTileSets(land);
    this.activeAdapter = this.localAdapter;

    const p = profileStore.get();
    if (!p.factionId || !factionById(p.factionId)) {
      const preferred = FACTIONS.find((f) => f.id === 'KUR') ?? FACTIONS.find((f) => f.code === 'us') ?? FACTIONS[0];
      if (preferred) profileStore.set({ factionId: preferred.id });
    }

    sound.setMuted(p.muted);
    sound.setVolume(settingsStore.get().masterVolume);
    this.attachAdapter(this.localAdapter);
    this.startRegenLoop();
    void refreshAuth();

    // Keep WS auth state in sync whenever user registers/logs in/logs out.
    let lastToken = authStore.get().token;
    this.authUnsub = authStore.subscribe(() => {
      const curToken = authStore.get().token;
      if (curToken !== lastToken) {
        lastToken = curToken;
        if (this.activeAdapter === this.remoteAdapter) this.remoteAdapter.sendAuth();
        if (!authStore.get().isGuest) {
          const maxClicks = getMaxClicks(economyStore.get(), false);
          sessionStore.set({ maxClicks, chatError: null });
        } else {
          const maxClicks = getMaxClicks(economyStore.get(), true);
          sessionStore.set((s) => ({ maxClicks, clicks: Math.min(s.clicks, maxClicks) }));
        }
      }
    });

    (window as unknown as Record<string, unknown>).__hexglobe = {
      triggerSoloQuiz: () => this.quizzes.triggerSoloQuiz(),
      triggerMegaQuiz: (cdMs?: number, qMs?: number) => this.quizzes.triggerMegaQuiz(cdMs, qMs),
      grantTokens: (n: number) => addTokens(n),
      getState: () => ({
        session: sessionStore.get(),
        economy: economyStore.get(),
        profile: profileStore.get(),
        auth: authStore.get(),
        totalClaimed: this.activeAdapter.totalClaimed(),
        provinces: this.land.provinces.length,
        formables: FORMABLES.length,
      }),
      getAdapter: () => this.activeAdapter,
    };
  }

  get adapter(): GameStateAdapter { return this.activeAdapter; }

  registerFx(fx: FxCallbacks | null): void { this.fx = fx; }

  subscribeClaims(l: ClaimListener): () => void { this.claimSubscribers.add(l); return () => this.claimSubscribers.delete(l); }
  subscribeSnapshot(l: SnapshotListener): () => void { this.snapshotSubscribers.add(l); return () => this.snapshotSubscribers.delete(l); }
  subscribeShields(l: ShieldListener): () => void { this.shieldSubscribers.add(l); return () => this.shieldSubscribers.delete(l); }
  subscribeAbilityFx(l: AbilityBroadcastListener): () => void { this.abilityFxSubscribers.add(l); return () => this.abilityFxSubscribers.delete(l); }

  private attachAdapter(next: GameStateAdapter): void {
    this.adapterUnsubs.forEach((u) => u());
    this.adapterUnsubs = [];
    this.statusUnsub?.();
    this.statusUnsub = null;

    this.activeAdapter = next;
    this.adapterUnsubs.push(
      next.subscribe((events: ClaimEvent[]) => {
        this.claimSubscribers.forEach((l) => l(events));
        if (next === this.localAdapter) {
          const touched = new Set<number>();
          for (const ev of events) if (ev.previousCountryId > 0) touched.add(ev.previousCountryId);
          for (const cid of touched) this.checkLocalCollapse(cid);
        }
      }),
      next.subscribeSnapshot(() => this.snapshotSubscribers.forEach((l) => l())),
      next.subscribeShields(() => this.shieldSubscribers.forEach((l) => l())),
      next.subscribeProvinceConquered((ev) => this.handleProvinceConquered(ev)),
    );

    if (next instanceof WebSocketGameStateAdapter) {
      this.statusUnsub = next.subscribeStatus((connection) => sessionStore.set({ connection }));
      this.adapterUnsubs.push(
        next.subscribeAbilityBroadcast((ev) => this.abilityFxSubscribers.forEach((l) => l(ev))),
        next.subscribeChat((msgs, isHistory) => {
          sessionStore.set((s) => {
            if (isHistory) return { chatMessages: msgs.filter((m) => !m.system).slice(-100), chatUnread: 0 };
            const playerMsgs = msgs.filter((m) => !m.system);
            if (!playerMsgs.length) return s;
            const combined = [...s.chatMessages, ...playerMsgs].slice(-100);
            const readingChat = s.chatOpen && s.chatTab === 'chat';
            return { chatMessages: combined, chatUnread: readingChat ? 0 : s.chatUnread + playerMsgs.length };
          });
        }),
        next.subscribeChatError((message) => {
          sessionStore.set({ chatError: message });
          this.pushToast('Account Required', message, 'auth');
        }),
        next.subscribeBlocked((_code, message) => {
          sessionStore.set({ blockedReason: message });
        }),
        next.subscribeFormations((ev) => {
          if (ev.type === 'snapshot') {
            sessionStore.set({ activeFormations: ev.formations });
            this.snapshotSubscribers.forEach((l) => l());
          } else if (ev.type === 'formed') {
            this.onFormationApplied(ev.countryId, ev.formation, ev.byName);
          } else if (ev.type === 'collapsed') {
            this.onFormationCollapsed(ev.countryId, ev.formableId, ev.empireName, ev.originalName, ev.cooldownUntil);
          } else if (ev.type === 'error') {
            this.pushToast('Formation Blocked', ev.message);
          }
        }),
      );
    } else {
      sessionStore.set({ connection: { status: 'offline', online: 0 }, blockedReason: null });
    }
    this.snapshotSubscribers.forEach((l) => l());
    this.shieldSubscribers.forEach((l) => l());
  }

  private handleProvinceConquered(ev: ProvinceConqueredEvent): void {
    const myCid = countryIdOf(profileStore.get().factionId);
    const active = sessionStore.get().activeFormations[ev.countryId];
    const fName = active?.name ?? factionByCountryId(ev.countryId)?.name ?? 'Empire';
    if (ev.countryId === myCid) {
      addTokens(ev.bonusTokens);
      profileStore.set((p) => ({ provincesConquered: p.provincesConquered + 1 }));
      sound.chime();
      warMusic.swell(0.65, 7000);
      this.pushToast(
        `Province Secured: ${ev.provinceName}`,
        `+${ev.bonusTokens} Tokens · +2 Shields on all ${ev.tiles.length} tiles`,
        'province',
      );
    }
    this.addEventFeed(ev.countryId, fName, `secured ${ev.provinceName} (+${ev.bonusTokens} Tokens)`);
    this.pushWarEvent('capture', `${fName} secured ${ev.provinceName}`, ev.countryId);
  }

  // ---------------------------------------------------------------------------
  // Formable Empires & Collapse
  // ---------------------------------------------------------------------------

  evaluateMyFormables(): Array<{
    def: (typeof FORMABLES)[number];
    eval: FormableEvaluation;
    allowed: boolean;
    isFormed: boolean;
    cooldownSec: number;
  }> {
    const fid = profileStore.get().factionId;
    const f = factionById(fid);
    const cid = f?.countryId ?? 0;
    const owners = this.activeAdapter.exportOwners();
    const activeMap = sessionStore.get().activeFormations;
    const active = cid > 0 ? activeMap[cid] : undefined;
    const cds = sessionStore.get().formationCooldowns;
    const now = Date.now();

    return FORMABLES.map((def) => {
      const allowed = f ? isAllowedStart(def, f.id) || isAllowedStart(def, f.code) : false;
      const isFormed = active?.formableId === def.id;
      const evalRes = evaluateFormableProgress(
        def,
        this.formableTileSets.get(def.id),
        cid,
        owners,
        isFormed ? active.controlledKeys : undefined,
      );
      const cdUntil = cds[cid] && isFormed ? 0 : 0;
      void cdUntil;
      return {
        def,
        eval: evalRes,
        allowed,
        isFormed,
        cooldownSec: Math.max(0, Math.ceil((((cds[cid * 1000 + FORMABLES.indexOf(def)] ?? 0) - now) / 1000))),
      };
    });
  }

  formEmpire(formableId: string): void {
    const fid = profileStore.get().factionId;
    const f = factionById(fid);
    const def = FORMABLE_BY_ID.get(formableId);
    if (!f || !def) return;
    const cid = f.countryId;
    if (!isAllowedStart(def, f.id) && !isAllowedStart(def, f.code)) {
      this.pushToast('Not eligible', `${def.name} requires a different starting nation.`);
      return;
    }

    if (this.activeAdapter === this.remoteAdapter) {
      this.remoteAdapter.sendFormEmpire(cid, formableId);
      return;
    }

    const idxKey = cid * 1000 + FORMABLES.indexOf(def);
    const cd = sessionStore.get().formationCooldowns[idxKey] ?? 0;
    if (cd > Date.now()) {
      this.pushToast('On Cooldown', `Wait ${Math.ceil((cd - Date.now()) / 1000)}s before re-forming.`);
      return;
    }
    const ev = evaluateFormableProgress(def, this.formableTileSets.get(def.id), cid, this.localAdapter.exportOwners());
    if (!ev.eligible) {
      this.pushToast('Requirements Not Met', `${ev.progressLabel} controlled (need 80% per core).`);
      return;
    }
    const atlas = this.land.formableAtlasMap.get(def.id);
    const formation: ActiveFormation = {
      formableId: def.id,
      name: def.name,
      color: def.color,
      atlasIndex: atlas?.atlasIndex ?? f.atlasIndex,
      formedAt: Date.now(),
      controlledKeys: ev.controlledKeys,
    };
    this.onFormationApplied(cid, formation, authStore.get().username);
  }

  private onFormationApplied(cid: number, formation: ActiveFormation, byName: string): void {
    sessionStore.set((s) => ({
      activeFormations: { ...s.activeFormations, [cid]: formation },
    }));
    this.fx?.refreshCountry(cid);
    sound.formationFanfare();
    warMusic.swell(1.0, 10500);
    this.showGlobalAlert({
      id: alertId++,
      kind: 'formation',
      title: `${formation.name} Formed!`,
      subtitle: `Proclaimed by ${byName}`,
      formableId: formation.formableId,
      color: formation.color,
    });
    this.addEventFeed(cid, formation.name, `was proclaimed by ${byName}!`);
    this.pushWarEvent('formation', `${formation.name} formed by ${byName}`, cid, formation.formableId);
  }

  private onFormationCollapsed(cid: number, formableId: string, empireName: string, originalName: string, cooldownUntil: number): void {
    const def = FORMABLE_BY_ID.get(formableId);
    const cdKey = cid * 1000 + (def ? FORMABLES.indexOf(def) : 0);
    sessionStore.set((s) => {
      const next = { ...s.activeFormations };
      delete next[cid];
      return {
        activeFormations: next,
        formationCooldowns: { ...s.formationCooldowns, [cdKey]: cooldownUntil },
      };
    });
    this.fx?.refreshCountry(cid);
    sound.collapseShatter();
    this.showGlobalAlert({
      id: alertId++,
      kind: 'collapse',
      title: `${empireName} Collapsed!`,
      subtitle: `Reverted to ${originalName} · 60s re-form cooldown`,
      formableId,
      color: '#ef4444',
    });
    this.addEventFeed(cid, empireName, `collapsed back into ${originalName}!`);
    this.pushWarEvent('collapse', `${empireName} collapsed → ${originalName}`, cid, formableId);
  }

  private checkLocalCollapse(cid: number): void {
    const active = sessionStore.get().activeFormations[cid];
    if (!active) return;
    const def = FORMABLE_BY_ID.get(active.formableId);
    if (!def) return;
    const ev = evaluateFormableProgress(def, this.formableTileSets.get(def.id), cid, this.localAdapter.exportOwners(), active.controlledKeys);
    active.controlledKeys = ev.controlledKeys;
    if (ev.shouldCollapse) {
      const orig = factionByCountryId(cid);
      this.onFormationCollapsed(cid, def.id, def.name, orig?.name ?? 'Homeland', Date.now() + COLLAPSE_COOLDOWN_MS);
    }
  }

  private showGlobalAlert(alert: GlobalAlert): void {
    clearTimeout(this.alertTimer);
    sessionStore.set({ globalAlert: alert });
    this.alertTimer = setTimeout(() => {
      if (sessionStore.get().globalAlert?.id === alert.id) sessionStore.set({ globalAlert: null });
    }, 5200);
  }

  // ---------------------------------------------------------------------------
  // Chat & Events
  // ---------------------------------------------------------------------------

  // System events route exclusively to the dedicated Events tab (never polluting player Chat)
  addEventFeed(countryId: number, name: string, text: string): void {
    this.pushWarEvent('capture', `${name} ${text}`, countryId);
  }

  pushWarEvent(kind: WarFeedEntry['kind'], text: string, countryId?: number, formableId?: string): void {
    const entry: WarFeedEntry = { id: warFeedId++, kind, text, countryId, formableId, at: Date.now() };
    sessionStore.set((s) => {
      const readingEvents = s.chatOpen && s.chatTab === 'events';
      return {
        warFeed: [entry, ...s.warFeed].slice(0, 60),
        eventFeed: [...s.eventFeed, entry].slice(-120),
        eventsUnread: readingEvents ? 0 : s.eventsUnread + 1,
      };
    });
  }

  setChatTab(tab: 'chat' | 'events'): void {
    sessionStore.set((s) => ({
      chatTab: tab,
      chatUnread: tab === 'chat' ? 0 : s.chatUnread,
      eventsUnread: tab === 'events' ? 0 : s.eventsUnread,
      chatError: null,
    }));
    sound.tick();
  }

  toggleChat(): void {
    sessionStore.set((s) => {
      const opening = !s.chatOpen;
      return {
        chatOpen: opening,
        chatUnread: opening && s.chatTab === 'chat' ? 0 : s.chatUnread,
        eventsUnread: opening && s.chatTab === 'events' ? 0 : s.eventsUnread,
        chatError: null,
      };
    });
    sound.tick();
  }

  sendChatMessage(text: string): boolean {
    if (authStore.get().isGuest) {
      sessionStore.set({ chatError: 'Create a free account to unlock chat & remove the 40-troop limit' });
      return false;
    }
    const s = sessionStore.get();
    const now = Date.now();
    if (s.mode !== 'multiplayer' || now < s.chatCooldownUntil) return false;
    const clean = text.trim().slice(0, 200);
    if (!clean) return false;
    const fid = profileStore.get().factionId;
    if (!fid) return false;
    this.remoteAdapter.sendChat(clean, fid);
    sessionStore.set({ chatCooldownUntil: now + 2000, chatError: null });
    return true;
  }

  // ---------------------------------------------------------------------------
  // Troops / Click Energy Loop (Guest hard-capped at 40)
  // ---------------------------------------------------------------------------

  private startRegenLoop(): void {
    this.lastRegenAt = performance.now();
    this.regenTimer = setInterval(() => {
      const now = performance.now();
      const dt = Math.min((now - this.lastRegenAt) / 1000, 0.5);
      this.lastRegenAt = now;

      const s = sessionStore.get();
      const e = economyStore.get();
      const isGuest = authStore.get().isGuest;
      const maxClicks = getMaxClicks(e, isGuest);
      const fid = profileStore.get().factionId;
      const cid = countryIdOf(fid);
      const owned = cid > 0 ? this.activeAdapter.countsByCountryId()[cid] : 0;
      const weightedValue = cid > 0 ? this.activeAdapter.valueByCountryId()[cid] : 0;
      const share = owned / Math.max(1, this.land.tileCount);
      const regen = computeRegenRate(share, e.regenLevel, now < s.overchargeUntil);

      const nextClicks = Math.min(maxClicks, s.clicks + regen.total * dt);
      if (
        Math.abs(nextClicks - s.clicks) > 0.01 ||
        s.maxClicks !== maxClicks ||
        Math.abs(s.regenRate - regen.total) > 0.005 ||
        Math.abs(s.underdogBoost - regen.underdogBoost) > 0.005
      ) {
        sessionStore.set({ clicks: nextClicks, maxClicks, regenRate: regen.total, underdogBoost: regen.underdogBoost });
      }
      if (s.mode !== 'menu') tickHoldDrip(weightedValue, dt);
    }, 100);
  }

  private startSpShieldDrops(): void {
    clearInterval(this.spShieldTimer);
    this.spShieldTimer = setInterval(() => {
      if (sessionStore.get().mode !== 'singleplayer') return;
      const shields = this.localAdapter.getShieldsArray();
      const n = this.land.tileCount;
      const claimed: number[] = [];
      for (let i = 0; i < n; i += 3) {
        if (this.localAdapter.countryIdOfTile(i) > 0 && shields[i] < MAX_TILE_SHIELDS) claimed.push(i);
      }
      if (!claimed.length) return;
      let added = 0;
      for (let d = 0; d < 3 && claimed.length; d++) {
        const ti = claimed.splice((Math.random() * claimed.length) | 0, 1)[0];
        const inc = 1 + (Math.random() < 0.5 ? 1 : 0);
        shields[ti] = Math.min(MAX_TILE_SHIELDS, shields[ti] + inc);
        added++;
      }
      if (added > 0) this.shieldSubscribers.forEach((l) => l());
    }, SP_SHIELD_DROP_MS);
  }

  // ---------------------------------------------------------------------------
  // Mode Transitions
  // ---------------------------------------------------------------------------

  startGlobalMultiplayer(): void {
    this.stopAutoSave();
    clearInterval(this.spShieldTimer);
    this.bots.setEnabled(false);
    sessionStore.set({ chatMessages: [], chatUnread: 0, blockedReason: null, chatError: null });
    this.attachAdapter(this.remoteAdapter);
    void this.remoteAdapter.connect();
    const maxClicks = getMaxClicks(economyStore.get(), authStore.get().isGuest);
    sessionStore.set({
      mode: 'multiplayer', activeSlot: null, pauseOpen: false, armedAbility: null,
      streak: 0, lastSavedAt: null, clicks: maxClicks, maxClicks,
    });
    this.fx?.setPreview([], 0);
    this.flyToFaction();
    sound.tick();
  }

  startNewSinglePlayer(slot: SaveSlotId, difficulty: Difficulty, aiCount: number): void {
    const fid = profileStore.get().factionId ?? FACTIONS[0]?.id;
    if (!fid) return;
    this.remoteAdapter.disconnect();
    this.attachAdapter(this.localAdapter);
    this.localAdapter.reset();
    this.bots.configure({ difficulty, aiCount });
    this.bots.resetPool();
    this.bots.setEnabled(profileStore.get().botsEnabled);

    const maxClicks = getMaxClicks(economyStore.get(), authStore.get().isGuest);
    sessionStore.set({
      mode: 'singleplayer', activeSlot: slot, difficulty, aiCount, pauseOpen: false,
      armedAbility: null, streak: 0, lastSavedAt: null, clicks: maxClicks, maxClicks,
      activeFormations: {}, chatMessages: [], chatUnread: 0, blockedReason: null,
    });
    this.fx?.setPreview([], 0);
    this.saveCurrentSlot();
    this.startAutoSave();
    this.startSpShieldDrops();
    this.flyToFaction(fid);
    sound.tick();
  }

  resumeSinglePlayer(slot: SaveSlotId): boolean {
    const loaded = loadSinglePlayerSlot(slot, this.land.tileCount);
    if (!loaded) return false;
    this.remoteAdapter.disconnect();
    this.attachAdapter(this.localAdapter);
    profileStore.set({ factionId: loaded.meta.playerCountryId });
    this.localAdapter.loadOwners(loaded.owners, loaded.shields);
    this.bots.configure({ difficulty: loaded.meta.difficulty, aiCount: loaded.meta.aiCount });
    this.bots.setEnabled(profileStore.get().botsEnabled);

    const maxClicks = getMaxClicks(economyStore.get(), authStore.get().isGuest);
    sessionStore.set({
      mode: 'singleplayer', activeSlot: slot, difficulty: loaded.meta.difficulty,
      aiCount: loaded.meta.aiCount, pauseOpen: false, armedAbility: null, streak: 0,
      lastSavedAt: loaded.meta.lastPlayed, clicks: maxClicks, maxClicks,
      activeFormations: {}, chatMessages: [], chatUnread: 0, blockedReason: null,
    });
    this.fx?.setPreview([], 0);
    this.startAutoSave();
    this.startSpShieldDrops();
    this.flyToFaction(loaded.meta.playerCountryId);
    sound.tick();
    return true;
  }

  saveCurrentSlot(): boolean {
    const s = sessionStore.get();
    if (s.mode !== 'singleplayer' || !s.activeSlot) return false;
    const fid = profileStore.get().factionId;
    if (!fid) return false;
    const playerTiles = this.localAdapter.counts().get(fid) ?? 0;
    const total = this.land.tileCount;
    const now = Date.now();
    const ok = saveSinglePlayerSlot(
      {
        slot: s.activeSlot, playerCountryId: fid, difficulty: s.difficulty, aiCount: s.aiCount,
        playerTiles, worldPercent: total ? (playerTiles / total) * 100 : 0,
        totalClaimed: this.localAdapter.totalClaimed(), lastPlayed: now,
      },
      this.localAdapter.exportOwners(),
      this.localAdapter.exportShields(),
    );
    if (ok) sessionStore.set({ lastSavedAt: now });
    return ok;
  }

  returnToMainMenu(): void {
    if (sessionStore.get().mode === 'singleplayer') this.saveCurrentSlot();
    this.stopAutoSave();
    clearInterval(this.spShieldTimer);
    this.bots.setEnabled(false);
    this.remoteAdapter.disconnect();
    this.attachAdapter(this.localAdapter);
    this.fx?.setPreview([], 0);
    sessionStore.set({
      mode: 'menu', activeSlot: null, pauseOpen: false, armedAbility: null,
      streak: 0, chatOpen: false, formationsOpen: false, blockedReason: null,
    });
    sound.tick();
  }

  private startAutoSave(): void {
    this.stopAutoSave();
    this.autoSaveTimer = setInterval(() => {
      if (sessionStore.get().mode === 'singleplayer') this.saveCurrentSlot();
    }, AUTOSAVE_INTERVAL_MS);
  }

  private stopAutoSave(): void {
    if (this.autoSaveTimer) clearInterval(this.autoSaveTimer);
    this.autoSaveTimer = undefined;
  }

  // ---------------------------------------------------------------------------
  // Abilities & Gameplay Taps
  // ---------------------------------------------------------------------------

  armAbility(id: AbilityId): void {
    const s = sessionStore.get();
    const def = ABILITY_BY_ID.get(id);
    if (!def) return;
    if ((economyStore.get().abilities[id] ?? 0) <= 0) {
      this.pushToast('Out of charges', `Buy more ${def.name} in the Shop or earn from Quizzes.`);
      return;
    }
    const now = Date.now();
    if ((s.cooldowns[id] ?? 0) > now) {
      this.pushToast(`${def.name} cooling down`, `Ready in ${Math.ceil((s.cooldowns[id] - now) / 1000)}s.`);
      return;
    }
    if (!def.targeted) {
      if (id === 'fill') {
        if (!consumeAbility('fill')) return;
        const max = getMaxClicks(economyStore.get(), authStore.get().isGuest);
        sessionStore.set({ clicks: max, maxClicks: max, fillFlashSeq: s.fillFlashSeq + 1, cooldowns: { ...s.cooldowns, fill: now + def.cooldownSec * 1000 } });
        sound.fillChime();
        this.pushToast('Troops Refilled', `${max} / ${max} ready.`);
      } else if (id === 'overcharge') {
        if (!consumeAbility('overcharge')) return;
        sessionStore.set({ overchargeUntil: performance.now() + OVERCHARGE_DURATION_MS, cooldowns: { ...s.cooldowns, overcharge: now + def.cooldownSec * 1000 } });
        sound.fillChime();
        this.pushToast('Overcharge Active', '2x regen for 20s.');
      }
      return;
    }
    const next = s.armedAbility === id ? null : id;
    sessionStore.set({ armedAbility: next });
    if (!next) this.fx?.setPreview([], 0);
    else this.updateHoverPreview(s.hoverTile);
    sound.tick();
  }

  cancelArmedAbility(): void {
    if (sessionStore.get().armedAbility) {
      sessionStore.set({ armedAbility: null });
      this.fx?.setPreview([], 0);
      sound.tick();
    }
  }

  updateHoverPreview(tileIndex: number): void {
    const armed = sessionStore.get().armedAbility;
    if (!armed || tileIndex < 0 || !this.fx) { this.fx?.setPreview([], 0); return; }
    const fid = profileStore.get().factionId;
    if (!fid) return;
    if (armed === 'bomb') this.fx.setPreview(getBombTiles(this.land, this.fx.getCenters(), tileIndex), 1);
    else if (armed === 'shield') this.fx.setPreview(getShieldPreviewTiles(this.land, tileIndex), 2);
    else if (armed === 'spear') {
      this.fx.setPreview(
        getSpearTiles(this.land, this.fx.getCenters(), tileIndex, this.fx.getAimDir(), (i) => this.activeAdapter.ownerOf(i), fid),
        3,
      );
    }
  }

  private fireArmedAbility(tileIndex: number, armed: AbilityId, fid: FactionId): TapResult | null {
    const def = ABILITY_BY_ID.get(armed);
    if (!def || !this.fx) return null;
    const now = Date.now();
    if (now < sessionStore.get().actionCooldownUntil) return null;
    sessionStore.set({ actionCooldownUntil: now + ACTION_DEBOUNCE_MS });

    if (armed === 'bomb') {
      const tiles = getBombTiles(this.land, this.fx.getCenters(), tileIndex);
      if (!tiles.length || !consumeAbility('bomb')) return null;
      let capturedCount = 0;
      let shieldHits = 0;
      if (this.activeAdapter === this.remoteAdapter) this.remoteAdapter.sendBomb(tileIndex, tiles, fid);
      for (const idx of tiles) {
        const res = this.activeAdapter.claimWithOutcome(idx, fid, { source: 'player' });
        if (res.hitShield) { shieldHits++; this.fx.spawnSpark(idx); }
        else if (res.event && res.event.previous !== fid) {
          capturedCount++;
          recordCaptureDrip(this.activeAdapter.landValueOfTile(idx));
        }
      }
      this.recordBatchStats(capturedCount, tiles[0], fid);
      sessionStore.set((st) => ({ armedAbility: null, cooldowns: { ...st.cooldowns, bomb: now + def.cooldownSec * 1000 } }));
      this.fx.setPreview([], 0);
      this.fx.spawnBombShockwave(tileIndex, factionRgb(fid));
      sound.boom();
      this.pushToast('Bomb Detonated', shieldHits > 0 ? `${capturedCount} captured · ${shieldHits} shields chipped` : `${capturedCount} tiles captured`);
      return { factionId: fid, streak: sessionStore.get().streak, captured: capturedCount > 0, bombUsed: true, tiles };
    }

    if (armed === 'shield') {
      if (this.activeAdapter.ownerOf(tileIndex) !== fid) {
        sound.deflect();
        this.pushToast('Shield requires your tile', 'Select a tile owned by your country.');
        return null;
      }
      const curShields = this.activeAdapter.shieldOfTile(tileIndex);
      if (curShields >= MAX_TILE_SHIELDS) {
        sound.deflect();
        this.pushToast('Max Shield Reached', `Already ${MAX_TILE_SHIELDS}/${MAX_TILE_SHIELDS}.`);
        return null;
      }
      if (!consumeAbility('shield')) return null;
      if (this.activeAdapter === this.remoteAdapter) this.remoteAdapter.sendShield(tileIndex, fid);
      this.activeAdapter.addShield(tileIndex, fid);
      profileStore.set((p) => ({ shieldsPlaced: p.shieldsPlaced + 1 }));
      const nextStock = economyStore.get().abilities.shield ?? 0;
      const nextShields = this.activeAdapter.shieldOfTile(tileIndex);
      sessionStore.set((st) => ({ armedAbility: nextStock > 0 ? 'shield' : null, cooldowns: { ...st.cooldowns, shield: now + def.cooldownSec * 1000 } }));
      if (nextStock <= 0) this.fx.setPreview([], 0);
      sound.shieldPulse();
      this.pushToast(`Shield ${nextShields}/${MAX_TILE_SHIELDS}`, `${nextShields + 1} hits required to take`, 'shield');
      return { factionId: fid, streak: sessionStore.get().streak, captured: false, shieldUsed: true, tiles: [tileIndex] };
    }

    if (armed === 'spear') {
      const tiles = getSpearTiles(this.land, this.fx.getCenters(), tileIndex, this.fx.getAimDir(), (i) => this.activeAdapter.ownerOf(i), fid);
      if (!tiles.length || !consumeAbility('spear')) return null;
      let capturedCount = 0;
      let shieldHits = 0;
      if (this.activeAdapter === this.remoteAdapter) this.remoteAdapter.sendSpear(tiles, fid);
      for (const idx of tiles) {
        const res = this.activeAdapter.claimWithOutcome(idx, fid, { source: 'player' });
        if (res.hitShield) { shieldHits++; this.fx.spawnSpark(idx); }
        else if (res.event && res.event.previous !== fid) {
          capturedCount++;
          recordCaptureDrip(this.activeAdapter.landValueOfTile(idx));
        }
      }
      this.recordBatchStats(capturedCount, tiles[0], fid);
      sessionStore.set((st) => ({ armedAbility: null, cooldowns: { ...st.cooldowns, spear: now + def.cooldownSec * 1000 } }));
      this.fx.setPreview([], 0);
      sound.pop(Math.max(6, sessionStore.get().streak), true);
      this.pushToast('Spear Strike', shieldHits > 0 ? `${capturedCount} captured · ${shieldHits} shields hit` : `${capturedCount} tiles captured`);
      return { factionId: fid, streak: sessionStore.get().streak, captured: capturedCount > 0, spearUsed: true, tiles };
    }
    return null;
  }

  private recordBatchStats(capturedCount: number, seedTile: number, fid: FactionId): void {
    if (capturedCount <= 0) return;
    const p = profileStore.get();
    const patch: Partial<Profile> = { totalCaptures: p.totalCaptures + capturedCount };
    const region = this.land.regions[seedTile];
    if (!p.regionsCaptured.includes(region)) patch.regionsCaptured = [...p.regionsCaptured, region];
    const size = this.territorySize(seedTile, fid);
    if (size > p.bestTerritory) patch.bestTerritory = size;
    profileStore.set(patch);
  }

  handleTap(tileIndex: number): TapResult | null {
    const s = sessionStore.get();
    if (s.mode === 'menu' || s.pauseOpen || s.settingsOpen || s.pickerOpen || s.formationsOpen || s.accountOpen) return null;
    const p = profileStore.get();
    const fid = p.factionId;
    if (!fid) { sessionStore.set({ pickerOpen: true }); return null; }

    if (s.armedAbility) return this.fireArmedAbility(tileIndex, s.armedAbility, fid);
    const nowMs = Date.now();
    if (nowMs < s.actionCooldownUntil) return null;
    if (s.clicks < 1) { sound.deflect(); return null; }

    const now = performance.now();
    const streak = now - this.lastTapAt < STREAK_WINDOW_MS ? s.streak + 1 : 1;
    this.lastTapAt = now;
    clearTimeout(this.streakTimer);
    this.streakTimer = setTimeout(() => sessionStore.set({ streak: 0 }), STREAK_WINDOW_MS + 60);

    const outcome = this.activeAdapter.claimWithOutcome(tileIndex, fid, { source: 'player' });
    sessionStore.set({ streak, lastTapAt: now, actionCooldownUntil: nowMs + ACTION_DEBOUNCE_MS, clicks: Math.max(0, s.clicks - 1) });

    if (outcome.hitShield) {
      sound.deflect();
      this.fx?.spawnSpark(tileIndex);
      this.pushWarEvent('shield', `Shield deflected strike on ${this.land.provinces[this.land.provinceIndices[tileIndex]]?.name ?? 'tile'}`, countryIdOf(fid));
      return { factionId: fid, streak, captured: false, hitShield: true };
    }
    if (!outcome.event) return null;

    const captured = outcome.event.previous !== fid;
    const patch: Partial<Profile> = {};
    if (streak > p.bestStreak) patch.bestStreak = streak;
    if (captured) {
      patch.totalCaptures = p.totalCaptures + 1;
      const region = this.land.regions[tileIndex];
      if (!p.regionsCaptured.includes(region)) patch.regionsCaptured = [...p.regionsCaptured, region];
      const size = this.territorySize(tileIndex, fid);
      if (size > p.bestTerritory) patch.bestTerritory = size;
      recordCaptureDrip(this.activeAdapter.landValueOfTile(tileIndex));
    }
    if (Object.keys(patch).length) profileStore.set(patch);
    sound.pop(streak, captured);
    return { factionId: fid, streak, captured };
  }

  territorySize(start: number, fid: FactionId): number {
    const seen = new Set<number>([start]);
    const queue = [start];
    while (queue.length && seen.size < TERRITORY_SCAN_CAP) {
      const cur = queue.pop()!;
      for (const j of getHexNeighbors(this.land, cur)) {
        if (seen.has(j) || this.activeAdapter.ownerOf(j) !== fid) continue;
        seen.add(j);
        queue.push(j);
      }
    }
    return seen.size;
  }

  claimActiveMilestone(key: keyof MilestoneTiers, progress: number): void {
    const reward = claimMilestone(key, progress);
    if (reward > 0) {
      sound.reward();
      this.pushToast('Milestone Claimed', `+${reward} Tokens earned`);
    }
  }

  setFaction(id: FactionId): void {
    profileStore.set({ factionId: id });
    sessionStore.set({ pickerOpen: false, streak: 0, armedAbility: null });
    this.fx?.setPreview([], 0);
    if (sessionStore.get().mode !== 'menu') this.flyToFaction(id);
    sound.tick();
  }

  flyToFaction(id?: FactionId): void {
    const fid = id ?? profileStore.get().factionId;
    const f = factionById(fid);
    if (!f) return;
    const tiles = f.tiles ?? 100;
    const distance = (tiles > 2500 ? 1.85 : tiles > 600 ? 1.5 : tiles > 120 ? 1.28 : 1.14) * GLOBE_RADIUS;
    sessionStore.set({ flyTarget: { lat: f.lat, lng: f.lng, distance, seq: flySeq++ } });
  }

  setTheme(id: ThemeId): void { profileStore.set({ theme: id }); sound.tick(); }
  setRipple(id: RippleStyle): void {
    if (!profileStore.get().ripples.includes(id)) return;
    profileStore.set({ ripple: id }); sound.tick();
  }
  toggleMute(): void {
    const muted = !profileStore.get().muted;
    profileStore.set({ muted }); sound.setMuted(muted);
    if (!muted) sound.tick();
  }
  toggleBots(): void {
    if (sessionStore.get().mode !== 'singleplayer') return;
    const botsEnabled = !profileStore.get().botsEnabled;
    profileStore.set({ botsEnabled }); this.bots.setEnabled(botsEnabled); sound.tick();
  }
  toggleBorders(): void { profileStore.set({ bordersVisible: !profileStore.get().bordersVisible }); sound.tick(); }

  pushToast(title: string, body: string, kind: Toast['kind'] = 'default'): void {
    const color = factionById(profileStore.get().factionId)?.color;
    const t: Toast = { id: toastId++, title, body, color, kind };
    sessionStore.set((s) => ({ toasts: [...s.toasts.slice(-2), t] }));
    setTimeout(() => sessionStore.set((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), 3600);
  }

  dispose(): void {
    this.stopAutoSave();
    clearInterval(this.spShieldTimer);
    clearInterval(this.regenTimer);
    clearTimeout(this.streakTimer);
    clearTimeout(this.alertTimer);
    this.bots.setEnabled(false);
    this.quizzes.dispose();
    this.remoteAdapter.disconnect();
    this.adapterUnsubs.forEach((u) => u());
    this.statusUnsub?.();
    this.authUnsub?.();
  }
}
