import { useState, type ReactNode } from 'react';
import { sound } from '../audio/soundEngine';
import { authStore } from '../game/auth';
import { economyStore, getActiveMilestones } from '../game/economy';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { IconBorders, IconBots, IconMute, IconSettings, IconShop, IconSound } from './icons';
import { PicAccount, PicCrown } from './PictureIcons';
import { ShopDrawer } from './ShopDrawer';

export function TopControls({ game }: { game: GameController }) {
  const [shopOpen, setShopOpen] = useState(false);
  const mode = useStore(sessionStore, (s) => s.mode);
  const muted = useStore(profileStore, (s) => s.muted);
  const bots = useStore(profileStore, (s) => s.botsEnabled);
  const borders = useStore(profileStore, (s) => s.bordersVisible);
  const profile = useStore(profileStore, (s) => s);
  const tiers = useStore(economyStore, (s) => s.milestoneTiers);
  const auth = useStore(authStore, (s) => s);
  const unread = getActiveMilestones(profile.totalCaptures, profile.regionsCaptured.length, profile.bestTerritory, tiers).some(
    (m) => m.complete,
  );

  return (
    <div className="hud-scaled origin-top-right flex flex-col items-end gap-2">
      <div className="glass pointer-events-auto flex items-center gap-0.5 rounded-full p-1">
        <RoundButton
          label="Formations & Unions"
          active={false}
          onClick={() => {
            sound.tick();
            sessionStore.set({ formationsOpen: true });
          }}
        >
          <PicCrown size={19} />
        </RoundButton>
        <RoundButton
          label="Account"
          active={!auth.isGuest}
          onClick={() => {
            sound.tick();
            sessionStore.set({ accountOpen: true });
          }}
        >
          <PicAccount size={19} loggedIn={!auth.isGuest} />
        </RoundButton>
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
            <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-300 ring-2 ring-[#0b1220]" />
          )}
        </RoundButton>
        <RoundButton label={borders ? 'Hide borders' : 'Show borders'} active={borders} onClick={() => game.toggleBorders()}>
          <IconBorders className={borders ? '' : 'text-white/40'} />
        </RoundButton>
        <div className="mx-0.5 h-5 w-px bg-white/10" />
        <RoundButton label={muted ? 'Unmute' : 'Mute'} active={!muted} onClick={() => game.toggleMute()}>
          {muted ? <IconMute className="text-white/45" /> : <IconSound />}
        </RoundButton>
        {mode === 'singleplayer' && (
          <RoundButton label={bots ? 'Pause AI' : 'Resume AI'} active={bots} onClick={() => game.toggleBots()}>
            <IconBots className={bots ? '' : 'text-white/40'} />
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
