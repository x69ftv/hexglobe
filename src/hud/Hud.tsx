import { sound } from '../audio/soundEngine';
import { musicStore, warMusic } from '../audio/warMusic';
import { authStore } from '../game/auth';
import { economyStore } from '../game/economy';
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
import { IconClicks, IconMenu, IconMusic, IconMusicOff, IconSettings } from './icons';
import { Leaderboard, LeaderboardModal } from './Leaderboard';
import { MainMenu } from './MainMenu';
import { PauseMenu } from './PauseMenu';
import { PicAccount, PicChat, PicCoin, PicCrown, PicQuizBeacon, PicShatteredCrown, PicShield, PicTrophy } from './PictureIcons';
import { QuizOverlay } from './QuizOverlay';
import { SettingsModal } from './SettingsModal';
import { ShopDrawer } from './ShopDrawer';
import { Toasts } from './Toasts';
import { TopControls } from './TopControls';
import { WarTicker } from './WarTicker';

/** Floating HUD layer: clean safe-area desktop & uncrowded mobile layout (>=70% center unobstructed). */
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

          {/* ---------- MOBILE HUD (portrait <=768px & landscape short screens, >=70% center clear) ---------- */}
          <MobileTopBar game={game} />
          <MobileBottomBar game={game} />
          <div className="safe-bottom safe-left hud-mobile-block absolute z-20" style={{ bottom: 'max(64px, calc(env(safe-area-inset-bottom) + 56px))' }}>
            <ChatPanel game={game} mobileHideTrigger />
          </div>
          {shopOpen && (
            <div className="safe-top safe-right hud-mobile-block absolute z-20" style={{ top: 'max(58px, calc(env(safe-area-inset-top) + 48px))' }}>
              <ShopDrawer game={game} />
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
              className="mt-5 w-full rounded-xl bg-white/15 py-2.5 text-[13px] font-semibold text-white hover:bg-white/25"
            >
              Return to Main Menu
            </button>
          </div>
        </div>
      )}

      {showFps && <FpsBadge />}
      {lbExpanded && <LeaderboardModal game={game} />}
      <FormationsDrawer game={game} />
      <AccountModal />
      {pauseOpen && <PauseMenu game={game} />}
      {settingsOpen && <SettingsModal game={game} />}
      {pickerOpen && <FactionPicker game={game} />}
    </div>
  );
}

/** Compact single-row mobile top bar with safe-area insets, clamp() sizing, and 8px gaps. */
function MobileTopBar({ game }: { game: GameController }) {
  const factionId = useStore(profileStore, (s) => s.factionId);
  const activeFormations = useStore(sessionStore, (s) => s.activeFormations);
  const clicks = useStore(sessionStore, (s) => s.clicks);
  const maxClicks = useStore(sessionStore, (s) => s.maxClicks);
  const soloQuiz = useStore(sessionStore, (s) => s.soloQuiz);
  const megaQuiz = useStore(sessionStore, (s) => s.megaQuiz);
  const music = useStore(musicStore, (m) => m);
  const auth = useStore(authStore, (a) => a);

  const faction = factionById(factionId);
  const disp = faction ? getDisplayCountry(faction.countryId, activeFormations) : null;
  const quizAlert = soloQuiz?.phase === 'ready' || megaQuiz?.phase === 'countdown';

  return (
    <div className="safe-top safe-inset-x hud-mobile absolute items-center justify-between gap-2">
      {/* Left: Menu + Compact Nation & Troop pill */}
      <div className="pointer-events-auto flex min-w-0 items-center gap-2">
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
            className="glass flex h-[38px] min-w-0 items-center gap-1.5 rounded-full px-2.5 text-left active:scale-95"
            aria-label="Switch nation"
          >
            <CountryFlag code={disp.code} formableId={disp.formableId} size="xs" />
            <span className="truncate font-semibold text-white" style={{ fontSize: 'clamp(11px, 3vw, 12.5px)', maxWidth: '22vw' }}>
              {disp.name}
            </span>
            <span className="ml-0.5 flex shrink-0 items-center gap-0.5 rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white tabular-nums">
              <IconClicks size={10} className="text-sky-300" />
              {Math.floor(clicks)}/{maxClicks}
            </span>
          </button>
        )}
      </div>

      {/* Right: Quiz Alert (when active) + Music + Account + Settings */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
        {quizAlert && (
          <button
            onClick={() => {
              game.quizzes.flyToActiveQuizProvince();
              if (soloQuiz?.phase === 'ready') game.quizzes.openSoloQuiz();
              else if (megaQuiz?.phase === 'countdown') game.quizzes.joinMegaQuiz();
            }}
            className="flex h-[38px] animate-pulse items-center gap-1 rounded-full border border-amber-200 bg-gradient-to-r from-amber-500 to-orange-500 px-2.5 text-[10px] font-black text-slate-950 shadow-lg"
            aria-label="New Quiz"
          >
            <PicQuizBeacon size={18} />
            <span className="hidden min-[430px]:inline">QUIZ</span>
          </button>
        )}
        <button
          onClick={() => { sound.tick(); warMusic.toggle(); }}
          className="glass flex h-[38px] w-[38px] items-center justify-center rounded-full active:scale-90"
          aria-label={music.enabled ? 'Mute war music' : 'Play war music'}
        >
          {music.enabled ? <IconMusic size={17} className="text-amber-300" /> : <IconMusicOff size={17} className="text-white/45" />}
        </button>
        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('account'); }}
          className="glass flex h-[38px] w-[38px] items-center justify-center rounded-full active:scale-90"
          aria-label="Account"
        >
          <PicAccount size={20} loggedIn={!auth.isGuest} />
        </button>
        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('settings'); }}
          className="glass flex h-[38px] w-[38px] items-center justify-center rounded-full text-white/80 active:scale-90"
          aria-label="Settings"
        >
          <IconSettings size={17} />
        </button>
      </div>
    </div>
  );
}

/** Mobile bottom bar: docked corner icon buttons (Formations, Leaderboard, Chat) + compact Ability dock. */
function MobileBottomBar({ game }: { game: GameController }) {
  const unread = useStore(sessionStore, (s) => s.chatUnread);
  const tokens = useStore(economyStore, (s) => s.tokens);
  const formationsOpen = useStore(sessionStore, (s) => s.formationsOpen);
  const chatOpen = useStore(sessionStore, (s) => s.chatOpen);
  const lbOpen = useStore(sessionStore, (s) => s.leaderboardExpanded);

  return (
    <div className="safe-bottom safe-inset-x hud-mobile absolute items-end justify-between gap-2">
      {/* Bottom-left docked icon buttons (collapsed by default, mutually exclusive) */}
      <div className="glass pointer-events-auto flex items-center gap-1 rounded-full p-1">
        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('formations'); }}
          className={`flex h-[38px] w-[38px] items-center justify-center rounded-full transition-colors active:scale-90 ${
            formationsOpen ? 'bg-amber-400/25 ring-1 ring-amber-300/50' : 'hover:bg-white/10'
          }`}
          aria-label="Formations"
        >
          <PicCrown size={20} />
        </button>
        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('leaderboard'); }}
          className={`flex h-[38px] w-[38px] items-center justify-center rounded-full transition-colors active:scale-90 ${
            lbOpen ? 'bg-amber-400/25 ring-1 ring-amber-300/50' : 'hover:bg-white/10'
          }`}
          aria-label="Leaderboard"
        >
          <PicTrophy size={19} />
        </button>
        <button
          onClick={() => { sound.tick(); openExclusiveDrawer('chat'); }}
          className={`relative flex h-[38px] w-[38px] items-center justify-center rounded-full transition-colors active:scale-90 ${
            chatOpen ? 'bg-sky-400/25 ring-1 ring-sky-300/50' : 'hover:bg-white/10'
          }`}
          aria-label="Chat"
        >
          <PicChat size={19} />
          {unread > 0 && !chatOpen && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 font-mono text-[9px] font-bold text-white">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>
      </div>

      {/* Bottom-right: Compact Ability Dock + Token chip */}
      <div className="pointer-events-auto flex flex-col items-end gap-1">
        <div className="glass flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200 tabular-nums">
          <PicCoin size={12} />
          {tokens.toLocaleString()}
        </div>
        <AbilityDock game={game} compact />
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
