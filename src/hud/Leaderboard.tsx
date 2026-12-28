import { useEffect, useState } from 'react';
import { sound } from '../audio/soundEngine';
import { FACTIONS, factionByCountryId } from '../game/factions';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { CountryFlag } from './CountryFlag';
import { IconClose, IconExpand, IconGem, IconMenu, IconTrophy, IconUsers } from './icons';

const fmt = new Intl.NumberFormat('en-US');

function useThrottledClaims(game: GameController, ms = 320): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const kick = () => {
      if (timer) return;
      timer = setTimeout(() => { timer = undefined; setTick((t) => t + 1); }, ms);
    };
    const u1 = game.subscribeClaims(kick);
    const u2 = game.subscribeSnapshot(() => setTick((t) => t + 1));
    return () => { u1(); u2(); clearTimeout(timer); };
  }, [game, ms]);
}

export function Leaderboard({ game }: { game: GameController }) {
  useThrottledClaims(game);
  const mine = useStore(profileStore, (s) => s.factionId);
  const mode = useStore(sessionStore, (s) => s.mode);
  const slot = useStore(sessionStore, (s) => s.activeSlot);
  const difficulty = useStore(sessionStore, (s) => s.difficulty);
  const conn = useStore(sessionStore, (s) => s.connection);
  const sortMode = useStore(sessionStore, (s) => s.leaderboardSort);

  const counts = game.adapter.countsByCountryId();
  const values = game.adapter.valueByCountryId();
  const total = game.land.cells.length;
  const claimed = game.adapter.totalClaimed();

  const activeRanked = FACTIONS.map((f) => ({
    f,
    tiles: counts[f.countryId] ?? 0,
    val: values[f.countryId] ?? 0,
  }))
    .filter((r) => r.tiles > 0)
    .sort((a, b) => (sortMode === 'value' ? b.val - a.val : b.tiles - a.tiles));

  const top = activeRanked.slice(0, 5);
  const myActiveIdx = activeRanked.findIndex((r) => r.f.id === mine);
  const myFaction = FACTIONS.find((f) => f.id === mine);
  const showPinnedMine = mine && myFaction && (myActiveIdx === -1 || myActiveIdx >= 5);
  const leaderMetric = Math.max(1, sortMode === 'value' ? top[0]?.val ?? 1 : top[0]?.tiles ?? 1);

  return (
    <div className="hud-scaled origin-top-left flex flex-col gap-2">
      <div className="pointer-events-auto flex items-center gap-2">
        <button
          onClick={() => { sound.tick(); sessionStore.set({ pauseOpen: true }); }}
          className="glass flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium text-white/85 transition-colors hover:text-white active:scale-95"
          aria-label="Open menu"
        >
          <IconMenu />
          <span>Menu</span>
        </button>

        {mode === 'multiplayer' ? (
          <div className={`glass flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium ${conn.status === 'live' ? 'text-emerald-200' : conn.status === 'offline' ? 'text-rose-200' : 'text-amber-200'}`}>
            <IconUsers size={12} />
            {conn.status === 'live' ? `Live · ${conn.online}` : conn.status === 'connecting' ? 'Connecting...' : conn.status === 'reconnecting' ? 'Reconnecting...' : 'Offline'}
          </div>
        ) : (
          <div className="glass rounded-full px-2.5 py-1.5 text-[10.5px] font-medium text-white/65 capitalize">
            Slot #{slot ?? 1} · {difficulty}
          </div>
        )}
      </div>

      <div className="glass pointer-events-auto w-[240px] rounded-2xl p-3 sm:w-[258px]">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1 text-[10px] font-semibold tracking-[0.16em] text-white/45 uppercase">
            <IconTrophy size={11} className="text-amber-300" />
            Rankings
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => { sound.tick(); sessionStore.set({ leaderboardSort: sortMode === 'tiles' ? 'value' : 'tiles' }); }}
              className="flex items-center gap-0.5 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] text-white/65 hover:bg-white/15 hover:text-white"
              title="Toggle sort between Tiles and Land Value"
            >
              {sortMode === 'value' ? <><IconGem size={10} className="text-amber-300" /> Val</> : 'Tiles'}
            </button>
            <button
              onClick={() => { sound.tick(); sessionStore.set({ leaderboardExpanded: true }); }}
              title="Expand full rankings"
              aria-label="Expand leaderboard"
              className="rounded p-0.5 text-white/40 hover:bg-white/10 hover:text-white"
            >
              <IconExpand />
            </button>
          </div>
        </div>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className="text-lg font-semibold tracking-tight tabular-nums">{fmt.format(claimed)}</span>
          <span className="text-[10.5px] text-white/40 tabular-nums">/ {fmt.format(total)} ({((claimed / total) * 100).toFixed(1)}%)</span>
        </div>
        <div className="mt-2 flex h-1 overflow-hidden rounded-full bg-white/[0.06]">
          {activeRanked.slice(0, 14).map(({ f, tiles }) => (
            <div key={f.id} style={{ width: `${(tiles / total) * 100}%`, background: f.color }} className="h-full transition-[width] duration-500" />
          ))}
        </div>

        <ol className="mt-2.5 space-y-1">
          {top.length === 0 && <li className="py-2 text-center text-[11px] text-white/35">Tap land to claim the first tile</li>}
          {top.map(({ f, tiles, val }, i) => (
            <Row
              key={f.id}
              rank={i + 1}
              code={f.code}
              name={f.name}
              color={f.color}
              label={sortMode === 'value' ? val.toFixed(0) : fmt.format(tiles)}
              pct={(sortMode === 'value' ? val : tiles) / leaderMetric}
              isMine={f.id === mine}
            />
          ))}
          {showPinnedMine && myFaction && (
            <>
              <li className="mx-1 border-t border-dashed border-white/10" />
              <Row
                rank={myActiveIdx >= 0 ? myActiveIdx + 1 : activeRanked.length + 1}
                code={myFaction.code}
                name={myFaction.name}
                color={myFaction.color}
                label={sortMode === 'value' ? (myActiveIdx >= 0 ? activeRanked[myActiveIdx].val.toFixed(0) : '0') : fmt.format(myActiveIdx >= 0 ? activeRanked[myActiveIdx].tiles : 0)}
                pct={myActiveIdx >= 0 ? (sortMode === 'value' ? activeRanked[myActiveIdx].val : activeRanked[myActiveIdx].tiles) / leaderMetric : 0}
                isMine
              />
            </>
          )}
        </ol>
      </div>
    </div>
  );
}

export function LeaderboardModal({ game }: { game: GameController }) {
  useThrottledClaims(game, 500);
  const mine = useStore(profileStore, (s) => s.factionId);
  const counts = game.adapter.countsByCountryId();
  const values = game.adapter.valueByCountryId();
  const total = game.land.cells.length;
  const activeRanked = FACTIONS.map((f) => ({ f, tiles: counts[f.countryId] ?? 0, val: values[f.countryId] ?? 0 }))
    .filter((r) => r.tiles > 0)
    .sort((a, b) => b.tiles - a.tiles);
  const contributors = game.adapter === game.remoteAdapter ? game.remoteAdapter.getContributors() : [];

  const close = () => { sound.tick(); sessionStore.set({ leaderboardExpanded: false }); };

  return (
    <div className="animate-fade pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[3px]" onClick={close}>
      <div className="glass animate-rise relative flex w-full max-w-[490px] flex-col rounded-3xl p-5" onClick={(e) => e.stopPropagation()}>
        <button onClick={close} className="absolute top-4 right-4 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white" aria-label="Close rankings">
          <IconClose />
        </button>

        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <IconTrophy className="text-amber-300" /> World Rankings
        </h2>
        <p className="text-[11.5px] text-white/45">{activeRanked.length} active nations holding territory</p>

        <div className="scroll-thin mt-3 max-h-[44vh] space-y-1 overflow-y-auto pr-1">
          {activeRanked.map(({ f, tiles, val }, i) => (
            <div key={f.id} className={`flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 ${f.id === mine ? 'bg-white/10' : 'bg-white/[0.025]'}`}>
              <span className="w-5 text-right font-mono text-[11px] text-white/40 tabular-nums">{i + 1}</span>
              <CountryFlag code={f.code} size="sm" />
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-white">{f.name}</span>
              <span className="flex items-center gap-0.5 font-mono text-[10px] text-amber-200/80 tabular-nums" title="Weighted Land Value score">
                <IconGem size={10} className="text-amber-300" />{val.toFixed(0)}
              </span>
              <span className="w-11 text-right font-mono text-[10px] text-white/45 tabular-nums">{((tiles / total) * 100).toFixed(1)}%</span>
              <span className="w-12 text-right font-mono text-[11.5px] font-semibold text-white tabular-nums">{fmt.format(tiles)}</span>
            </div>
          ))}
        </div>

        {contributors.length > 0 && (
          <div className="mt-4 border-t border-white/10 pt-3">
            <div className="mb-2 text-[10px] font-semibold tracking-[0.16em] text-white/45 uppercase">Top Session Contributors</div>
            <div className="grid grid-cols-2 gap-1.5">
              {contributors.slice(0, 6).map((c) => {
                const f = factionByCountryId(c.countryId);
                return (
                  <div key={c.countryId} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-[11.5px]">
                    <CountryFlag code={f?.code} size="xs" />
                    <span className="min-w-0 flex-1 truncate text-white/80">{f?.name ?? `#${c.countryId}`}</span>
                    <span className="font-mono text-[10.5px] text-amber-200 tabular-nums">{c.clicks}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ rank, code, name, color, label, pct, isMine }: { rank: number; code: string; name: string; color: string; label: string; pct: number; isMine: boolean }) {
  return (
    <li className={`relative flex items-center gap-2 rounded-lg px-1.5 py-1 ${isMine ? 'bg-white/[0.08]' : ''}`}>
      <span className="w-3 text-right font-mono text-[10px] text-white/30 tabular-nums">{rank}</span>
      <CountryFlag code={code} size="xs" />
      <span className={`min-w-0 flex-1 truncate text-[12px] ${isMine ? 'font-semibold text-white' : 'text-white/75'}`}>{name}</span>
      {isMine && <span className="rounded bg-white/10 px-1 text-[8.5px] font-bold tracking-wider text-white/75">YOU</span>}
      <span className="w-10 text-right font-mono text-[11px] text-white/70 tabular-nums">{label}</span>
      <span className="absolute right-1.5 bottom-0 left-7 h-px overflow-hidden">
        <span className="block h-full origin-left transition-transform duration-500" style={{ background: color, opacity: 0.5, transform: `scaleX(${pct})` }} />
      </span>
    </li>
  );
}
