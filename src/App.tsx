import { useEffect, useState } from 'react';
import { sound } from './audio/soundEngine';
import { BotSimulator } from './game/BotSimulator';
import { themeById } from './game/cosmetics';
import { GameController } from './game/GameController';
import { LocalGameStateAdapter } from './game/GameStateAdapter';
import { loadLand } from './game/land';
import { profileStore } from './game/profile';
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
        const adapter = new LocalGameStateAdapter(land);
        const bots = new BotSimulator(adapter, () => profileStore.get().factionId);
        created = new GameController(adapter, bots);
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
    };
    apply();
    return profileStore.subscribe(apply);
  }, []);

  // Unlock Web Audio on the first gesture anywhere.
  useEffect(() => {
    const unlock = () => sound.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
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
        <div className="text-xs tracking-[0.2em] uppercase">Charting territories</div>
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
