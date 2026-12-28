export type DeviceTier = 'low-mobile' | 'mid-mobile' | 'desktop';

export interface DeviceProfile {
  tier: DeviceTier;
  isTouch: boolean;
  cores: number;
  memoryGb: number;
  gpuRenderer: string;
  screenMin: number;
  maxDpr: 1 | 1.25 | 2;
  antialias: boolean;
  oceanSegsW: number;
  oceanSegsH: number;
  atmoSegsW: number;
  atmoSegsH: number;
  starCount: number;
  maxRipples: number;
  shieldIconCap: number;
}

function probeGpuRenderer(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return 'unknown';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return renderer;
  } catch {
    return 'unknown';
  }
}

let cached: DeviceProfile | null = null;

/**
 * Auto-detects hardware capability once at startup and maps the device to:
 * - `low-mobile` (older/entry phones): DPR 1.0, low geometry, throttled particles, no AA
 * - `mid-mobile` (modern phones/tablets): DPR 1.25, balanced geometry
 * - `desktop` (PC/Mac laptops & desktops): DPR up to 2.0, full fidelity
 */
export function detectDeviceProfile(): DeviceProfile {
  if (cached) return cached;

  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4;
  const memoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 4;
  const isTouch =
    (typeof window !== 'undefined' && 'ontouchstart' in window) ||
    (typeof nav.maxTouchPoints === 'number' && nav.maxTouchPoints > 0);
  const screenW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const screenH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const screenMin = Math.min(screenW, screenH);
  const ua = typeof nav.userAgent === 'string' ? nav.userAgent : '';
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry/i.test(ua);
  const gpuRenderer = probeGpuRenderer();
  const gpuLower = gpuRenderer.toLowerCase();

  const weakGpu =
    /adreno\s*[2345]\d\d|mali-[4gt]\d\d|mali-g31|mali-g52|powervr|swiftshader|llvmpipe|intel.*hd\s*(3000|4000|4400|500)/i.test(
      gpuLower,
    );

  let tier: DeviceTier = 'desktop';
  if (isMobileUa || (isTouch && screenMin <= 900)) {
    if (memoryGb <= 3 || cores <= 4 || weakGpu || screenMin <= 380) tier = 'low-mobile';
    else tier = 'mid-mobile';
  } else if (memoryGb <= 2 || (cores <= 2 && weakGpu)) {
    tier = 'low-mobile';
  }

  cached = buildTierProfile(tier, { isTouch, cores, memoryGb, gpuRenderer, screenMin });
  return cached;
}

export function getTierConfig(tier: DeviceTier): DeviceProfile {
  const base = detectDeviceProfile();
  return buildTierProfile(tier, base);
}

function buildTierProfile(
  tier: DeviceTier,
  base: Pick<DeviceProfile, 'isTouch' | 'cores' | 'memoryGb' | 'gpuRenderer' | 'screenMin'>,
): DeviceProfile {
  if (tier === 'low-mobile') {
    return {
      ...base,
      tier,
      maxDpr: 1,
      antialias: false,
      oceanSegsW: 48,
      oceanSegsH: 36,
      atmoSegsW: 32,
      atmoSegsH: 24,
      starCount: 350,
      maxRipples: 8,
      shieldIconCap: 2048,
    };
  }
  if (tier === 'mid-mobile') {
    return {
      ...base,
      tier,
      maxDpr: 1,
      antialias: false,
      oceanSegsW: 84,
      oceanSegsH: 64,
      atmoSegsW: 52,
      atmoSegsH: 36,
      starCount: 800,
      maxRipples: 14,
      shieldIconCap: 4096,
    };
  }
  return {
    ...base,
    tier,
    maxDpr: 1.5 as 2,
    antialias: true,
    oceanSegsW: 160,
    oceanSegsH: 120,
    atmoSegsW: 96,
    atmoSegsH: 64,
    starCount: 1800,
    maxRipples: 24,
    shieldIconCap: 8192,
  };
}
