import { useEffect, useRef } from 'react';
import { hexToRgb } from '../lib/color';
import { themeById } from '../game/cosmetics';
import { factionRgb } from '../game/factions';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { GlobeRenderer } from '../globe/GlobeRenderer';

/** Mounts the imperative WebGL renderer and wires it to the game layer (outside React renders). */
export function GlobeView({ game }: { game: GameController }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const globe = new GlobeRenderer(el, {
      land: game.land,
      factionColor: factionRgb,
      onTap: (tile) => {
        const res = game.handleTap(tile);
        if (res) globe.spawnRipple(tile, factionRgb(res.factionId), profileStore.get().ripple);
      },
      onHover: (tile) => sessionStore.set({ hoverTile: tile }),
    });
    globe.applySnapshot((i) => game.adapter.ownerOf(i));
    const unsubClaims = game.adapter.subscribe((events) => globe.applyClaims(events));

    let lastTheme = '';
    const applyTheme = () => {
      const id = profileStore.get().theme;
      if (id === lastTheme) return;
      lastTheme = id;
      const t = themeById(id);
      globe.setTheme({
        atmosphere: hexToRgb(t.atmosphere),
        deep: hexToRgb(t.deep),
        shallow: hexToRgb(t.shallow),
        grid: hexToRgb(t.grid),
        land: hexToRgb(t.land),
      });
    };
    applyTheme();
    const unsubProfile = profileStore.subscribe(applyTheme);

    return () => {
      unsubClaims();
      unsubProfile();
      globe.dispose();
    };
  }, [game]);

  return <div ref={ref} className="absolute inset-0" />;
}
