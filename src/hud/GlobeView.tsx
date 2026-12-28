import { useEffect, useRef } from 'react';
import { sound } from '../audio/soundEngine';
import { hexToRgb } from '../lib/color';
import { themeById } from '../game/cosmetics';
import { factionRgb, factionRgbByCountryId } from '../game/factions';
import type { GameController } from '../game/GameController';
import { profileStore, sessionStore } from '../game/profile';
import { settingsStore } from '../game/settings';
import { GlobeRenderer } from '../globe/GlobeRenderer';

/** Mounts the single persistent 2x-scale WebGL renderer and wires it to the game layer. */
export function GlobeView({ game }: { game: GameController }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const globe = new GlobeRenderer(el, {
      land: game.land,
      countryColor: factionRgbByCountryId,
      onTap: (tile) => {
        const res = game.handleTap(tile);
        if (res && !res.hitShield && !res.bombUsed && !res.shieldUsed) {
          globe.spawnRipple(tile, factionRgb(res.factionId), profileStore.get().ripple);
        }
      },
      onHover: (tile) => {
        sessionStore.set({ hoverTile: tile });
        game.updateHoverPreview(tile);
      },
      onRightClick: () => game.cancelArmedAbility(),
      onZoom: (zoomDist) => sessionStore.set({ zoomDist }),
      onFps: (fps) => {
        if (settingsStore.get().showFps) sessionStore.set({ fps });
      },
    });

    game.registerFx({
      getCenters: () => globe.centers,
      getAimDir: () => globe.getAimDir(),
      spawnBombShockwave: (tile, color) => globe.spawnBombShockwave(tile, color),
      spawnSpark: (tile) => globe.spawnSpark(tile),
      setPreview: (tiles, mode) => globe.setPreviewTiles(tiles, mode),
    });

    globe.applySnapshot((i) => game.adapter.countryIdOfTile(i));
    globe.syncShields(game.adapter.getShieldsArray());

    const unsubClaims = game.subscribeClaims((events) => globe.applyClaims(events));
    const unsubSnapshot = game.subscribeSnapshot(() => {
      globe.applySnapshot((i) => game.adapter.countryIdOfTile(i));
    });
    const unsubShields = game.subscribeShields(() => {
      globe.syncShields(game.adapter.getShieldsArray());
    });
    const unsubAbilityFx = game.subscribeAbilityFx((ev) => {
      if (ev.type === 'bomb' && ev.target !== undefined) {
        globe.spawnBombShockwave(ev.target, factionRgbByCountryId(ev.countryId));
        sound.boom();
      } else if (ev.type === 'shield') {
        sound.shieldPulse();
      } else if (ev.type === 'shield_hit' && ev.tile !== undefined) {
        globe.spawnSpark(ev.tile);
        sound.deflect();
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sessionStore.get().armedAbility) game.cancelArmedAbility();
        else if (sessionStore.get().leaderboardExpanded) sessionStore.set({ leaderboardExpanded: false });
        else if (sessionStore.get().chatOpen) game.toggleChat();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const applySettings = () => globe.applySettings(settingsStore.get());
    applySettings();
    const unsubSettings = settingsStore.subscribe(applySettings);

    let lastTheme = '';
    let lastBorders: boolean | null = null;
    const applyProfile = () => {
      const p = profileStore.get();
      if (p.theme !== lastTheme) {
        lastTheme = p.theme;
        const t = themeById(p.theme);
        globe.setTheme({
          atmosphere: hexToRgb(t.atmosphere),
          deep: hexToRgb(t.deep),
          shallow: hexToRgb(t.shallow),
          grid: hexToRgb(t.grid),
          land: hexToRgb(t.land),
        });
      }
      if (p.bordersVisible !== lastBorders) {
        lastBorders = p.bordersVisible;
        globe.setBordersVisible(p.bordersVisible);
      }
    };
    applyProfile();
    const unsubProfile = profileStore.subscribe(applyProfile);

    let lastFlySeq = sessionStore.get().flyTarget?.seq ?? 0;
    let lastInteractive: boolean | null = null;
    const applySession = () => {
      const s = sessionStore.get();
      const interactive = s.mode !== 'menu' && !s.pauseOpen && !s.settingsOpen && !s.pickerOpen;
      if (interactive !== lastInteractive) {
        lastInteractive = interactive;
        globe.setInteractive(interactive);
      }
      if (s.flyTarget && s.flyTarget.seq !== lastFlySeq) {
        lastFlySeq = s.flyTarget.seq;
        globe.flyTo(s.flyTarget.lat, s.flyTarget.lng, s.flyTarget.distance);
      }
    };
    applySession();
    const unsubSession = sessionStore.subscribe(applySession);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      game.registerFx(null);
      unsubClaims();
      unsubSnapshot();
      unsubShields();
      unsubAbilityFx();
      unsubSettings();
      unsubProfile();
      unsubSession();
      globe.dispose();
    };
  }, [game]);

  return <div ref={ref} className="absolute inset-0" />;
}
