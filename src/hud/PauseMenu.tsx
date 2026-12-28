import { useState } from 'react';
import { sound } from '../audio/soundEngine';
import type { GameController } from '../game/GameController';
import { sessionStore } from '../game/profile';
import { useStore } from '../lib/store';
import { IconCheck, IconClose, IconSave, IconSettings } from './icons';

export function PauseMenu({ game }: { game: GameController }) {
  const mode = useStore(sessionStore, (s) => s.mode);
  const activeSlot = useStore(sessionStore, (s) => s.activeSlot);
  const lastSavedAt = useStore(sessionStore, (s) => s.lastSavedAt);
  const [justSaved, setJustSaved] = useState(false);

  const close = () => {
    sound.tick();
    sessionStore.set({ pauseOpen: false });
  };

  const handleSave = () => {
    if (game.saveCurrentSlot()) {
      sound.tick();
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1800);
    }
  };

  return (
    <div className="animate-fade pointer-events-auto absolute inset-0 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]" onClick={close}>
      <div className="glass animate-rise relative w-full max-w-[340px] rounded-3xl p-5" onClick={(e) => e.stopPropagation()}>
        <button onClick={close} className="absolute top-4 right-4 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white" aria-label="Close">
          <IconClose />
        </button>

        <div className="text-[10px] font-semibold tracking-[0.2em] text-white/40 uppercase">
          {mode === 'multiplayer' ? 'Global Multiplayer' : `Single Player · Slot #${activeSlot ?? 1}`}
        </div>
        <h2 className="mt-0.5 text-xl font-semibold text-white">Menu</h2>

        <div className="mt-4 flex flex-col gap-2">
          <button
            onClick={close}
            className="w-full rounded-xl bg-sky-500 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-sky-400"
          >
            Resume
          </button>

          {mode === 'singleplayer' && (
            <button
              onClick={handleSave}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] py-2.5 text-[13px] font-medium text-white hover:bg-white/[0.11]"
            >
              {justSaved ? <IconCheck className="text-emerald-400" /> : <IconSave />}
              {justSaved ? 'Saved!' : 'Save Game'}
            </button>
          )}

          <button
            onClick={() => {
              sound.tick();
              sessionStore.set({ pauseOpen: false, pickerOpen: true });
            }}
            className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-[13px] text-white/85 hover:bg-white/[0.09]"
          >
            Switch Country
          </button>

          <button
            onClick={() => {
              sound.tick();
              sessionStore.set({ pauseOpen: false, settingsOpen: true });
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-[13px] text-white/85 hover:bg-white/[0.09]"
          >
            <IconSettings className="h-4 w-4 text-white/70" />
            Settings
          </button>

          <button
            onClick={() => game.returnToMainMenu()}
            className="mt-1 w-full rounded-xl border border-white/10 bg-white/[0.02] py-2.5 text-[12.5px] text-white/60 hover:bg-rose-500/15 hover:text-rose-200"
          >
            Return to Main Menu
          </button>

          {mode === 'singleplayer' && lastSavedAt && (
            <div className="pt-1 text-center text-[10.5px] text-white/35">
              Last saved {new Date(lastSavedAt).toLocaleTimeString()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
