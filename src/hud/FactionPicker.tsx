import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { withAlpha } from '../lib/color';
import { FACTIONS } from '../game/factions';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { Hex, IconClose } from './icons';

export function FactionPicker({ game }: { game: GameController }) {
  const current = useStore(profileStore, (s) => s.factionId);
  const [counts, setCounts] = useState(() => game.adapter.counts());
  useEffect(() => {
    const id = setInterval(() => setCounts(game.adapter.counts()), 600);
    return () => clearInterval(id);
  }, [game]);

  const close = () => current && sessionStore.set({ pickerOpen: false });

  return (
    <div className="animate-fade pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]" onClick={close}>
      <div className="glass animate-rise relative w-full max-w-[560px] rounded-3xl p-5 sm:p-6" onClick={(e) => e.stopPropagation()}>
        {current && (
          <button onClick={close} className="absolute top-4 right-4 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white" aria-label="Close">
            <IconClose />
          </button>
        )}
        <div className="text-[10px] font-semibold tracking-[0.2em] text-white/40 uppercase">{current ? 'Switch faction' : 'Welcome, commander'}</div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">Choose your faction</h1>
        <p className="mt-1 text-[13px] text-white/50">Tap land to claim it in your colour. You can switch at any time — your captured tiles stay with the faction that took them.</p>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FACTIONS.map((f) => {
            const active = f.id === current;
            return (
              <button
                key={f.id}
                onClick={() => game.setFaction(f.id)}
                className="group relative flex flex-col items-start gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:bg-white/[0.07] active:scale-[0.98]"
                style={{
                  boxShadow: active ? `0 0 0 1.5px ${f.color}, 0 10px 30px -12px ${withAlpha(f.color, 0.6)}` : undefined,
                }}
              >
                <div className="flex w-full items-center justify-between">
                  <Hex color={f.color} size={22} className="transition-transform duration-200 group-hover:scale-110" />
                  <span className="font-mono text-[10px] text-white/35 tabular-nums">{(counts.get(f.id) ?? 0).toLocaleString()}</span>
                </div>
                <div>
                  <div className="text-[13px] leading-tight font-semibold">{f.name}</div>
                  <div className="mt-0.5 text-[11px] text-white/45">{f.motto}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
