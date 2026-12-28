import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { FACTIONS } from '../game/factions';
import type { GameController } from '../game/GameController';
import { profileStore } from '../game/profile';
import { Hex } from './icons';

const fmt = new Intl.NumberFormat('en-US');

/** Re-render at most ~3x/s regardless of claim throughput. */
function useThrottledClaims(game: GameController, ms = 320): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = game.adapter.subscribe(() => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        setTick((t) => t + 1);
      }, ms);
    });
    return () => {
      unsub();
      clearTimeout(timer);
    };
  }, [game, ms]);
}

export function Leaderboard({ game }: { game: GameController }) {
  useThrottledClaims(game);
  const mine = useStore(profileStore, (s) => s.factionId);
  const counts = game.adapter.counts();
  const total = game.land.cells.length;
  const claimed = game.adapter.totalClaimed();
  const ranked = FACTIONS.map((f) => ({ f, n: counts.get(f.id) ?? 0 })).sort((a, b) => b.n - a.n);
  const top = ranked.slice(0, 5);
  const myRank = ranked.findIndex((r) => r.f.id === mine);
  const leader = Math.max(1, top[0]?.n ?? 1);

  return (
    <div className="glass pointer-events-auto w-[228px] rounded-2xl p-3.5 sm:w-[248px]">
      <div className="flex items-baseline justify-between">
        <span className="text-[10px] font-semibold tracking-[0.18em] text-white/45 uppercase">Territory</span>
        <span className="font-mono text-[10px] text-white/40 tabular-nums">{((claimed / total) * 100).toFixed(1)}%</span>
      </div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="text-xl font-semibold tracking-tight tabular-nums">{fmt.format(claimed)}</span>
        <span className="text-[11px] text-white/40 tabular-nums">/ {fmt.format(total)} tiles</span>
      </div>
      <div className="mt-2 flex h-1 overflow-hidden rounded-full bg-white/[0.06]">
        {ranked.map(({ f, n }) => (
          <div key={f.id} style={{ width: `${(n / total) * 100}%`, background: f.color }} className="h-full transition-[width] duration-500" />
        ))}
      </div>

      <ol className="mt-3 space-y-1.5">
        {top.map(({ f, n }, i) => (
          <Row key={f.id} rank={i + 1} name={f.name} color={f.color} n={n} pct={n / leader} isMine={f.id === mine} />
        ))}
        {mine && myRank >= 5 && (
          <>
            <li className="mx-1 border-t border-dashed border-white/10" />
            <Row rank={myRank + 1} name={ranked[myRank].f.name} color={ranked[myRank].f.color} n={ranked[myRank].n} pct={ranked[myRank].n / leader} isMine />
          </>
        )}
      </ol>
    </div>
  );
}

function Row({ rank, name, color, n, pct, isMine }: { rank: number; name: string; color: string; n: number; pct: number; isMine: boolean }) {
  return (
    <li className={`relative flex items-center gap-2 rounded-lg px-1.5 py-1 ${isMine ? 'bg-white/[0.06]' : ''}`}>
      <span className="w-3 text-right font-mono text-[10px] text-white/30 tabular-nums">{rank}</span>
      <Hex color={color} size={11} />
      <span className={`min-w-0 flex-1 truncate text-[12px] ${isMine ? 'font-semibold text-white' : 'text-white/75'}`}>{name}</span>
      {isMine && <span className="rounded bg-white/10 px-1 text-[8.5px] font-bold tracking-wider text-white/70">YOU</span>}
      <span className="w-10 text-right font-mono text-[11px] text-white/70 tabular-nums">{fmt.format(n)}</span>
      <span className="absolute right-1.5 bottom-0 left-7 h-px overflow-hidden">
        <span className="block h-full origin-left transition-transform duration-500" style={{ background: color, opacity: 0.45, transform: `scaleX(${pct})` }} />
      </span>
    </li>
  );
}
