import { createStore } from '../lib/store';
import { detectDeviceProfile, type DeviceTier } from './deviceDetect';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';
export type FlagUnificationMode = 'auto' | 'unified' | 'per-tile';
export type DevicePresetSetting = 'auto' | DeviceTier;

export interface Settings {
  // Auto device detection & performance
  devicePreset: DevicePresetSetting;
  detectedTier: DeviceTier;
  graphicsPreset: GraphicsPreset;
  maxDpr: 1 | 1.25 | 1.5 | 2;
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

const detected = detectDeviceProfile();

const TIER_DEFAULTS: Record<DeviceTier, Partial<Settings>> = {
  'low-mobile': {
    graphicsPreset: 'low',
    maxDpr: 1,
    animationsEnabled: false,
    reducedMotion: true,
    elevationDepth: 0.6,
    hudScale: 0.92,
  },
  'mid-mobile': {
    graphicsPreset: 'medium',
    maxDpr: 1,
    animationsEnabled: true,
    reducedMotion: false,
    elevationDepth: 0.85,
    hudScale: 0.95,
  },
  desktop: {
    graphicsPreset: 'high',
    maxDpr: 1.5,
    animationsEnabled: true,
    reducedMotion: false,
    elevationDepth: 1.0,
    hudScale: 1.0,
  },
};

export const DEFAULT_SETTINGS: Settings = {
  devicePreset: 'auto',
  detectedTier: detected.tier,
  graphicsPreset: 'high',
  maxDpr: 1.5,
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
  ...TIER_DEFAULTS[detected.tier],
};

export const settingsStore = createStore<Settings>(DEFAULT_SETTINGS, {
  persistKey: 'hexglobe.settings.v3',
});

export function getEffectiveDeviceTier(s: Settings = settingsStore.get()): DeviceTier {
  return s.devicePreset === 'auto' ? detected.tier : s.devicePreset;
}

export function applyDevicePreset(preset: DevicePresetSetting): void {
  const tier = preset === 'auto' ? detected.tier : preset;
  settingsStore.set({
    devicePreset: preset,
    detectedTier: detected.tier,
    ...TIER_DEFAULTS[tier],
  });
}

export function applyGraphicsPreset(preset: GraphicsPreset): void {
  const presets: Record<GraphicsPreset, Partial<Settings>> = {
    low: { graphicsPreset: 'low', maxDpr: 1, animationsEnabled: false, reducedMotion: true, elevationDepth: 0.6 },
    medium: { graphicsPreset: 'medium', maxDpr: 1.25, animationsEnabled: true, reducedMotion: false, elevationDepth: 0.85 },
    high: { graphicsPreset: 'high', maxDpr: 1.5, animationsEnabled: true, reducedMotion: false, elevationDepth: 1.0 },
    ultra: { graphicsPreset: 'ultra', maxDpr: 2, animationsEnabled: true, reducedMotion: false, elevationDepth: 1.2 },
  };
  settingsStore.set(presets[preset]);
}
