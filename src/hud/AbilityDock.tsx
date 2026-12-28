import { useEffect, useState } from 'react';
import { ABILITIES, ABILITY_BY_ID, MAX_PLAYER_SHIELDS, type AbilityId } from '../game/abilities';
import { economyStore } from '../game/economy';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { IconClose } from './icons';
import { PicBomb, PicFlask, PicLightning, PicShield, PicSpear } from './PictureIcons';

function renderAbilityIcon(id: AbilityId, qty: number) {
  switch (id) {
    case 'bomb': return <PicBomb size={22} />;
    case 'fill': return <PicFlask size={22} />;
    case 'shield': return <PicShield size={22} count={qty > 0 ? Math.min(99, qty) : undefined} />;
    case 'spear': return <PicSpear size={22} />;
    case 'overcharge': return <PicLightning size={22} />;
  }
}

const ARMED_STYLE: Record<AbilityId, string> = {
  bomb: 'border-orange-400/70 bg-orange-500/25',
  fill: 'border-emerald-400/70 bg-emerald-500/25',
  shield: 'border-sky-400/70 bg-sky-500/25',
  spear: 'border-amber-400/70 bg-amber-500/25',
  overcharge: 'border-yellow-400/70 bg-yellow-500/25',
};

export function AbilityDock({ game, compact = false }: { game: GameController; compact?: boolean }) {
  const counts = useStore(economyStore, (s) => s.abilities);
  const armed = useStore(sessionStore, (s) => s.armedAbility);
  const cooldowns = useStore(sessionStore, (s) => s.cooldowns);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="glass pointer-events-auto flex items-center gap-0.5 rounded-2xl p-1 sm:gap-1">
      {ABILITIES.map((a) => {
        const qty = counts[a.id] ?? 0;
        const cdRem = Math.max(0, Math.ceil(((cooldowns[a.id] ?? 0) - now) / 1000));
        const isArmed = armed === a.id;
        const disabled = qty <= 0 || cdRem > 0;
        const stockLabel = a.id === 'shield' ? `${qty}/${MAX_PLAYER_SHIELDS}` : `${qty}`;
        return (
          <button
            key={a.id}
            onClick={() => game.armAbility(a.id)}
            title={`${a.name} (${stockLabel}) — ${a.shortDesc}`}
            className={`group relative flex flex-col items-center justify-center rounded-xl border transition-all duration-150 active:scale-90 ${
              compact ? 'h-[38px] w-[38px]' : 'h-11 w-11'
            } ${
              isArmed
                ? `${ARMED_STYLE[a.id]} scale-105 shadow-lg`
                : disabled
                  ? 'border-transparent bg-white/[0.02] opacity-40 hover:opacity-70'
                  : 'border-transparent bg-white/[0.04] hover:scale-105 hover:border-white/20 hover:bg-white/[0.11]'
            }`}
          >
            {renderAbilityIcon(a.id, qty)}
            {a.id !== 'shield' && (
              <span
                className={`absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[9.5px] font-bold tabular-nums ${
                  qty > 0 ? 'bg-slate-900 text-white ring-1 ring-white/25' : 'bg-slate-900/70 text-white/30'
                }`}
              >
                {qty}
              </span>
            )}
            {cdRem > 0 && (
              <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/75 font-mono text-[10.5px] font-bold text-amber-200 tabular-nums">
                {cdRem}s
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function ArmedAbilityBanner({ game }: { game: GameController }) {
  const armed = useStore(sessionStore, (s) => s.armedAbility);
  if (!armed) return null;
  const def = ABILITY_BY_ID.get(armed);
  if (!def) return null;

  return (
    <div className="glass animate-rise pointer-events-auto flex items-center gap-2.5 rounded-full px-4 py-1.5 text-[12px] text-white">
      {renderAbilityIcon(armed, 0)}
      <span>
        Click land to use <strong>{def.name}</strong> · Esc to cancel
      </span>
      <button
        onClick={() => game.cancelArmedAbility()}
        className="rounded-full p-0.5 text-white/55 hover:bg-white/10 hover:text-white"
        aria-label="Cancel ability"
      >
        <IconClose size={12} />
      </button>
    </div>
  );
}
