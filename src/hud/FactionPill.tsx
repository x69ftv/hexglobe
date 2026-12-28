import { useStore } from '../lib/store';
import { withAlpha } from '../lib/color';
import { economyStore } from '../game/economy';
import { factionById } from '../game/factions';
import { type GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { sound } from '../audio/soundEngine';
import { CountryFlag } from './CountryFlag';
import { IconChevron, IconClicks, IconCoin, IconLocate, IconRegen } from './icons';

export function FactionPill({ game }: { game: GameController }) {
  const factionId = useStore(profileStore, (s) => s.factionId);
  const clicks = useStore(sessionStore, (s) => s.clicks);
  const maxClicks = useStore(sessionStore, (s) => s.maxClicks);
  const regenRate = useStore(sessionStore, (s) => s.regenRate);
  const underdogBoost = useStore(sessionStore, (s) => s.underdogBoost);
  const overchargeUntil = useStore(sessionStore, (s) => s.overchargeUntil);
  const fillFlashSeq = useStore(sessionStore, (s) => s.fillFlashSeq);
  const tokens = useStore(economyStore, (s) => s.tokens);
  const faction = factionById(factionId);
  if (!faction) return null;

  const pct = Math.max(0, Math.min(100, (clicks / Math.max(1, maxClicks)) * 100));
  const overcharged = performance.now() < overchargeUntil;

  return (
    <div className="glass hud-scaled origin-bottom pointer-events-auto flex items-center gap-1.5 rounded-full p-1.5 pr-3">
      <button
        onClick={() => { sound.tick(); sessionStore.set({ pickerOpen: true }); }}
        className="group flex items-center gap-2 rounded-full py-1.5 pr-2.5 pl-2 transition-colors hover:bg-white/[0.07]"
        style={{ boxShadow: `inset 0 0 0 1px ${withAlpha(faction.color, 0.35)}` }}
        title="Switch country"
      >
        <CountryFlag code={faction.code} size="sm" />
        <span className="max-w-[8.5rem] truncate text-[12.5px] font-semibold tracking-tight">{faction.name}</span>
        <IconChevron className="text-white/40 transition-transform group-hover:translate-y-px" />
      </button>

      <button
        onClick={() => { sound.tick(); game.flyToFaction(); }}
        className="flex h-8 w-8 items-center justify-center rounded-full text-white/55 transition-colors hover:bg-white/[0.08] hover:text-white active:scale-90"
        title="Fly to your country"
        aria-label="Fly to your country"
      >
        <IconLocate />
      </button>

      <div className="h-6 w-px bg-white/10" />

      {/* 80-Click Energy Bar + Underdog Regen Indicator */}
      <div className="flex w-[134px] flex-col gap-1 px-1" title="Clicks regenerate steadily. Small nations receive an Underdog boost.">
        <div className="flex items-center justify-between font-mono text-[10.5px] tabular-nums">
          <span key={fillFlashSeq} className={`flex items-center gap-1 font-semibold text-white ${fillFlashSeq > 0 ? 'animate-bump' : ''}`}>
            <IconClicks size={12} className="text-white/55" />
            {Math.floor(clicks)}<span className="text-white/40">/{maxClicks}</span>
          </span>
          <span className={`flex items-center gap-0.5 ${overcharged ? 'text-amber-300' : underdogBoost > 0.05 ? 'text-emerald-300' : 'text-white/45'}`}>
            <IconRegen size={11} />
            {regenRate.toFixed(2)}/s
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full transition-[width] duration-100"
            style={{ width: `${pct}%`, background: overcharged ? '#fbbf24' : clicks < 1 ? '#fb7185' : faction.color }}
          />
        </div>
      </div>

      <div className="h-6 w-px bg-white/10" />

      <div className="flex items-center gap-1 pl-1 font-mono text-[12px] font-semibold text-amber-200 tabular-nums" title="Tokens">
        <IconCoin className="text-amber-300" size={14} />
        <span>{tokens.toLocaleString()}</span>
      </div>
    </div>
  );
}
