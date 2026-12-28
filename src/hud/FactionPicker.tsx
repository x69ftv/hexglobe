import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { withAlpha } from '../lib/color';
import { FACTIONS } from '../game/factions';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { CountryFlag } from './CountryFlag';
import { IconClose, IconSearch } from './icons';

const REGION_TABS = [
  { id: -1, label: 'All' },
  { id: 2, label: 'Europe' },
  { id: 4, label: 'Asia' },
  { id: 3, label: 'Africa' },
  { id: 0, label: 'N. America' },
  { id: 1, label: 'S. America' },
  { id: 5, label: 'Oceania' },
  { id: 6, label: 'Antarctica' },
];

export function FactionPicker({ game }: { game: GameController }) {
  const current = useStore(profileStore, (s) => s.factionId);
  const [counts, setCounts] = useState(() => game.adapter.counts());
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState(-1);

  useEffect(() => {
    const id = setInterval(() => setCounts(game.adapter.counts()), 600);
    return () => clearInterval(id);
  }, [game]);

  const close = () => current && sessionStore.set({ pickerOpen: false });

  const regionNames = game.land.regionNames;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = FACTIONS.filter((f) => {
      if (region !== -1 && f.region !== region) return false;
      if (!q) return true;
      return f.name.toLowerCase().includes(q) || f.code.toLowerCase() === q;
    });
    if (q) {
      return [...list].sort((a, b) => {
        const as = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bs = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        if (as !== bs) return as - bs;
        return a.name.localeCompare(b.name);
      });
    }
    return [...list].sort((a, b) => (b.tiles ?? 0) - (a.tiles ?? 0));
  }, [query, region]);

  return (
    <div className="animate-fade pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[3px]" onClick={close}>
      <div className="glass animate-rise relative flex w-full max-w-[740px] flex-col rounded-3xl p-5 sm:p-6" onClick={(e) => e.stopPropagation()}>
        {current && (
          <button onClick={close} className="absolute top-4 right-4 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white" aria-label="Close">
            <IconClose />
          </button>
        )}
        <div className="text-[10px] font-semibold tracking-[0.2em] text-white/40 uppercase">
          {current ? 'Switch country' : 'Welcome, commander'}
        </div>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2 pr-8">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Choose your country</h1>
          <span className="font-mono text-[11px] text-white/40 tabular-nums">{filtered.length} / {FACTIONS.length}</span>
        </div>
        <p className="mt-1 text-[13px] text-white/50">
          All official ISO countries with real flags. Picking a nation flies straight to its homeland.
        </p>

        <div className="mt-4 flex flex-col gap-2.5">
          <div className="relative">
            <IconSearch className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-white/35" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${FACTIONS.length} countries (e.g. Japan, Brazil, France, Egypt)...`}
              autoFocus
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2 pr-9 pl-9 text-[13px] text-white placeholder-white/30 outline-none transition-colors focus:border-white/25 focus:bg-white/[0.07]"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-white/40 hover:bg-white/10 hover:text-white"
                aria-label="Clear search"
              >
                <IconClose width={12} height={12} />
              </button>
            )}
          </div>

          <div className="scroll-thin flex gap-1 overflow-x-auto pb-0.5">
            {REGION_TABS.map((t) => {
              const active = region === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setRegion(t.id)}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active ? 'bg-white/15 text-white' : 'bg-white/[0.03] text-white/50 hover:bg-white/[0.08] hover:text-white/80'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="scroll-thin mt-3 grid max-h-[50vh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4">
          {filtered.map((f) => {
            const active = f.id === current;
            const regName = regionNames[f.region] ?? f.continent;
            const claimed = counts.get(f.id) ?? 0;
            return (
              <button
                key={f.id}
                onClick={() => game.setFaction(f.id)}
                className="group relative flex flex-col items-start gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5 text-left transition-all duration-150 hover:border-white/20 hover:bg-white/[0.08] active:scale-[0.98]"
                style={{
                  boxShadow: active ? `0 0 0 1.5px ${f.color}, 0 8px 24px -10px ${withAlpha(f.color, 0.55)}` : undefined,
                }}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <CountryFlag code={f.code} size="md" className="transition-transform duration-200 group-hover:scale-105" />
                  <span className="font-mono text-[10px] text-white/35 tabular-nums">
                    {claimed > 0 ? `${claimed.toLocaleString()} held` : `${(f.tiles ?? 0).toLocaleString()} hex`}
                  </span>
                </div>
                <div className="w-full min-w-0">
                  <div className="truncate text-[12.5px] leading-tight font-semibold text-white">{f.name}</div>
                  <div className="mt-0.5 truncate text-[10.5px] text-white/40">{regName}</div>
                </div>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="col-span-full py-10 text-center text-[13px] text-white/40">
              No countries match “{query}”.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
