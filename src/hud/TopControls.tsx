import { useState, type ReactNode } from 'react';
import { sound } from '../audio/soundEngine';
import { musicStore, warMusic } from '../audio/warMusic';
import { authStore } from '../game/auth';
import { economyStore, getActiveMilestones } from '../game/economy';
import type { GameController } from '../game/GameController';
import { openExclusiveDrawer, profileStore, sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { IconBorders, IconBots, IconMusic, IconMusicOff, IconMute, IconSettings, IconShop, IconSound } from './icons';
import { PicAccount, PicCrown } from './PictureIcons';
import { ShopDrawer } from './ShopDrawer';

export function TopControls({ game }: { game: GameController }) {
  const [musicMenuOpen, setMusicMenuOpen] = useState(false);
  const mode = useStore(sessionStore, (s) => s.mode);
  const shopOpen = useStore(sessionStore, (s) => s.shopOpen);
  const muted = useStore(profileStore, (s) => s.muted);
  const bots = useStore(profileStore, (s) => s.botsEnabled);
  const borders = useStore(profileStore, (s) => s.bordersVisible);
  const profile = useStore(profileStore, (s) => s);
  const tiers = useStore(economyStore, (s) => s.milestoneTiers);
  const auth = useStore(authStore, (s) => s);
  const music = useStore(musicStore, (m) => m);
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
            setMusicMenuOpen(false);
            openExclusiveDrawer('formations');
          }}
        >
          <PicCrown size={19} />
        </RoundButton>
        <RoundButton
          label="Account"
          active={!auth.isGuest}
          onClick={() => {
            sound.tick();
            setMusicMenuOpen(false);
            openExclusiveDrawer('account');
          }}
        >
          <PicAccount size={19} loggedIn={!auth.isGuest} />
        </RoundButton>
        <RoundButton
          label="Shop & Milestones"
          active={shopOpen}
          onClick={() => {
            sound.tick();
            setMusicMenuOpen(false);
            openExclusiveDrawer('shop');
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
        <RoundButton
          label={music.enabled ? 'War music options' : 'Enable war music'}
          active={music.enabled}
          onClick={() => {
            sound.tick();
            setMusicMenuOpen((v) => !v);
          }}
        >
          {music.enabled ? <IconMusic className="text-amber-300" /> : <IconMusicOff className="text-white/40" />}
        </RoundButton>
        <RoundButton label={muted ? 'Unmute SFX' : 'Mute SFX'} active={!muted} onClick={() => game.toggleMute()}>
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
            setMusicMenuOpen(false);
            openExclusiveDrawer('settings');
          }}
        >
          <IconSettings />
        </RoundButton>
      </div>

      {musicMenuOpen && (
        <div className="glass animate-rise pointer-events-auto flex w-[220px] flex-col gap-2.5 rounded-2xl p-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-amber-200 uppercase">War Music</span>
            <button
              onClick={() => { warMusic.toggle(); }}
              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold transition-colors ${
                music.enabled ? 'bg-amber-400/20 text-amber-200' : 'bg-white/10 text-white/50'
              }`}
            >
              {music.enabled ? 'ON' : 'OFF'}
            </button>
          </div>
          <div>
            <div className="mb-1 flex justify-between font-mono text-[10px] text-white/55 tabular-nums">
              <span>Volume</span>
              <span>{Math.round(music.volume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={music.volume}
              onChange={(e) => warMusic.setVolume(parseFloat(e.target.value))}
              className="hex-slider w-full"
            />
          </div>
        </div>
      )}

      {shopOpen && !musicMenuOpen && <ShopDrawer game={game} />}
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
