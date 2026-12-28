import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { FactionPicker } from './FactionPicker';
import { FactionPill } from './FactionPill';
import { HoverReadout } from './HoverReadout';
import { Leaderboard } from './Leaderboard';
import { Toasts } from './Toasts';
import { TopControls } from './TopControls';

/** Floating HUD layer. Pointer events pass through to the globe except on the panels themselves. */
export function Hud({ game }: { game: GameController }) {
  const pickerOpen = useStore(sessionStore, (s) => s.pickerOpen);
  return (
    <div className="pointer-events-none absolute inset-0 select-none font-sans">
      <div className="absolute top-4 left-4 sm:top-5 sm:left-5">
        <Leaderboard game={game} />
      </div>
      <div className="absolute top-4 right-4 sm:top-5 sm:right-5">
        <TopControls game={game} />
      </div>
      <div className="absolute bottom-5 left-1/2 -translate-x-1/2 sm:bottom-6">
        <FactionPill />
      </div>
      <div className="absolute right-5 bottom-6 hidden md:block">
        <HoverReadout game={game} />
      </div>
      <Hint />
      <Toasts />
      {pickerOpen && <FactionPicker game={game} />}
    </div>
  );
}

function Hint() {
  const streak = useStore(sessionStore, (s) => s.streak);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (streak > 0) setVisible(false);
  }, [streak]);
  if (!visible) return null;
  return (
    <div className="absolute bottom-6 left-5 hidden text-[11px] tracking-wide text-white/35 md:block">
      Drag to rotate · Scroll to zoom · Tap land to claim
    </div>
  );
}
