import { authStore } from '../game/auth';
import { economyStore } from '../game/economy';
import { factionById, getDisplayCountry } from '../game/factions';
import { type GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { sound } from '../audio/soundEngine';
import { withAlpha } from '../lib/color';
import { useStore } from '../lib/store';
import { CountryFlag } from './CountryFlag';
import { IconChevron, IconClicks, IconLocate, IconRegen } from './icons';
import { PicCoin } from './PictureIcons';

export function FactionPill({ game }: { game: GameController }) {
  const factionId = useStore(profileStore, (s) => s.factionId);
  const clicks = useStore(sessionStore, (s) => s.clicks);
  const maxClicks = useStore(sessionStore, (s) => s.maxClicks);
  const regenRate = useStore(sessionStore, (s) => s.regenRate);
  const underdogBoost = useStore(sessionStore, (s) => s.underdogBoost);
  const overchargeUntil = useStore(sessionStore, (s) => s.overchargeUntil);
  const fillFlashSeq = useStore(sessionStore, (s) => s.fillFlashSeq);
  const activeFormations = useStore(sessionStore, (s) => s.activeFormations);
  const tokens = useStore(economyStore, (s) => s.tokens);
  const auth = useStore(authStore, (s) => s);

  const faction = factionById(factionId);
  if (!faction) return null;

  const disp = getDisplayCountry(faction.countryId, activeFormations);
  const pct = Math.max(0, Math.min(100, (clicks / Math.max(1, maxClicks)) * 100));
  const overcharged = performance.now() < overchargeUntil;

  return (
    <div className="glass hud-scaled origin-bottom pointer-events-auto flex max-w-[96vw] items-center gap-1 rounded-full p-1.5 pr-2.5 sm:gap-1.5 sm:pr-3">
      <button
        onClick={() => { sound.tick(); sessionStore.set({ pickerOpen: true }); }}
        className="group flex items-center gap-1.5 rounded-full py-1.5 pr-2 pl-2 transition-colors hover:bg-white/[0.07] sm:gap-2 sm:pr-2.5"
        style={{ boxShadow: `inset 0 0 0 1px ${withAlpha(disp.color, 0.45)}` }}
        title="Switch country"
      >
        <CountryFlag code={disp.code} formableId={disp.formableId} size="sm" />
        <span className="max-w-[5.5rem] truncate text-[12px] font-semibold tracking-tight sm:max-w-[9rem] sm:text-[12.5px]">
          {disp.name}
        </span>
        <IconChevron className="text-white/40 transition-transform group-hover:translate-y-px" />
      </button>

      <button
        onClick={() => { sound.tick(); game.flyToFaction(); }}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/55 transition-colors hover:bg-white/[0.08] hover:text-white active:scale-90"
        title="Fly to your country"
        aria-label="Fly to your country"
      >
        <IconLocate />
      </button>

      <div className="h-6 w-px bg-white/10" />

      <div
        className="flex w-[108px] flex-col gap-1 px-1 sm:w-[134px]"
        title={auth.isGuest ? 'Guest accounts are capped at 40 troops. Create a free account to remove the cap!' : 'Troops regenerate steadily.'}
      >
        <div className="flex items-center justify-between font-mono text-[10px] tabular-nums sm:text-[10.5px]">
          <span key={fillFlashSeq} className={`flex items-center gap-0.5 font-semibold text-white ${fillFlashSeq > 0 ? 'animate-bump' : ''}`}>
            <IconClicks size={11} className="text-white/55" />
            {Math.floor(clicks)}<span className="text-white/40">/{maxClicks}</span>
          </span>
          <span className={`flex items-center gap-0.5 ${overcharged ? 'text-amber-300' : underdogBoost > 0.05 ? 'text-emerald-300' : 'text-white/45'}`}>
            <IconRegen size={10} />
            {regenRate.toFixed(1)}/s
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full transition-[width] duration-100"
            style={{ width: `${pct}%`, background: overcharged ? '#fbbf24' : clicks < 1 ? '#fb7185' : disp.color }}
          />
        </div>
      </div>

      {auth.isGuest && (
        <button
          onClick={() => { sound.tick(); sessionStore.set({ accountOpen: true }); }}
          className="hidden rounded-full bg-amber-400/20 px-2 py-0.5 font-mono text-[9.5px] font-bold text-amber-200 ring-1 ring-amber-300/35 hover:bg-amber-400/30 sm:inline-block"
          title="Guest cap: 40 troops. Click to sign up!"
        >
          40 MAX
        </button>
      )}

      <div className="h-6 w-px bg-white/10" />

      <div className="flex items-center gap-1 pl-0.5 font-mono text-[11.5px] font-semibold text-amber-200 tabular-nums sm:pl-1 sm:text-[12px]" title="Tokens">
        <PicCoin size={15} />
        <span>{tokens.toLocaleString()}</span>
      </div>
    </div>
  );
}
