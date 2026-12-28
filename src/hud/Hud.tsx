import { SkipBack, SkipForward } from 'lucide-react';
import { sound } from '../audio/soundEngine';
import { MUSIC_TRACKS, musicStore, warMusic } from '../audio/warMusic';
import { authStore } from '../game/auth';
import { factionById, getDisplayCountry } from '../game/factions';
import type { GameController } from '../game/GameController';
import { openExclusiveDrawer, profileStore, sessionStore } from '../game/profile';
import { settingsStore } from '../game/settings';
import { useStore } from '../lib/store';
import { AbilityDock, ArmedAbilityBanner } from './AbilityDock';
import { AccountModal } from './AccountModal';
import { ChatPanel } from './ChatPanel';
import { CountryFlag } from './CountryFlag';
import { FactionPicker } from './FactionPicker';
import { FactionPill } from './FactionPill';
import { FormationsDrawer } from './FormationsDrawer';
import { HoverReadout } from './HoverReadout';
import { IconClicks, IconMenu, IconMute, IconSettings, IconShop, IconSound } from './icons';
import { Leaderboard, LeaderboardModal } from './Leaderboard';
import { MainMenu } from './MainMenu';
import { PauseMenu } from './PauseMenu';
import { PicAccount, PicChat, PicCrown, PicQuizBeacon, PicShatteredCrown, PicShield, PicTrophy } from './PictureIcons';
import { QuizOverlay } from './QuizOverlay';
import { SettingsModal } from './SettingsModal';
import { ShopDrawer } from './ShopDrawer';
import { Toasts } from './Toasts';
import { TopControls } from './TopControls';
import { WarTicker } from './WarTicker';

/** Floating HUD layer: clean safe-area desktop & uncrowded mobile layout with top Shop + music skip + 6-icon bottom dock. */
export function Hud({ game }: { game: GameController }) {
  const mode = useStore(sessionStore, (s) => s.mode);
  const pickerOpen = useStore(sessionStore, (s) => s.pickerOpen);
  const pauseOpen = useStore(sessionStore, (s) => s.pauseOpen);
  const settingsOpen = useStore(sessionStore, (s) => s.settingsOpen);
  const shopOpen = useStore(sessionStore, (s) => s.shopOpen);
  const lbExpanded = useStore(sessionStore, (s) => s.leaderboardExpanded);
  const globalAlert = useStore(sessionStore, (s) => s.globalAlert);
  const blockedReason = useStore(sessionStore, (s) => s.blockedReason);
  const showFps = useStore(settingsStore, (s) => s.showFps);

  return (
    <div className="pointer-events-none absolute inset-0 select-none font-sans">
      {mode === 'menu' ? (
        <MainMenu game={game} />
      ) : (
        <>
          {/* ---------- DESKTOP HUD (wide & tall viewports) ---------- */}
          <div className="safe-top safe-left hud-desktop absolute">
            <Leaderboard game={game} />
          </div>
          <div className="safe-top safe-right hud-desktop absolute">
            <TopControls game={game} />
          </div>
          <div className="safe-bottom safe-left hud-desktop absolute">
            <ChatPanel game={game} />
          </div>
          <div className="safe-bottom hud-desktop-flex absolute left-1/2 -translate-x-1/2 flex-col items-center gap-2">
            <AbilityDock game={game} />
            <FactionPill game={game} />
          </div>
          <div className="safe-bottom safe-right hud-desktop-flex absolute flex-col items-end gap-2">
            <WarTicker />
            <HoverReadout game={game} />
          </div>

          {/* ---------- MOBILE HUD (portrait <=768px & landscape short screens) ---------- */}
          <MobileTopBar />
          <MobileBottomBar game={game} />
          <div
            className="safe-bottom safe-left hud-mobile-block absolute z-20"
            style={{ bottom: 'max(72px, calc(env(safe-area-inset-bottom) + 64px))' }}
          >
            <ChatPanel game={game} mobileHideTrigger />
          </div>
          {shopOpen && (
            <div className="hud-mobile-block">
              <ShopDrawer game={game} asModal />
            </div>
          )}

          {/* ---------- SHARED OVERLAYS ---------- */}
          <div className="safe-top absolute left-1/2 -translate-x-1/2">
            <ArmedAbilityBanner game={game} />
          </div>
          <Toasts />
          <QuizOverlay game={game} />
        </>
      )}

      {/* Dramatic Global Formation / Collapse Banner */}
      {globalAlert && (
        <div className="pointer-events-none absolute top-20 left-1/2 z-30 -translate-x-1/2 px-4 sm:top-24">
          <div
            className={`glass animate-rise flex items-center gap-3 rounded-2xl border-2 px-4 py-2.5 shadow-2xl sm:px-5 sm:py-3 ${
              globalAlert.kind === 'collapse' ? 'border-rose-400/70 bg-rose-950/75' : 'border-amber-300/75 bg-slate-950/80'
            }`}
          >
            {globalAlert.kind === 'collapse' ? <PicShatteredCrown size={28} /> : <PicCrown size={28} />}
            {globalAlert.formableId && <CountryFlag formableId={globalAlert.formableId} size="md" />}
            <div>
              <div className={`text-[13.5px] font-black tracking-tight sm:text-[15px] ${globalAlert.kind === 'collapse' ? 'text-rose-200' : 'text-amber-200'}`}>
                {globalAlert.title}
              </div>
              <div className="text-[11px] text-white/75">{globalAlert.subtitle}</div>
            </div>
          </div>
        </div>
      )}

      {/* IP Anti-Cheat / VPN Blocker Overlay */}
      {blockedReason && (
        <div className="animate-fade pointer-events-auto absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="glass animate-rise w-full max-w-[380px] rounded-3xl border border-rose-400/40 p-6 text-center">
            <div className="mx-auto mb-3 flex w-fit justify-center">
              <PicShield size={46} />
            </div>
            <h2 className="text-lg font-bold text-rose-200">Connection Blocked</h2>
            <p className="mt-2 text-[13px] text-white/80">{blockedReason}</p>
            <button
              onClick={() => game.returnToMainMenu()}
              className="mt-5 min-h-[44px] w-full rounded-xl bg-white/15 py-2.5 text-[13px] font-semibold text-white hover:bg-white/25"
            >
              Return to Main Menu
            </button>
          </div>
        </div>
      )}

      {showFps && <FpsBadge />}
      {lbExpanded && <LeaderboardModal game={game} />}
      <FormationsDrawer game={game} />
      <AccountModal game={game} />
      {pauseOpen && <PauseMenu game={game} />}
      {settingsOpen && <SettingsModal game={game} />}
      {pickerOpen && <FactionPicker game={game} />}
    </div>
  );
}

/** Mobile top bar: Menu, Country/Empire + Troops, unmistakable Shop button, and Prev/Next/Mute music skip controls. */
function MobileTopBar() {
  const factionId = useStore(profileStore, (s) => s.factionId);
  const activeFormations = useStore(sessionStore, (s) => s.activeFormations);
  const clicks = useStore(sessionStore, (s) => s.clicks);
  const maxClicks = useStore(sessionStore, (s) => s.maxClicks);
  const shopOpen = useStore(sessionStore, (s) => s.shopOpen);
  const music = useStore(musicStore, (m) => m);
  const track = MUSIC_TRACKS[((music.trackIndex % MUSIC_TRACKS.length) + MUSIC_TRACKS.length) % MUSIC_TRACKS.length];

  const faction = factionById(factionId);
  const disp = faction ? getDisplayCountry(faction.countryId, activeFormations) : null;

  return (
    <div className="safe-top safe-inset-x hud-mobile absolute items-center justify-between gap-1.5">
      {/* Left: Menu + Country Badge + Unmistakable Shop Button */}
      <div className="pointer-events-auto flex min-w-0 items-center gap-1.5">
        <button
          onClick={() => { sound.tick(); openExclusiveDrawer(null); sessionStore.set({ pauseOpen: true }); }}
          className="glass flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full text-white/85 active:scale-90"
          aria-label="Open menu"
        >
          <IconMenu size={17} />
        </button>

        {disp && (
          <button
            onClick={() => { sound.tick(); sessionStore.set({ pickerOpen: true }); }}
            className="glass flex h-[38px] min-w-0 items-center gap-1.5 rounded-full px-2 text-left active:scale-95"
            aria-label="Switch nation"
          >
            <CountryFlag code={disp.code} formableId={disp.formableId} size="xs" />
            <span className="hidden truncate font-semibold text-white min-[460px]:inline" style={{ fontSize: 'clamp(11px, 2.8vw, 12px)', maxWidth: '18vw' }}>
              {disp.name}
            </span>
            <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
              <IconClicks size={10} className="text-sky-300" />
              {Math.floor(clicks)}/{maxClicks}
            </span>
          </button>
        )}

        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('shop'); }}
          className={`flex h-[38px] shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold shadow-lg transition-all active:scale-90 ${
            shopOpen
              ? 'border-amber-200 bg-amber-300 text-slate-950'
              : 'border-amber-300/60 bg-amber-400/20 text-amber-100 hover:bg-amber-400/30'
          }`}
          aria-label="Shop"
        >
          <IconShop size={15} />
          <span>Shop</span>
        </button>
      </div>

      {/* Right: Direct Music Skip Controls (Prev / Next / Mute) */}
      <div
        className="glass pointer-events-auto flex h-[38px] shrink-0 items-center gap-0.5 rounded-full px-1"
        title={track.title}
      >
        <button
          onClick={() => { sound.tick(); warMusic.prevTrack(); }}
          className="flex h-8 w-8 items-center justify-center rounded-full text-white/75 active:scale-90"
          aria-label="Previous track"
        >
          <SkipBack size={13} />
        </button>
        <button
          onClick={() => { sound.tick(); warMusic.nextTrack(); }}
          className="flex h-8 w-8 items-center justify-center rounded-full text-white/75 active:scale-90"
          aria-label="Next track"
        >
          <SkipForward size={13} />
        </button>
        <button
          onClick={() => { sound.tick(); warMusic.toggle(); }}
          className={`flex h-8 w-8 items-center justify-center rounded-full active:scale-90 ${
            music.enabled ? 'bg-amber-400/20 text-amber-200' : 'text-white/40'
          }`}
          aria-label={music.enabled ? 'Mute music' : 'Play music'}
        >
          {music.enabled ? <IconSound size={13} /> : <IconMute size={13} />}
        </button>
      </div>
    </div>
  );
}

/** Mobile bottom dock: clean 6-icon bar (Leaderboard, Quizzes, Formations, Chat/Events, Account/Badges, Settings). */
function MobileBottomBar({ game }: { game: GameController }) {
  const chatUnread = useStore(sessionStore, (s) => s.chatUnread);
  const eventsUnread = useStore(sessionStore, (s) => s.eventsUnread);
  const totalUnread = chatUnread + eventsUnread;
  const soloQuiz = useStore(sessionStore, (s) => s.soloQuiz);
  const megaQuiz = useStore(sessionStore, (s) => s.megaQuiz);
  const quizActive = soloQuiz?.phase === 'ready' || megaQuiz?.phase === 'countdown';
  const formationsOpen = useStore(sessionStore, (s) => s.formationsOpen);
  const chatOpen = useStore(sessionStore, (s) => s.chatOpen);
  const lbOpen = useStore(sessionStore, (s) => s.leaderboardExpanded);
  const accountOpen = useStore(sessionStore, (s) => s.accountOpen);
  const settingsOpen = useStore(sessionStore, (s) => s.settingsOpen);
  const auth = useStore(authStore, (a) => a);

  const onQuizClick = () => {
    sound.tick();
    if (quizActive) {
      game.quizzes.flyToActiveQuizProvince();
      if (soloQuiz?.phase === 'ready') game.quizzes.openSoloQuiz();
      else if (megaQuiz?.phase === 'countdown') game.quizzes.joinMegaQuiz();
    } else {
      game.pushToast('No Active Quiz', 'Next quiz spawns automatically every few minutes.');
    }
  };

  return (
    <div className="safe-bottom safe-inset-x hud-mobile absolute flex-col items-center gap-1.5">
      <div className="glass pointer-events-auto flex w-full max-w-[390px] items-center justify-around rounded-full px-2 py-1">
        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('leaderboard'); }}
          className={`flex h-[42px] w-[42px] items-center justify-center rounded-full transition-colors active:scale-90 ${
            lbOpen ? 'bg-amber-400/25 ring-1 ring-amber-300/50' : 'hover:bg-white/10'
          }`}
          aria-label="Leaderboard"
        >
          <PicTrophy size={20} />
        </button>

        <button
          onClick={onQuizClick}
          className={`relative flex h-[42px] w-[42px] items-center justify-center rounded-full transition-colors active:scale-90 ${
            quizActive ? 'animate-pulse bg-amber-400/25 ring-1 ring-amber-300/70' : 'hover:bg-white/10'
          }`}
          aria-label="Quizzes"
        >
          <PicQuizBeacon size={21} />
          {quizActive && (
            <span className="absolute top-0.5 right-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-[#0b1220]" />
          )}
        </button>

        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('formations'); }}
          className={`flex h-[42px] w-[42px] items-center justify-center rounded-full transition-colors active:scale-90 ${
            formationsOpen ? 'bg-amber-400/25 ring-1 ring-amber-300/50' : 'hover:bg-white/10'
          }`}
          aria-label="Formations"
        >
          <PicCrown size={21} />
        </button>

        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('chat'); }}
          className={`relative flex h-[42px] w-[42px] items-center justify-center rounded-full transition-colors active:scale-90 ${
            chatOpen ? 'bg-sky-400/25 ring-1 ring-sky-300/50' : 'hover:bg-white/10'
          }`}
          aria-label="Chat and Events"
        >
          <PicChat size={20} />
          {totalUnread > 0 && !chatOpen && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 font-mono text-[9px] font-bold text-white">
              {totalUnread > 99 ? '99+' : totalUnread}
            </span>
          )}
        </button>

        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('account'); }}
          className={`relative flex h-[42px] w-[42px] items-center justify-center rounded-full transition-colors active:scale-90 ${
            accountOpen ? 'bg-sky-400/25 ring-1 ring-sky-300/50' : 'hover:bg-white/10'
          }`}
          aria-label="Account and Badges"
        >
          <PicAccount size={21} loggedIn={!auth.isGuest} />
          {!auth.isGuest && auth.activeBadge && (
            <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-teal-300 ring-2 ring-[#0b1220]" />
          )}
        </button>

        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('settings'); }}
          className={`flex h-[42px] w-[42px] items-center justify-center rounded-full text-white/80 transition-colors active:scale-90 ${
            settingsOpen ? 'bg-white/20 text-white' : 'hover:bg-white/10'
          }`}
          aria-label="Settings"
        >
          <IconSettings size={18} />
        </button>
      </div>
    </div>
  );
}

function FpsBadge() {
  const fps = useStore(sessionStore, (s) => s.fps);
  return (
    <div className="glass safe-top absolute left-1/2 -translate-x-1/2 rounded-full px-2.5 py-0.5 font-mono text-[10px] text-emerald-300 tabular-nums">
      {fps} FPS
    </div>
  );
}
