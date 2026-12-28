import { useStore } from '../lib/store';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { settingsStore } from '../game/settings';
import { AbilityDock, ArmedAbilityBanner } from './AbilityDock';
import { AccountModal } from './AccountModal';
import { ChatPanel } from './ChatPanel';
import { CountryFlag } from './CountryFlag';
import { FactionPicker } from './FactionPicker';
import { FactionPill } from './FactionPill';
import { FormationsDrawer } from './FormationsDrawer';
import { HoverReadout } from './HoverReadout';
import { Leaderboard, LeaderboardModal } from './Leaderboard';
import { MainMenu } from './MainMenu';
import { PauseMenu } from './PauseMenu';
import { PicCrown, PicShatteredCrown, PicShield } from './PictureIcons';
import { QuizOverlay } from './QuizOverlay';
import { SettingsModal } from './SettingsModal';
import { Toasts } from './Toasts';
import { TopControls } from './TopControls';

/** Floating HUD layer. Pointer events pass through to the globe except on panels. */
export function Hud({ game }: { game: GameController }) {
  const mode = useStore(sessionStore, (s) => s.mode);
  const pickerOpen = useStore(sessionStore, (s) => s.pickerOpen);
  const pauseOpen = useStore(sessionStore, (s) => s.pauseOpen);
  const settingsOpen = useStore(sessionStore, (s) => s.settingsOpen);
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
          <div className="absolute top-3 left-3 sm:top-5 sm:left-5">
            <Leaderboard game={game} />
          </div>
          <div className="absolute top-3 right-3 sm:top-5 sm:right-5">
            <TopControls game={game} />
          </div>
          <div className="absolute top-4 left-1/2 -translate-x-1/2">
            <ArmedAbilityBanner game={game} />
          </div>
          <div className="absolute bottom-[106px] left-3 sm:bottom-5 sm:left-5">
            <ChatPanel game={game} />
          </div>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5 sm:bottom-5 sm:gap-2">
            <AbilityDock game={game} />
            <FactionPill game={game} />
          </div>
          <div className="absolute right-5 bottom-6 hidden lg:block">
            <HoverReadout game={game} />
          </div>
          <Toasts />
          <QuizOverlay game={game} />
        </>
      )}

      {/* Dramatic Global Formation / Collapse Banner */}
      {globalAlert && (
        <div className="pointer-events-none absolute top-24 left-1/2 z-30 -translate-x-1/2 px-4">
          <div
            className={`glass animate-rise flex items-center gap-3 rounded-2xl border-2 px-5 py-3 shadow-2xl ${
              globalAlert.kind === 'collapse' ? 'border-rose-400/70 bg-rose-950/75' : 'border-amber-300/75 bg-slate-950/80'
            }`}
          >
            {globalAlert.kind === 'collapse' ? <PicShatteredCrown size={30} /> : <PicCrown size={30} />}
            {globalAlert.formableId && <CountryFlag formableId={globalAlert.formableId} size="lg" />}
            <div>
              <div className={`text-[15px] font-black tracking-tight ${globalAlert.kind === 'collapse' ? 'text-rose-200' : 'text-amber-200'}`}>
                {globalAlert.title}
              </div>
              <div className="text-[11.5px] text-white/75">{globalAlert.subtitle}</div>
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

function FpsBadge() {
  const fps = useStore(sessionStore, (s) => s.fps);
  return (
    <div className="glass absolute top-3 left-1/2 -translate-x-1/2 rounded-full px-2.5 py-0.5 font-mono text-[10px] text-emerald-300 tabular-nums">
      {fps} FPS
    </div>
  );
}
