import { useEffect, useState } from 'react';
import { sound } from '../audio/soundEngine';
import { authStore } from '../game/auth';
import { factionById } from '../game/factions';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { deleteSinglePlayerSlot, listSaveSlots, type Difficulty, type SaveSlotId, type SaveSlotMeta } from '../game/saveManager';
import { defaultStatusUrl } from '../game/WebSocketGameStateAdapter';
import { useStore } from '../lib/store';
import { CountryFlag } from './CountryFlag';
import { IconArrowLeft, IconGlobe, IconPlay, IconSettings, IconTrash } from './icons';
import { PicAccount } from './PictureIcons';

type MenuView = 'root' | 'slots' | 'newgame';

const DIFFICULTIES: { id: Difficulty; label: string; desc: string }[] = [
  { id: 'chill', label: 'Chill', desc: 'Relaxed AI expansion' },
  { id: 'normal', label: 'Normal', desc: 'Balanced global rivals' },
  { id: 'aggressive', label: 'Aggressive', desc: 'Fast, fierce AI borders' },
];

const AI_COUNTS = [12, 24, 40];

function formatTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function MainMenu({ game }: { game: GameController }) {
  const factionId = useStore(profileStore, (s) => s.factionId);
  const auth = useStore(authStore, (s) => s);
  const country = factionById(factionId);
  const [view, setView] = useState<MenuView>('root');
  const [slots, setSlots] = useState<(SaveSlotMeta | null)[]>(() => listSaveSlots());
  const [targetSlot, setTargetSlot] = useState<SaveSlotId>(1);
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [aiCount, setAiCount] = useState<number>(24);
  const [lobbyOnline, setLobbyOnline] = useState<number | null>(null);

  // Poll the global multiplayer lobby status while on the Main Menu.
  useEffect(() => {
    let active = true;
    const poll = () => {
      fetch(defaultStatusUrl())
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { online?: number } | null) => {
          if (active && d && typeof d.online === 'number') setLobbyOnline(d.online);
          else if (active) setLobbyOnline(null);
        })
        .catch(() => {
          if (active) setLobbyOnline(null);
        });
    };
    poll();
    const id = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  const refreshSlots = () => setSlots(listSaveSlots());

  const openNewGame = (slot: SaveSlotId) => {
    sound.tick();
    setTargetSlot(slot);
    setView('newgame');
  };

  return (
    <div className="animate-fade pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/25 p-4">
      <div className="glass animate-rise relative w-full max-w-[460px] rounded-3xl p-6 sm:p-7">
        {view === 'root' && (
          <>
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-semibold tracking-[0.26em] text-white/45 uppercase">
                  Real-World Territory Globe
                </div>
                <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">HEXGLOBE</h1>
              </div>
              <div
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  lobbyOnline !== null
                    ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                    : 'border-white/10 bg-white/5 text-white/45'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    lobbyOnline !== null ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]' : 'bg-white/35'
                  }`}
                />
                {lobbyOnline !== null ? `${lobbyOnline} Online` : 'Lobby Offline'}
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={() => game.startGlobalMultiplayer()}
                className="group flex w-full items-center justify-between rounded-2xl bg-sky-500 px-5 py-3.5 text-left font-semibold text-white shadow-[0_10px_30px_-10px_rgba(14,165,233,0.65)] transition-all hover:bg-sky-400 active:scale-[0.99]"
              >
                <div className="flex items-center gap-3">
                  <IconGlobe className="h-5 w-5" />
                  <div>
                    <div className="text-[14px] font-semibold">Global Multiplayer</div>
                    <div className="text-[11px] font-normal text-sky-100/80">
                      One shared world · {lobbyOnline !== null ? `${lobbyOnline} live now` : 'Auto-reconnect lobby'}
                    </div>
                  </div>
                </div>
                <IconPlay className="opacity-80 transition-transform group-hover:translate-x-0.5" />
              </button>

              <button
                onClick={() => {
                  sound.tick();
                  refreshSlots();
                  setView('slots');
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.06] px-5 py-3.5 text-left transition-all hover:bg-white/[0.11] active:scale-[0.99]"
              >
                <div>
                  <div className="text-[14px] font-semibold text-white">Single Player</div>
                  <div className="text-[11px] text-white/50">3 save slots · AI nations & difficulty</div>
                </div>
                <span className="font-mono text-[11px] text-white/40">
                  {slots.filter(Boolean).length}/3 saved
                </span>
              </button>

              <button
                onClick={() => {
                  sound.tick();
                  sessionStore.set({ accountOpen: true });
                }}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-left transition-colors hover:bg-white/[0.09]"
              >
                <div className="flex items-center gap-2.5">
                  <PicAccount size={22} loggedIn={!auth.isGuest} />
                  <div>
                    <div className="text-[12.5px] font-semibold text-white">{auth.username}</div>
                    <div className="text-[10px] text-white/45">
                      {auth.isGuest ? 'Guest (40 troop cap · chat locked)' : 'Signed in · Chat & full troop limit'}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-amber-300">
                  {auth.isGuest ? 'Sign Up' : 'Account'}
                </span>
              </button>

              <div className="mt-0.5 grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    sound.tick();
                    sessionStore.set({ pickerOpen: true });
                  }}
                  className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.09]"
                >
                  <CountryFlag code={country?.code} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[9.5px] tracking-wider text-white/40 uppercase">Country</div>
                    <div className="truncate text-[12.5px] font-semibold text-white">{country?.name ?? 'Choose'}</div>
                  </div>
                </button>

                <button
                  onClick={() => {
                    sound.tick();
                    sessionStore.set({ settingsOpen: true });
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-[13px] font-medium text-white/85 transition-colors hover:bg-white/[0.09]"
                >
                  <IconSettings className="h-4 w-4 text-white/70" />
                  Settings
                </button>
              </div>
            </div>
          </>
        )}

        {view === 'slots' && (
          <>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  sound.tick();
                  setView('root');
                }}
                className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
                aria-label="Back"
              >
                <IconArrowLeft />
              </button>
              <div>
                <h2 className="text-lg font-semibold text-white">Single Player Saves</h2>
                <p className="text-[11.5px] text-white/45">Auto-saves every 30s and when returning to menu.</p>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {([1, 2, 3] as SaveSlotId[]).map((slotId, idx) => {
                const meta = slots[idx];
                const f = meta ? factionById(meta.playerCountryId) : undefined;
                return (
                  <div
                    key={slotId}
                    className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5"
                  >
                    {meta ? (
                      <div className="flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="font-mono text-[10px] text-white/40">#{slotId}</span>
                            <CountryFlag code={f?.code} size="md" />
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-semibold text-white">
                                {f?.name ?? meta.playerCountryId}
                              </div>
                              <div className="text-[11px] text-white/45">
                                {meta.playerTiles.toLocaleString()} tiles ({meta.worldPercent.toFixed(1)}%) ·{' '}
                                <span className="capitalize">{meta.difficulty}</span> AI · {formatTime(meta.lastPlayed)}
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => game.resumeSinglePlayer(slotId)}
                            className="flex-1 rounded-xl bg-sky-500 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-sky-400"
                          >
                            Resume
                          </button>
                          <button
                            onClick={() => openNewGame(slotId)}
                            className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-[12px] text-white/80 hover:bg-white/10"
                          >
                            Overwrite
                          </button>
                          <button
                            onClick={() => {
                              sound.tick();
                              deleteSinglePlayerSlot(slotId);
                              refreshSlots();
                            }}
                            className="rounded-xl border border-white/10 bg-white/5 p-1.5 text-white/50 hover:bg-rose-500/20 hover:text-rose-300"
                            title="Delete save"
                            aria-label="Delete save"
                          >
                            <IconTrash />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 text-white/45">
                          <span className="font-mono text-[10px]">#{slotId}</span>
                          <span className="text-[13px]">Empty Slot</span>
                        </div>
                        <button
                          onClick={() => openNewGame(slotId)}
                          className="rounded-xl bg-white/10 px-4 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-white/20"
                        >
                          New Game
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {view === 'newgame' && (
          <>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  sound.tick();
                  setView('slots');
                }}
                className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
                aria-label="Back"
              >
                <IconArrowLeft />
              </button>
              <div>
                <h2 className="text-lg font-semibold text-white">New Game · Slot #{targetSlot}</h2>
                <p className="text-[11.5px] text-white/45">Configure your country and AI opponents.</p>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <button
                onClick={() => {
                  sound.tick();
                  sessionStore.set({ pickerOpen: true });
                }}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 hover:bg-white/[0.08]"
              >
                <div className="flex items-center gap-3">
                  <CountryFlag code={country?.code} size="md" />
                  <div className="text-left">
                    <div className="text-[10px] tracking-wider text-white/40 uppercase">Your Country</div>
                    <div className="text-[13px] font-semibold text-white">{country?.name ?? 'Choose'}</div>
                  </div>
                </div>
                <span className="text-[11px] text-sky-300">Change</span>
              </button>

              <div>
                <div className="mb-1.5 text-[10px] font-semibold tracking-[0.16em] text-white/45 uppercase">AI Difficulty</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {DIFFICULTIES.map((d) => {
                    const active = difficulty === d.id;
                    return (
                      <button
                        key={d.id}
                        onClick={() => {
                          sound.tick();
                          setDifficulty(d.id);
                        }}
                        className={`rounded-xl border p-2 text-center transition-colors ${
                          active
                            ? 'border-sky-400/50 bg-sky-500/20 text-white'
                            : 'border-white/10 bg-white/[0.03] text-white/60 hover:bg-white/[0.08]'
                        }`}
                      >
                        <div className="text-[12px] font-semibold">{d.label}</div>
                        <div className="mt-0.5 text-[9.5px] text-white/45">{d.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[10px] font-semibold tracking-[0.16em] text-white/45 uppercase">
                  AI Nations: {aiCount}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {AI_COUNTS.map((c) => (
                    <button
                      key={c}
                      onClick={() => {
                        sound.tick();
                        setAiCount(c);
                      }}
                      className={`rounded-xl border py-2 text-[12.5px] font-semibold transition-colors ${
                        aiCount === c
                          ? 'border-sky-400/50 bg-sky-500/20 text-white'
                          : 'border-white/10 bg-white/[0.03] text-white/60 hover:bg-white/[0.08]'
                      }`}
                    >
                      {c} Nations
                    </button>
                  ))}
                </div>
              </div>

              <button
                onClick={() => game.startNewSinglePlayer(targetSlot, difficulty, aiCount)}
                className="w-full rounded-2xl bg-sky-500 py-3 text-[14px] font-semibold text-white shadow-[0_10px_28px_-10px_rgba(14,165,233,0.7)] transition-colors hover:bg-sky-400 active:scale-[0.99]"
              >
                Start Campaign
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
