import { useStore } from '../lib/store';
import { withAlpha } from '../lib/color';
import { badgeById } from '../game/cosmetics';
import { factionById } from '../game/factions';
import { STREAK_WINDOW_MS } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { sound } from '../audio/soundEngine';
import { Hex, IconChevron } from './icons';

export function FactionPill() {
  const factionId = useStore(profileStore, (s) => s.factionId);
  const captures = useStore(profileStore, (s) => s.totalCaptures);
  const badges = useStore(profileStore, (s) => s.badges);
  const streak = useStore(sessionStore, (s) => s.streak);
  const lastTapAt = useStore(sessionStore, (s) => s.lastTapAt);
  const faction = factionById(factionId);
  if (!faction) return null;
  const hot = streak >= 5;

  return (
    <div className="glass pointer-events-auto flex items-center gap-1 rounded-full p-1.5 pr-2">
      <button
        onClick={() => {
          sound.tick();
          sessionStore.set({ pickerOpen: true });
        }}
        className="group flex items-center gap-2 rounded-full py-1.5 pr-2.5 pl-2 transition-colors hover:bg-white/[0.07]"
        style={{ boxShadow: `inset 0 0 0 1px ${withAlpha(faction.color, 0.35)}` }}
        title="Switch faction"
      >
        <Hex color={faction.color} size={14} className="drop-shadow-[0_0_6px_rgba(255,255,255,0.15)]" />
        <span className="max-w-[9.5rem] truncate text-[13px] font-semibold tracking-tight">{faction.name}</span>
        <IconChevron className="text-white/40 transition-transform group-hover:translate-y-px" />
      </button>

      <div className="mx-1 h-6 w-px bg-white/10" />

      <div className="flex min-w-[64px] flex-col items-center px-1.5" title="Tiles you've captured">
        <span className="text-[13px] font-semibold tabular-nums">{captures.toLocaleString()}</span>
        <span className="text-[9px] tracking-[0.14em] text-white/40 uppercase">Captured</span>
      </div>

      <div className="mx-1 h-6 w-px bg-white/10" />

      <div className="relative flex min-w-[64px] flex-col items-center px-1.5" title="Tap quickly to build a streak">
        <span
          key={streak}
          className={`text-[13px] font-semibold tabular-nums ${streak > 1 ? 'animate-bump' : ''}`}
          style={{ color: hot ? faction.color : undefined, textShadow: hot ? `0 0 12px ${withAlpha(faction.color, 0.6)}` : undefined }}
        >
          ×{streak}
        </span>
        <span className="text-[9px] tracking-[0.14em] text-white/40 uppercase">Streak</span>
        {streak > 0 && (
          <span className="absolute right-2 -bottom-1 left-2 h-[2px] overflow-hidden rounded-full bg-white/10">
            <span
              key={lastTapAt}
              className="block h-full origin-left"
              style={{ background: faction.color, animation: `drain ${STREAK_WINDOW_MS}ms linear forwards` }}
            />
          </span>
        )}
      </div>

      {badges.length > 0 && (
        <>
          <div className="mx-1 h-6 w-px bg-white/10" />
          <div className="flex items-center gap-0.5 px-1">
            {badges.map((id) => {
              const b = badgeById(id);
              return b ? (
                <span key={id} title={`${b.name} — ${b.description}`} className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.06] text-[12px] text-white/80">
                  {b.glyph}
                </span>
              ) : null;
            })}
          </div>
        </>
      )}
    </div>
  );
}
