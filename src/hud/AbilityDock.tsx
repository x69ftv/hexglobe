import { useEffect, useState } from 'react';
import { ABILITIES, ABILITY_BY_ID, MAX_PLAYER_SHIELDS, type AbilityId } from '../game/abilities';
import { economyStore } from '../game/economy';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { IconBomb, IconClose, IconFill, IconOvercharge, IconShieldPlus, IconSpear } from './icons';

const ICONS: Record<AbilityId, typeof IconBomb> = {
  bomb: IconBomb,
  fill: IconFill,
  shield: IconShieldPlus,
  spear: IconSpear,
  overcharge: IconOvercharge,
};

const IDLE_COLOR: Record<AbilityId, string> = {
  bomb: 'text-orange-300',
  fill: 'text-emerald-300',
  shield: 'text-sky-300',
  spear: 'text-amber-300',
  overcharge: 'text-yellow-300',
};

const ARMED_STYLE: Record<AbilityId, string> = {
  bomb: 'text-orange-200 border-orange-400/60 bg-orange-500/25',
  fill: 'text-emerald-200 border-emerald-400/60 bg-emerald-500/25',
  shield: 'text-sky-200 border-sky-400/60 bg-sky-500/25',
  spear: 'text-amber-200 border-amber-400/60 bg-amber-500/25',
  overcharge: 'text-yellow-200 border-yellow-400/60 bg-yellow-500/25',
};

export function AbilityDock({ game }: { game: GameController }) {
  const counts = useStore(economyStore, (s) => s.abilities);
  const armed = useStore(sessionStore, (s) => s.armedAbility);
  const cooldowns = useStore(sessionStore, (s) => s.cooldowns);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="glass pointer-events-auto flex items-center gap-1 rounded-2xl p-1">
      {ABILITIES.map((a) => {
        const Icon = ICONS[a.id];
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
            className={`group relative flex h-10 w-10 flex-col items-center justify-center rounded-xl border transition-all duration-150 active:scale-90 ${
              isArmed
                ? `${ARMED_STYLE[a.id]} scale-105 shadow-lg`
                : disabled
                  ? 'border-transparent bg-white/[0.02] text-white/25 hover:bg-white/[0.05]'
                  : `border-transparent bg-white/[0.04] ${IDLE_COLOR[a.id]} hover:border-white/15 hover:bg-white/[0.1] hover:scale-105`
            }`}
          >
            <Icon />
            <span
              className={`absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[9.5px] font-bold tabular-nums ${
                qty > 0 ? 'bg-slate-900 text-white ring-1 ring-white/25' : 'bg-slate-900/70 text-white/30'
              }`}
            >
              {qty}
            </span>
            {cdRem > 0 && (
              <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/70 font-mono text-[10.5px] font-bold text-amber-200 tabular-nums">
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
      <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" />
      <span>
        Click land to use <strong>{def.name}</strong> · Right-click or Esc to cancel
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
