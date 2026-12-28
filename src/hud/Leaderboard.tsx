import { useEffect, useState } from 'react';
import { sound } from '../audio/soundEngine';
import { authStore } from '../game/auth';
import { FACTIONS, getDisplayCountry } from '../game/factions';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { BadgeIcon } from './BadgeIcon';
import { CountryFlag } from './CountryFlag';
import { IconClose, IconExpand, IconMenu, IconUsers } from './icons';
import { PicGem, PicTrophy } from './PictureIcons';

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
  const activeFormations = useStore(sessionStore, (s) => s.activeFormations);
  const myBadge = useStore(authStore, (a) => (a.isGuest ? '' : a.activeBadge));

  const counts = game.adapter.countsByCountryId();
  const values = game.adapter.valueByCountryId();
  const total = game.land.tileCount;
  const claimed = game.adapter.totalClaimed();

  const activeRanked = FACTIONS.map((f) => ({
    f,
    disp: getDisplayCountry(f.countryId, activeFormations),
    tiles: counts[f.countryId] ?? 0,
    val: values[f.countryId] ?? 0,
  }))
    .filter((r) => r.tiles > 0)
    .sort((a, b) => (sortMode === 'value' ? b.val - a.val : b.tiles - a.tiles));

  const top = activeRanked.slice(0, 5);
  const myActiveIdx = activeRanked.findIndex((r) => r.f.id === mine);
  const myFaction = FACTIONS.find((f) => f.id === mine);
  const myDisp = myFaction ? getDisplayCountry(myFaction.countryId, activeFormations) : null;
  const showPinnedMine = mine && myFaction && myDisp && (myActiveIdx === -1 || myActiveIdx >= 5);
  const leaderMetric = Math.max(1, sortMode === 'value' ? top[0]?.val ?? 1 : top[0]?.tiles ?? 1);

  return (
    <div className="hud-scaled origin-top-left flex flex-col gap-2">
      <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
        <button
          onClick={() => { sound.tick(); sessionStore.set({ pauseOpen: true }); }}
          className="glass flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium text-white/85 transition-colors hover:text-white active:scale-95 sm:px-3"
          aria-label="Open menu"
        >
          <IconMenu />
          <span className="hidden sm:inline">Menu</span>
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

      <div className="glass pointer-events-auto hidden w-[240px] rounded-2xl p-3 sm:block sm:w-[258px]">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.16em] text-white/45 uppercase">
            <PicTrophy size={13} />
            Rankings
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => { sound.tick(); sessionStore.set({ leaderboardSort: sortMode === 'tiles' ? 'value' : 'tiles' }); }}
              className="flex items-center gap-0.5 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9.5px] text-white/65 hover:bg-white/15 hover:text-white"
              title="Toggle sort between Tiles and Land Value"
            >
              {sortMode === 'value' ? <><PicGem size={11} /> Val</> : 'Tiles'}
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
          {activeRanked.slice(0, 14).map(({ f, disp, tiles }) => (
            <div key={f.id} style={{ width: `${(tiles / total) * 100}%`, background: disp.color }} className="h-full transition-[width] duration-500" />
          ))}
        </div>

        <ol className="mt-2.5 space-y-1">
          {top.length === 0 && <li className="py-2 text-center text-[11px] text-white/35">Tap land to claim the first tile</li>}
          {top.map(({ f, disp, tiles, val }, i) => (
            <Row
              key={f.id}
              rank={i + 1}
              code={disp.code}
              formableId={disp.formableId}
              name={disp.name}
              color={disp.color}
              label={sortMode === 'value' ? val.toFixed(0) : fmt.format(tiles)}
              pct={(sortMode === 'value' ? val : tiles) / leaderMetric}
              isMine={f.id === mine}
              badge={f.id === mine ? myBadge : ''}
            />
          ))}
          {showPinnedMine && myDisp && (
            <>
              <li className="mx-1 border-t border-dashed border-white/10" />
              <Row
                rank={myActiveIdx >= 0 ? myActiveIdx + 1 : activeRanked.length + 1}
                code={myDisp.code}
                formableId={myDisp.formableId}
                name={myDisp.name}
                color={myDisp.color}
                label={sortMode === 'value' ? (myActiveIdx >= 0 ? activeRanked[myActiveIdx].val.toFixed(0) : '0') : fmt.format(myActiveIdx >= 0 ? activeRanked[myActiveIdx].tiles : 0)}
                pct={myActiveIdx >= 0 ? (sortMode === 'value' ? activeRanked[myActiveIdx].val : activeRanked[myActiveIdx].tiles) / leaderMetric : 0}
                isMine
                badge={myBadge}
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
  const activeFormations = useStore(sessionStore, (s) => s.activeFormations);
  const myBadge = useStore(authStore, (a) => (a.isGuest ? '' : a.activeBadge));
  const counts = game.adapter.countsByCountryId();
  const values = game.adapter.valueByCountryId();
  const total = game.land.tileCount;
  const activeRanked = FACTIONS.map((f) => ({
    f,
    disp: getDisplayCountry(f.countryId, activeFormations),
    tiles: counts[f.countryId] ?? 0,
    val: values[f.countryId] ?? 0,
  }))
    .filter((r) => r.tiles > 0)
    .sort((a, b) => b.tiles - a.tiles);
  const contributors = game.adapter === game.remoteAdapter ? game.remoteAdapter.getContributors() : [];

  const close = () => { sound.tick(); sessionStore.set({ leaderboardExpanded: false }); };

  return (
    <div className="animate-fade pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[3px]" onClick={close}>
      <div className="glass animate-rise relative flex w-full max-w-[490px] flex-col rounded-3xl p-5" onClick={(e) => e.stopPropagation()}>
        <button onClick={close} className="absolute top-4 right-4 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white" aria-label="Close rankings">
          <IconClose />
        </button>

        <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
          <PicTrophy size={20} /> World Rankings
        </h2>
        <p className="text-[11.5px] text-white/45">{activeRanked.length} active nations & empires holding territory</p>

        <div className="scroll-thin mt-3 max-h-[44vh] space-y-1 overflow-y-auto pr-1">
          {activeRanked.map(({ f, disp, tiles, val }, i) => (
            <div key={f.id} className={`flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 ${f.id === mine ? 'bg-white/10' : 'bg-white/[0.025]'}`}>
              <span className="w-5 text-right font-mono text-[11px] text-white/40 tabular-nums">{i + 1}</span>
              <CountryFlag code={disp.code} formableId={disp.formableId} size="sm" />
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[12.5px] font-medium text-white">
                <span className="truncate">{disp.name}</span>
                {f.id === mine && myBadge && <BadgeIcon id={myBadge} size={15} />}
              </span>
              <span className="flex items-center gap-0.5 font-mono text-[10px] text-amber-200/80 tabular-nums">
                <PicGem size={11} />{val.toFixed(0)}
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
                const disp = getDisplayCountry(c.countryId, activeFormations);
                return (
                  <div key={c.countryId} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-[11.5px]">
                    <CountryFlag code={disp.code} formableId={disp.formableId} size="xs" />
                    <span className="flex min-w-0 flex-1 items-center gap-1 text-white/80">
                      <span className="truncate">{disp.name}</span>
                      {c.badge && <BadgeIcon id={c.badge} size={14} />}
                    </span>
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

function Row({ rank, code, formableId, name, color, label, pct, isMine, badge }: { rank: number; code: string; formableId?: string | null; name: string; color: string; label: string; pct: number; isMine: boolean; badge?: string }) {
  return (
    <li className={`relative flex items-center gap-2 rounded-lg px-1.5 py-1 ${isMine ? 'bg-white/[0.08]' : ''}`}>
      <span className="w-3 text-right font-mono text-[10px] text-white/30 tabular-nums">{rank}</span>
      <CountryFlag code={code} formableId={formableId} size="xs" />
      <span className={`flex min-w-0 flex-1 items-center gap-1 text-[12px] ${isMine ? 'font-semibold text-white' : 'text-white/75'}`}>
        <span className="truncate">{name}</span>
        {badge && <BadgeIcon id={badge} size={14} />}
      </span>
      {isMine && <span className="rounded bg-white/10 px-1 text-[8.5px] font-bold tracking-wider text-white/75">YOU</span>}
      <span className="w-10 text-right font-mono text-[11px] text-white/70 tabular-nums">{label}</span>
      <span className="absolute right-1.5 bottom-0 left-7 h-px overflow-hidden">
        <span className="block h-full origin-left transition-transform duration-500" style={{ background: color, opacity: 0.55, transform: `scaleX(${pct})` }} />
      </span>
    </li>
  );
}
