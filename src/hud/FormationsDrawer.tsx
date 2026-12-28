import { useMemo, useState } from 'react';
import { FORMABLE_CATEGORIES } from '../../shared/formables.js';
import { sound } from '../audio/soundEngine';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { CountryFlag } from './CountryFlag';
import { IconClose, IconSearch } from './icons';
import { PicCrown } from './PictureIcons';

export function FormationsDrawer({ game }: { game: GameController }) {
  const open = useStore(sessionStore, (s) => s.formationsOpen);
  const myFactionId = useStore(profileStore, (s) => s.factionId);
  const activeFormations = useStore(sessionStore, (s) => s.activeFormations);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');

  const evaluated = useMemo(() => {
    if (!open) return [];
    return game.evaluateMyFormables();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, myFactionId, activeFormations, game]);

  if (!open) return null;

  const filtered = evaluated.filter((item) => {
    if (category !== 'All' && item.def.category !== category) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return item.def.name.toLowerCase().includes(q) || item.def.category.toLowerCase().includes(q);
  });

  // Sort: eligible first, formed second, allowed third, rest after
  filtered.sort((a, b) => {
    const score = (x: typeof a) =>
      x.isFormed ? 4 : x.allowed && x.eval.eligible ? 3 : x.allowed ? 2 : 0;
    const ds = score(b) - score(a);
    if (ds !== 0) return ds;
    return b.eval.progressRatio - a.eval.progressRatio;
  });

  const close = () => {
    sound.tick();
    sessionStore.set({ formationsOpen: false });
  };

  return (
    <div
      className="animate-fade pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[3px] sm:p-4"
      onClick={close}
    >
      <div
        className="glass animate-rise relative flex max-h-[88vh] w-full max-w-[780px] flex-col rounded-3xl p-4 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={close}
          className="absolute top-4 right-4 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
          aria-label="Close formations"
        >
          <IconClose />
        </button>

        <div className="flex items-center gap-2.5 pr-8">
          <PicCrown size={24} />
          <div>
            <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">Formations & Unions</h2>
            <p className="text-[11.5px] text-white/50">
              {evaluated.length} historical empires · Control ≥80% of each core to form (50% loss buffer)
            </p>
          </div>
        </div>

        <div className="mt-3.5 flex flex-col gap-2">
          <div className="relative">
            <IconSearch className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-white/35" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search empires & unions (e.g. Median, Roman, Ottoman, Mongol)..."
              className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2 pr-8 pl-9 text-[12.5px] text-white placeholder-white/30 outline-none focus:border-amber-300/40"
            />
          </div>

          <div className="scroll-thin flex gap-1 overflow-x-auto pb-0.5">
            {FORMABLE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => { sound.tick(); setCategory(cat); }}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  category === cat ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/40' : 'bg-white/[0.04] text-white/55 hover:bg-white/[0.08]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="scroll-thin mt-3 grid flex-1 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
          {filtered.map(({ def, eval: ev, allowed, isFormed, cooldownSec }) => {
            const pct = Math.round(ev.progressRatio * 100);
            const collapseDesc =
              def.collapse.type === 'countries'
                ? `Collapse: lose ${def.collapse.count} core regions`
                : `Collapse: lose ≥${Math.round(def.collapse.ratio * 100)}% core provinces`;
            return (
              <div
                key={def.id}
                className={`flex flex-col gap-2 rounded-2xl border p-3 transition-colors ${
                  isFormed
                    ? 'border-amber-300/60 bg-amber-400/10'
                    : allowed && ev.eligible
                      ? 'border-emerald-400/60 bg-emerald-500/10'
                      : allowed
                        ? 'border-white/12 bg-white/[0.04]'
                        : 'border-white/[0.05] bg-white/[0.02] opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CountryFlag formableId={def.id} size="md" />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold text-white">{def.name}</div>
                      <div className="text-[10px] text-white/45">{def.category}</div>
                    </div>
                  </div>
                  {isFormed ? (
                    <span className="shrink-0 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                      ACTIVE
                    </span>
                  ) : !allowed ? (
                    <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-medium text-white/50">
                      Locked
                    </span>
                  ) : null}
                </div>

                {/* Live progress bar */}
                <div>
                  <div className="mb-1 flex items-center justify-between font-mono text-[10px] tabular-nums">
                    <span className="text-white/75">{ev.progressLabel}</span>
                    <span className="text-white/50">{Math.round(ev.coreProvincePct * 100)}% Core Land</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${Math.min(100, pct)}%`, background: allowed ? def.color : '#64748b' }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px] text-white/40">
                  <span>{collapseDesc}</span>
                  {allowed && !isFormed && cooldownSec > 0 && (
                    <span className="font-mono text-rose-300">CD {cooldownSec}s</span>
                  )}
                </div>

                {allowed && !isFormed && (
                  <button
                    disabled={!ev.eligible || cooldownSec > 0}
                    onClick={() => {
                      game.formEmpire(def.id);
                      if (ev.eligible) close();
                    }}
                    className={`mt-0.5 w-full rounded-xl py-2 text-[12px] font-bold transition-all ${
                      ev.eligible && cooldownSec <= 0
                        ? 'animate-pulse bg-gradient-to-r from-amber-500 to-emerald-500 text-slate-950 shadow-lg hover:brightness-110'
                        : 'bg-white/[0.06] text-white/35'
                    }`}
                  >
                    {cooldownSec > 0
                      ? `Re-form in ${cooldownSec}s`
                      : ev.eligible
                        ? `Form ${def.name}`
                        : `Need ${ev.totalRequirements - ev.controlledCount} more core(s)`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
