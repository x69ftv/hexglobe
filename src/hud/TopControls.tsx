import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { sound } from '../audio/soundEngine';
import { MUSIC_TRACKS, musicStore, warMusic } from '../audio/warMusic';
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
  const track = MUSIC_TRACKS[((music.trackIndex % MUSIC_TRACKS.length) + MUSIC_TRACKS.length) % MUSIC_TRACKS.length];
  const unread = getActiveMilestones(profile.totalCaptures, profile.regionsCaptured.length, profile.bestTerritory, tiers).some(
    (m) => m.complete,
  );

  return (
    <div className="hud-scaled origin-top-right flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        {/* Compact Multi-Track War Music Player Pill */}
        <div
          className="glass pointer-events-auto flex h-11 items-center gap-1 rounded-full px-1.5"
          style={{ borderColor: 'var(--hud-border)' }}
        >
          <button
            onClick={() => { sound.tick(); warMusic.prevTrack(); }}
            className="flex h-7 w-7 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/10 hover:text-white active:scale-90"
            title="Previous track"
            aria-label="Previous track"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            onClick={() => { sound.tick(); setMusicMenuOpen((v) => !v); }}
            className="flex max-w-[126px] items-center gap-1.5 rounded-full px-1.5 py-1 text-left transition-colors hover:bg-white/[0.06]"
            title="Open soundtrack selector"
            aria-label="Open soundtrack selector"
          >
            {music.enabled ? <IconMusic size={14} className="text-amber-300" /> : <IconMusicOff size={14} className="text-white/40" />}
            <span className="truncate text-[10.5px] font-semibold text-white/90">{track.title}</span>
          </button>
          <button
            onClick={() => { sound.tick(); warMusic.nextTrack(); }}
            className="flex h-7 w-7 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/10 hover:text-white active:scale-90"
            title="Next track"
            aria-label="Next track"
          >
            <ChevronRight size={14} />
          </button>
          <button
            onClick={() => { sound.tick(); warMusic.toggle(); }}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors active:scale-90 ${
              music.enabled ? 'bg-amber-400/20 text-amber-200' : 'text-white/40 hover:bg-white/10 hover:text-white'
            }`}
            title={music.enabled ? 'Mute music' : 'Play music'}
            aria-label={music.enabled ? 'Mute music' : 'Play music'}
          >
            {music.enabled ? <IconSound size={13} /> : <IconMute size={13} />}
          </button>
        </div>

        {/* Main Action Pill */}
        <div
          className="glass pointer-events-auto flex items-center gap-0.5 rounded-full p-1"
          style={{ borderColor: 'var(--hud-border)' }}
        >
          <RoundButton
            label="Formations & Unions"
            active={false}
            onClick={() => { sound.tick(); setMusicMenuOpen(false); openExclusiveDrawer('formations'); }}
          >
            <PicCrown size={19} />
          </RoundButton>
          <RoundButton
            label="Account"
            active={!auth.isGuest}
            onClick={() => { sound.tick(); setMusicMenuOpen(false); openExclusiveDrawer('account'); }}
          >
            <PicAccount size={19} loggedIn={!auth.isGuest} />
          </RoundButton>
          <RoundButton
            label="Shop & Milestones"
            active={shopOpen}
            onClick={() => { sound.tick(); setMusicMenuOpen(false); openExclusiveDrawer('shop'); }}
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
            onClick={() => { sound.tick(); setMusicMenuOpen(false); openExclusiveDrawer('settings'); }}
          >
            <IconSettings />
          </RoundButton>
        </div>
      </div>

      {musicMenuOpen && (
        <div
          className="glass animate-rise pointer-events-auto flex w-[256px] flex-col gap-2.5 rounded-2xl p-3"
          style={{ borderColor: 'var(--hud-border)' }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-amber-200 uppercase">War Soundtrack</span>
            <button
              onClick={() => warMusic.toggleAutoPlaylist()}
              className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold transition-colors ${
                music.autoPlaylist ? 'bg-sky-400/20 text-sky-200' : 'bg-white/10 text-white/50'
              }`}
            >
              {music.autoPlaylist ? 'AUTO' : 'LOOP'}
            </button>
          </div>
          <div className="space-y-1">
            {MUSIC_TRACKS.map((tr, i) => {
              const active = i === music.trackIndex % MUSIC_TRACKS.length;
              return (
                <button
                  key={tr.id}
                  onClick={() => { sound.tick(); warMusic.selectTrack(i); }}
                  className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors ${
                    active ? 'bg-amber-400/20 text-amber-100' : 'bg-white/[0.03] text-white/70 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold">{i + 1}. {tr.title}</div>
                    <div className="truncate text-[9.5px] text-white/45">{tr.mood}</div>
                  </div>
                  {active && music.enabled && <span className="ml-2 h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-amber-300" />}
                </button>
              );
            })}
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
