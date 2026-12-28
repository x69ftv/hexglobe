import { useStore } from '../lib/store';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { settingsStore } from '../game/settings';
import { AbilityDock, ArmedAbilityBanner } from './AbilityDock';
import { ChatPanel } from './ChatPanel';
import { FactionPicker } from './FactionPicker';
import { FactionPill } from './FactionPill';
import { HoverReadout } from './HoverReadout';
import { Leaderboard, LeaderboardModal } from './Leaderboard';
import { MainMenu } from './MainMenu';
import { PauseMenu } from './PauseMenu';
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
  const showFps = useStore(settingsStore, (s) => s.showFps);

  return (
    <div className="pointer-events-none absolute inset-0 select-none font-sans">
      {mode === 'menu' ? (
        <MainMenu game={game} />
      ) : (
        <>
          <div className="absolute top-4 left-4 sm:top-5 sm:left-5">
            <Leaderboard game={game} />
          </div>
          <div className="absolute top-4 right-4 sm:top-5 sm:right-5">
            <TopControls game={game} />
          </div>
          <div className="absolute top-4 left-1/2 -translate-x-1/2">
            <ArmedAbilityBanner game={game} />
          </div>
          <div className="absolute bottom-4 left-4 sm:bottom-5 sm:left-5">
            <ChatPanel game={game} />
          </div>
          <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 sm:bottom-5">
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

      {showFps && <FpsBadge />}
      {lbExpanded && <LeaderboardModal game={game} />}
      {pauseOpen && <PauseMenu game={game} />}
      {settingsOpen && <SettingsModal game={game} />}
      {pickerOpen && <FactionPicker game={game} />}
    </div>
  );
}

function FpsBadge() {
  const fps = useStore(sessionStore, (s) => s.fps);
  return (
    <div className="glass absolute top-4 left-1/2 -translate-x-1/2 rounded-full px-2.5 py-0.5 font-mono text-[10px] text-emerald-300 tabular-nums">
      {fps} FPS
    </div>
  );
}
