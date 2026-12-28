import { ChevronDown, ChevronUp, Radio, Shield, Sparkles, Swords, AlertTriangle } from 'lucide-react';
import { sound } from '../audio/soundEngine';
import { getDisplayCountry } from '../game/factions';
import { sessionStore, type WarFeedEntry } from '../game/profile';
import { useStore } from '../lib/store';
import { CountryFlag } from './CountryFlag';

function entryIcon(kind: WarFeedEntry['kind']) {
  switch (kind) {
    case 'formation': return <Sparkles size={12} className="shrink-0 text-amber-300" />;
    case 'collapse': return <AlertTriangle size={12} className="shrink-0 text-rose-400" />;
    case 'shield': return <Shield size={12} className="shrink-0 text-sky-300" />;
    case 'quiz': return <Radio size={12} className="shrink-0 text-amber-200" />;
    default: return <Swords size={12} className="shrink-0 text-emerald-300" />;
  }
}

function relativeTime(ts: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h`;
}

/** Sleek collapsible live War Feed ticker showing captures, shields, formations & collapses. */
export function WarTicker() {
  const entries = useStore(sessionStore, (s) => s.warFeed);
  const open = useStore(sessionStore, (s) => s.warTickerOpen);
  const activeFormations = useStore(sessionStore, (s) => s.activeFormations);
  const latest = entries[0];

  const toggle = () => {
    sound.tick();
    sessionStore.set({ warTickerOpen: !open });
  };

  return (
    <div className="pointer-events-auto flex flex-col items-end gap-1.5">
      <button
        onClick={toggle}
        className="glass flex h-8 max-w-[260px] items-center gap-1.5 rounded-full px-3 text-[11px] text-white/80 transition-colors hover:text-white active:scale-95"
        style={{ borderColor: 'var(--hud-border)' }}
        aria-label="Toggle War Feed"
      >
        <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-amber-400" />
        <span className="truncate font-medium">
          {latest ? latest.text : 'War Feed · Live'}
        </span>
        {open ? <ChevronDown size={13} className="shrink-0 opacity-60" /> : <ChevronUp size={13} className="shrink-0 opacity-60" />}
      </button>

      {open && (
        <div
          className="glass animate-rise scroll-thin max-h-[210px] w-[268px] overflow-y-auto rounded-2xl p-2.5"
          style={{ borderColor: 'var(--hud-border)' }}
        >
          <div className="mb-1.5 flex items-center justify-between px-1">
            <span className="text-[9.5px] font-bold tracking-[0.14em] text-white/50 uppercase">War Feed</span>
            <span className="font-mono text-[9.5px] text-white/40">{entries.length}</span>
          </div>
          {entries.length === 0 ? (
            <div className="px-1 py-3 text-center text-[11px] text-white/40">
              No events yet — conquer a province or form an empire!
            </div>
          ) : (
            <ul className="space-y-1">
              {entries.slice(0, 18).map((e) => {
                const disp = e.countryId ? getDisplayCountry(e.countryId, activeFormations) : null;
                return (
                  <li key={e.id} className="flex items-start gap-1.5 rounded-lg bg-white/[0.03] px-2 py-1.5 text-[11px] leading-tight">
                    <span className="mt-0.5">{entryIcon(e.kind)}</span>
                    {disp && (
                      <span className="mt-0.5 shrink-0">
                        <CountryFlag code={disp.code} formableId={e.formableId ?? disp.formableId} size="xs" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1 text-white/85">{e.text}</span>
                    <span className="shrink-0 font-mono text-[9.5px] text-white/35">{relativeTime(e.at)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
