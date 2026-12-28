import { useEffect, useState } from 'react';
import { sound } from './audio/soundEngine';
import { warMusic } from './audio/warMusic';
import { themeById } from './game/cosmetics';
import { GameController } from './game/GameController';
import { loadLand } from './game/land';
import { profileStore } from './game/profile';
import { settingsStore } from './game/settings';
import { GlobeView } from './hud/GlobeView';
import { Hud } from './hud/Hud';

export default function App() {
  const [game, setGame] = useState<GameController | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let created: GameController | null = null;
    let cancelled = false;
    loadLand()
      .then((land) => {
        if (cancelled) return;
        created = new GameController(land);
        setGame(created);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      created?.dispose();
    };
  }, []);

  // Theme -> CSS backdrop.
  useEffect(() => {
    const apply = () => {
      const t = themeById(profileStore.get().theme);
      document.documentElement.style.setProperty('--bg-inner', t.bgInner);
      document.documentElement.style.setProperty('--bg-outer', t.bgOuter);
      document.documentElement.style.setProperty('--hud-accent', t.hudAccent);
      document.documentElement.style.setProperty('--hud-border', t.hudBorder);
    };
    apply();
    return profileStore.subscribe(apply);
  }, []);

  // Settings -> HUD CSS vars & audio volume.
  useEffect(() => {
    const apply = () => {
      const s = settingsStore.get();
      document.documentElement.style.setProperty('--hud-scale', String(s.hudScale));
      document.documentElement.style.setProperty('--hud-alpha', String(s.hudOpacity));
      sound.setVolume(s.masterVolume);
    };
    apply();
    return settingsStore.subscribe(apply);
  }, []);

  // Unlock Web Audio SFX & procedural War Music synchronously inside user gestures (iOS/Android/Desktop).
  useEffect(() => {
    const unlock = () => {
      sound.unlock();
      warMusic.unlock();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchend', unlock, { passive: true });
    window.addEventListener('click', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchend', unlock);
      window.removeEventListener('click', unlock);
    };
  }, []);

  if (error) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="glass max-w-sm rounded-2xl p-5 text-sm text-white/80">
          <div className="mb-1 font-semibold text-white">Couldn't load the world</div>
          {error}
        </div>
      </div>
    );
  }

  if (!game) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-white/50">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-white/60" />
        <div className="text-xs tracking-[0.2em] uppercase">Loading world & flag atlas</div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <GlobeView game={game} />
      <Hud game={game} />
    </div>
  );
}
