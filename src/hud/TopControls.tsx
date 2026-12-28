import { useState, type ReactNode } from 'react';
import { sound } from '../audio/soundEngine';
import { economyStore, getActiveMilestones } from '../game/economy';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { IconBorders, IconBots, IconMute, IconSettings, IconShop, IconSound } from './icons';
import { ShopDrawer } from './ShopDrawer';

export function TopControls({ game }: { game: GameController }) {
  const [shopOpen, setShopOpen] = useState(false);
  const mode = useStore(sessionStore, (s) => s.mode);
  const muted = useStore(profileStore, (s) => s.muted);
  const bots = useStore(profileStore, (s) => s.botsEnabled);
  const borders = useStore(profileStore, (s) => s.bordersVisible);
  const profile = useStore(profileStore, (s) => s);
  const tiers = useStore(economyStore, (s) => s.milestoneTiers);
  const unread = getActiveMilestones(profile.totalCaptures, profile.regionsCaptured.length, profile.bestTerritory, tiers).some(
    (m) => m.complete,
  );

  return (
    <div className="hud-scaled origin-top-right flex flex-col items-end gap-2">
      <div className="glass pointer-events-auto flex items-center gap-0.5 rounded-full p-1">
        <RoundButton
          label="Shop & Milestones"
          active={shopOpen}
          onClick={() => {
            sound.tick();
            setShopOpen((v) => !v);
          }}
        >
          <IconShop />
          {unread && (
            <span className="absolute top-1.5 right-1.5 h-2 w-2">
              <span className="animate-ping-dot absolute inset-0 rounded-full bg-amber-300" />
              <span className="absolute inset-0 rounded-full bg-amber-300 ring-2 ring-[#0b1220]" />
            </span>
          )}
        </RoundButton>
        <RoundButton label={borders ? 'Hide country borders' : 'Show country borders'} active={borders} onClick={() => game.toggleBorders()}>
          <IconBorders className={borders ? '' : 'text-white/40'} />
        </RoundButton>
        <div className="mx-0.5 h-5 w-px bg-white/10" />
        <RoundButton label={muted ? 'Unmute' : 'Mute'} active={!muted} onClick={() => game.toggleMute()}>
          {muted ? <IconMute className="text-white/45" /> : <IconSound />}
        </RoundButton>
        {mode === 'singleplayer' && (
          <RoundButton label={bots ? 'Pause AI rivals' : 'Resume AI rivals'} active={bots} onClick={() => game.toggleBots()}>
            <IconBots className={bots ? '' : 'text-white/40'} />
            {bots && <span className="absolute right-2 bottom-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />}
          </RoundButton>
        )}
        <RoundButton
          label="Settings"
          active={false}
          onClick={() => {
            sound.tick();
            sessionStore.set({ settingsOpen: true });
          }}
        >
          <IconSettings />
        </RoundButton>
      </div>

      {shopOpen && <ShopDrawer game={game} />}
    </div>
  );
}

function RoundButton({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-all duration-150 active:scale-90 ${
        active ? 'bg-white/[0.09] text-white' : 'text-white/70 hover:bg-white/[0.06] hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}
