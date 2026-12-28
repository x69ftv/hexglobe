import { createStore } from '../lib/store';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';
export type FlagUnificationMode = 'auto' | 'unified' | 'per-tile';

export interface Settings {
  // Performance
  graphicsPreset: GraphicsPreset;
  maxDpr: 1 | 1.5 | 2;
  animationsEnabled: boolean;
  reducedMotion: boolean;
  showFps: boolean;
  // Visuals
  flagUnificationMode: FlagUnificationMode;
  elevationDepth: number;
  gapOpacity: number;
  hudScale: number;
  hudOpacity: number;
  showChat: boolean;
  // Audio
  masterVolume: number;
  tapSfx: boolean;
  questChime: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  graphicsPreset: 'high',
  maxDpr: 2,
  animationsEnabled: true,
  reducedMotion: false,
  showFps: false,
  flagUnificationMode: 'auto',
  elevationDepth: 1.0,
  gapOpacity: 0.85,
  hudScale: 1.0,
  hudOpacity: 0.9,
  showChat: true,
  masterVolume: 0.85,
  tapSfx: true,
  questChime: true,
};

export const settingsStore = createStore<Settings>(DEFAULT_SETTINGS, {
  persistKey: 'hexglobe.settings.v2',
});

export function applyGraphicsPreset(preset: GraphicsPreset): void {
  const presets: Record<GraphicsPreset, Partial<Settings>> = {
    low: { graphicsPreset: 'low', maxDpr: 1, animationsEnabled: false, reducedMotion: true, elevationDepth: 0.6 },
    medium: { graphicsPreset: 'medium', maxDpr: 1.5, animationsEnabled: true, reducedMotion: false, elevationDepth: 0.85 },
    high: { graphicsPreset: 'high', maxDpr: 2, animationsEnabled: true, reducedMotion: false, elevationDepth: 1.0 },
    ultra: { graphicsPreset: 'ultra', maxDpr: 2, animationsEnabled: true, reducedMotion: false, elevationDepth: 1.2 },
  };
  settingsStore.set(presets[preset]);
}
