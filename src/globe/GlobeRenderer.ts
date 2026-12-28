import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { RGB } from '../lib/color';
import { ClusterManager } from '../game/ClusterManager';
import type { RippleStyle } from '../game/cosmetics';
import { getTierConfig, type DeviceTier } from '../game/deviceDetect';
import { pickTileAt } from '../game/hexGrid';
import type { Settings } from '../game/settings';
import type { ClaimEvent, LandData } from '../game/types';
import { GLOBE_RADIUS, MAP_SCALE, latLngToVec3, vec3ToLatLng } from './geo';
import * as S from './shaders';

export interface GlobeTheme {
  atmosphere: RGB;
  deep: RGB;
  shallow: RGB;
  grid: RGB;
  land: RGB;
  borderOuter: RGB;
  borderInner: RGB;
  borderProvince: RGB;
  oceanTint: number;
}

export interface CountryAppearance {
  rgb: RGB;
  atlasIndex: number;
}

export interface GlobeOptions {
  land: LandData;
  initialTier: DeviceTier;
  countryAppearance: (countryId: number) => CountryAppearance;
  onTap: (tileIndex: number) => void;
  onHover: (tileIndex: number) => void;
  onRightClick?: () => void;
  onQuizBeaconClick?: () => void;
  onZoom?: (dist: number) => void;
  onFps?: (fps: number) => void;
}

const TEX_W = 512;
const CHUNK_LNG_BINS = 8;
const CHUNK_LAT_BINS = 6;
const GRID_COLS = 360;
const GRID_ROWS = 180;
const TAP_SLOP_PX = 6;
const AUTO_ROTATE_RESUME_MS = 9000;
const LIGHT_VIEW = new THREE.Vector3(-0.42, 0.58, 0.69).normalize();
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// Module-scoped scratch objects for zero-allocation requestAnimationFrame loop
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _vecE = new THREE.Vector3();
const _color = new THREE.Color();
const _identity = new THREE.Matrix4();

type ThemeColorKey =
  | 'atmosphere'
  | 'deep'
  | 'shallow'
  | 'grid'
  | 'land'
  | 'borderOuter'
  | 'borderInner'
  | 'borderProvince';

const THEME_COLOR_KEYS: ThemeColorKey[] = [
  'atmosphere',
  'deep',
  'shallow',
  'grid',
  'land',
  'borderOuter',
  'borderInner',
  'borderProvince',
];

interface TileChunk {
  mesh: THREE.InstancedMesh;
  centerDir: THREE.Vector3;
  backCullDot: number;
  colorDirty: boolean;
}

interface Ripple {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  start: number;
  dur: number;
  active: boolean;
}

// Per-tile numbered shield shader: exact tile center, tangent-plane flat, back-hemisphere + frustum culled
const SHIELD_ICON_VERT = /* glsl */ `
attribute vec3 aAnchor;
attribute float aLevel;
uniform float uBaseSize;
uniform float uCameraDist;
uniform float uGlobeRadius;
uniform vec3 uCamDir;
varying vec2 vUv;
varying float vLevel;
varying float vVis;

void main() {
  vUv = uv;
  vLevel = aLevel;
  vec3 dir = normalize(aAnchor);
  float facing = dot(dir, uCamDir);
  if (facing < 0.08 || aLevel < 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float horizonFade = smoothstep(0.08, 0.22, facing);
  float zoomFade = 1.0 - smoothstep(uGlobeRadius * 1.35, uGlobeRadius * 1.95, uCameraDist);
  vVis = horizonFade * zoomFade;
  if (vVis < 0.02) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // Deterministic upright geographic tangent basis (east, north, up)
  vec3 east = cross(vec3(0.0, 1.0, 0.0), dir);
  if (dot(east, east) < 1e-6) east = vec3(1.0, 0.0, 0.0);
  east = normalize(east);
  vec3 north = normalize(cross(dir, east));
  vec3 worldPos = aAnchor + (east * position.x + north * position.y) * uBaseSize;
  vec4 clip = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  if (abs(clip.x) > clip.w * 1.15 || abs(clip.y) > clip.w * 1.15) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  gl_Position = clip;
}
`;

const SHIELD_ICON_FRAG = /* glsl */ `
uniform sampler2D uShieldAtlas;
varying vec2 vUv;
varying float vLevel;
varying float vVis;

void main() {
  if (vLevel < 0.5 || vVis < 0.05) discard;
  float idx = clamp(floor(vLevel + 0.5) - 1.0, 0.0, 98.0);
  float col = mod(idx, 10.0);
  float row = floor(idx / 10.0);
  vec2 atlasUv = vec2((col + vUv.x) / 10.0, 1.0 - (row + 1.0 - vUv.y) / 10.0);
  vec4 tex = texture2D(uShieldAtlas, atlasUv);
  if (tex.a < 0.14) discard;
  gl_FragColor = vec4(tex.rgb, tex.a * vVis);
}
`;

/** Builds a lightweight 6-triangle flat unit-radius hex (pointy-top at 30+60k deg so flat edges face neighbors). */
function buildFlatHexGeometry(): THREE.BufferGeometry {
  const sides = 6;
  const vertCount = sides * 3;
  const pos = new Float32Array(vertCount * 3);
  const edge = new Float32Array(vertCount);
  const uv = new Float32Array(vertCount * 2);

  let vi = 0;
  const push = (x: number, y: number, e: number, u: number, v: number) => {
    pos[vi * 3] = x;
    pos[vi * 3 + 1] = y;
    pos[vi * 3 + 2] = 0;
    edge[vi] = e;
    uv[vi * 2] = u;
    uv[vi * 2 + 1] = v;
    vi++;
  };

  for (let i = 0; i < sides; i++) {
    const a0 = Math.PI / 6 + (i * Math.PI * 2) / sides;
    const a1 = Math.PI / 6 + ((i + 1) * Math.PI * 2) / sides;
    const x0 = Math.cos(a0), y0 = Math.sin(a0);
    const x1 = Math.cos(a1), y1 = Math.sin(a1);
    push(0, 0, 0, 0.5, 0.5);
    push(x0, y0, 1, 0.5 + x0 * 0.5, 0.5 + y0 * 0.5);
    push(x1, y1, 1, 0.5 + x1 * 0.5, 0.5 + y1 * 0.5);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
  geo.setAttribute('aLocalUV', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Finds exact local nearest neighbor vector & unit-sphere chord distance using the spatial hash. */
function findNearestNeighbor(
  land: LandData,
  tileIdx: number,
  outDir: THREE.Vector3,
): number {
  const { lats, lngs, centers, gridHeads, gridNext, avgSpacing } = land;
  const o0 = tileIdx * 3;
  const xi = centers[o0], yi = centers[o0 + 1], zi = centers[o0 + 2];
  const row = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(lats[tileIdx] + 90)));
  const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(lngs[tileIdx] + 180)));
  const spanCol = Math.abs(lats[tileIdx]) > 72 ? 6 : 2;
  const maxD2 = (avgSpacing * 1.45) ** 2;

  let bestD2 = maxD2;
  let bx = 0, by = 0, bz = 0;

  for (let dr = -1; dr <= 1; dr++) {
    const rr = row + dr;
    if (rr < 0 || rr >= GRID_ROWS) continue;
    for (let dc = -spanCol; dc <= spanCol; dc++) {
      const cc = (col + dc + GRID_COLS) % GRID_COLS;
      let j = gridHeads[rr * GRID_COLS + cc];
      while (j !== -1) {
        if (j !== tileIdx) {
          const oj = j * 3;
          const dx = centers[oj] - xi, dy = centers[oj + 1] - yi, dz = centers[oj + 2] - zi;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 1e-10 && d2 < bestD2) {
            bestD2 = d2;
            bx = dx; by = dy; bz = dz;
          }
        }
        j = gridNext[j];
      }
    }
  }

  if (bestD2 < maxD2) {
    // Project onto tangent plane perpendicular to N
    const dot = bx * xi + by * yi + bz * zi;
    outDir.set(bx - xi * dot, by - yi * dot, bz - zi * dot);
    if (outDir.lengthSq() > 1e-12) outDir.normalize();
    else outDir.set(0, 0, 0);
    const d = Math.sqrt(bestD2);
    return Math.max(avgSpacing * 0.86, Math.min(avgSpacing * 1.12, d));
  }
  outDir.set(0, 0, 0);
  return avgSpacing;
}

/** Builds a crisp 10x10 (1024x1024) sprite atlas of illustrated metallic shields numbered 1..99. */
function buildNumberedShieldAtlas(): THREE.CanvasTexture {
  const size = 1024;
  const cols = 10;
  const cell = size / cols;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < 99; i++) {
    const level = i + 1;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = col * cell + cell * 0.5;
    const cy = row * cell + cell * 0.5;
    const sc = cell / 128;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);

    const traceShield = (s: number) => {
      ctx.beginPath();
      ctx.moveTo(0, -50 * s);
      ctx.lineTo(42 * s, -35 * s);
      ctx.lineTo(39 * s, 9 * s);
      ctx.quadraticCurveTo(30 * s, 37 * s, 0, 52 * s);
      ctx.quadraticCurveTo(-30 * s, 37 * s, -39 * s, 9 * s);
      ctx.lineTo(-42 * s, -35 * s);
      ctx.closePath();
    };

    traceShield(1.06);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.94)';
    ctx.fill();

    traceShield(1.0);
    const bodyGrad = ctx.createLinearGradient(-32, -44, 32, 46);
    if (level >= 7) {
      bodyGrad.addColorStop(0, '#fef08a');
      bodyGrad.addColorStop(0.5, '#f59e0b');
      bodyGrad.addColorStop(1, '#92400e');
    } else if (level >= 4) {
      bodyGrad.addColorStop(0, '#7dd3fc');
      bodyGrad.addColorStop(0.45, '#0284c7');
      bodyGrad.addColorStop(1, '#1e3a8a');
    } else {
      bodyGrad.addColorStop(0, '#bae6fd');
      bodyGrad.addColorStop(0.5, '#0369a1');
      bodyGrad.addColorStop(1, '#0f172a');
    }
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    traceShield(0.84);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(30, -29);
    ctx.lineTo(0, 12);
    ctx.closePath();
    ctx.fill();

    ctx.font = level >= 10
      ? '900 50px system-ui, -apple-system, sans-serif'
      : '900 62px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 11;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.96)';
    ctx.strokeText(String(level), 0, 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(level), 0, 3);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Draws a high-contrast animated "NEW QUIZ" sign with illustrated beacon icon onto a CanvasTexture. */
function buildQuizSignTexture(label: string): THREE.CanvasTexture {
  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(256, 78, 24, 256, 78, 210);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.beginPath();
  ctx.moveTo(234, 134);
  ctx.lineTo(278, 134);
  ctx.lineTo(256, 178);
  ctx.closePath();
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 4;
  ctx.stroke();

  const x = 44, y = 26, bw = 424, bh = 114, rad = 28;
  ctx.beginPath();
  ctx.roundRect(x, y, bw, bh, rad);
  const bg = ctx.createLinearGradient(x, y, x, y + bh);
  bg.addColorStop(0, '#f59e0b');
  bg.addColorStop(1, '#b45309');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#fef08a';
  ctx.stroke();

  ctx.save();
  ctx.translate(106, 83);
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 2);
  ctx.restore();

  ctx.fillStyle = '#0f172a';
  ctx.font = '900 46px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('NEW QUIZ', 156, 70);

  ctx.fillStyle = '#fffbeb';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  const sub = label.length > 22 ? `${label.slice(0, 21)}…` : label;
  ctx.fillText(sub, 158, 110);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-FPS proportionally scaled 3D globe renderer (~247k tiles):
 * - GLOBE_RADIUS scales by sqrt(tileCount / 81409) with strict 1:1:1 uniform scale
 * - ~48 spherical regional chunks (InstancedMesh + frustum culling + back-hemisphere hide)
 * - Static instance matrices + per-chunk dirty instanceColor updates
 * - Clean single-line THREE.LineSegments borders (zero X-spikes / zero diagonal struts)
 * - Centered, tangent-plane-flat per-tile numbered shields (1..99, 65% of hexRadius)
 * - O(1) analytical sphere picking + multi-touch pinch-to-zoom tap cancellation
 */
export class GlobeRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly isMobile: boolean;
  private readonly globeRadius: number;
  private readonly pickSphere: THREE.Sphere;
  private readonly rippleRadius: number;
  private readonly shieldIconRadius: number;
  private readonly quizBeaconRadius: number;
  private readonly rippleCfg: Record<RippleStyle | 'bomb' | 'spark', { style: number; radius: number; dur: number }>;

  private readonly chunks: TileChunk[] = [];
  private readonly tileToChunk: Uint16Array;
  private readonly tileToLocalIdx: Uint32Array;
  private readonly tileMat: THREE.ShaderMaterial;
  private readonly oceanMat: THREE.ShaderMaterial;
  private readonly atmoMat: THREE.ShaderMaterial;
  private readonly countryBorders: THREE.LineSegments;
  private readonly countryBorderMat: THREE.LineBasicMaterial;
  private readonly provinceBorders: THREE.LineSegments;
  private readonly provinceBorderMat: THREE.LineBasicMaterial;
  private readonly shieldMesh: THREE.InstancedMesh;
  private readonly shieldMat: THREE.ShaderMaterial;
  private readonly shieldAnchors: Float32Array;
  private readonly shieldLevels: Float32Array;
  private readonly shieldIconCap: number;
  private quizSprite: THREE.Sprite | null = null;
  private quizBaseDir: THREE.Vector3 | null = null;

  private readonly colorData: Float32Array;
  private readonly animData: Float32Array;
  private readonly clusterData: Float32Array;
  private readonly colorTex: THREE.DataTexture;
  private readonly animTex: THREE.DataTexture;
  private readonly clusterTex: THREE.DataTexture;
  readonly centers: Float32Array;
  private readonly clusters: ClusterManager;
  private readonly currentCountryIds: Uint16Array;
  private readonly pendingClusters: { idx: number; prev: number; next: number }[] = [];

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();
  private readonly lightDir = new THREE.Vector3();
  private readonly camDir = new THREE.Vector3();
  private readonly ripples: Ripple[] = [];
  private readonly waves: THREE.Vector4[];
  private readonly themeCurrent: Record<ThemeColorKey, THREE.Vector3>;
  private readonly themeTarget: Record<ThemeColorKey, THREE.Vector3>;
  private oceanTintCurrent = 0.16;
  private oceanTintTarget = 0.16;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly resizeObserver: ResizeObserver;
  private readonly t0 = performance.now();
  private lastFrame = performance.now();
  private fpsFrames = 0;
  private fpsLastReport = performance.now();
  private lastZoomReport = 0;
  private lastCamDist = -1;
  private bordersEnabled = true;
  private themeReady = false;
  private waveCursor = 0;
  private texDirty = false;
  private clusterDirty = false;
  private raf = 0;
  private hidden = document.hidden;
  private hoverIndex = -1;
  private hoverSmooth = 0;
  private lastHoverVec = new THREE.Vector3();
  private aimDir: [number, number, number] | null = null;
  private previewedTiles: number[] = [];
  private interactive = true;
  private animationsEnabled = true;
  private reducedMotion = false;
  private unificationMode: Settings['flagUnificationMode'] = 'auto';
  private maxDpr: number;
  private pointerPos: { x: number; y: number } | null = null;
  private down: { x: number; y: number; id: number } | null = null;
  private dragged = false;
  private hadMultiTouch = false;
  private readonly activePointers = new Set<number>();
  private idleTimer: number | undefined;
  private shake = { start: -10, dur: 0.25, intensity: 0 };
  private flyAnim: {
    fromDir: THREE.Vector3;
    toDir: THREE.Vector3;
    fromDist: number;
    toDist: number;
    start: number;
    dur: number;
  } | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly opts: GlobeOptions,
  ) {
    const tierCfg = getTierConfig(opts.initialTier);
    this.isMobile = tierCfg.tier !== 'desktop';
    this.maxDpr = this.isMobile ? 1.0 : Math.min(tierCfg.maxDpr, 1.5);
    this.shieldIconCap = tierCfg.shieldIconCap;

    const R = GLOBE_RADIUS;
    this.globeRadius = R;
    this.pickSphere = new THREE.Sphere(new THREE.Vector3(), R);
    this.rippleRadius = R + 0.0024 * MAP_SCALE;
    this.shieldIconRadius = R + 0.003 * MAP_SCALE;
    this.quizBeaconRadius = R * 1.04;
    this.rippleCfg = {
      ring: { style: 0, radius: 0.009 * R, dur: 0.17 },
      double: { style: 1, radius: 0.011 * R, dur: 0.2 },
      hex: { style: 2, radius: 0.01 * R, dur: 0.19 },
      shockwave: { style: 3, radius: 0.015 * R, dur: 0.28 },
      spark: { style: 4, radius: 0.013 * R, dur: 0.24 },
      bomb: { style: 3, radius: 0.058 * R, dur: 1.0 },
    };

    const n = opts.land.tileCount;
    this.centers = opts.land.centers;
    this.currentCountryIds = new Uint16Array(n);
    this.tileToChunk = new Uint16Array(n);
    this.tileToLocalIdx = new Uint32Array(n);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      alpha: true,
      powerPreference: tierCfg.tier === 'low-mobile' ? 'low-power' : 'high-performance',
    });
    this.renderer.shadowMap.enabled = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDpr));
    this.renderer.setClearColor(0x000000, 0);
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    container.appendChild(canvas);

    this.camera = new THREE.PerspectiveCamera(38, 1, Math.max(0.005, R * 0.0012), R * 60);
    const start = latLngToVec3(32, 30, R * 2.1) as number[];
    this.camera.position.set(start[0], start[1], start[2]);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.08,
      enablePan: false,
      minDistance: R * 1.035,
      maxDistance: R * 4.2,
      zoomSpeed: 0.85,
      rotateSpeed: 0.5,
      autoRotate: true,
      autoRotateSpeed: 0.22,
    });
    this.controls.addEventListener('start', this.onControlStart);
    this.controls.addEventListener('end', this.onControlEnd);

    const texH = Math.max(1, Math.ceil(n / TEX_W));
    this.colorData = new Float32Array(TEX_W * texH * 4);
    this.animData = new Float32Array(TEX_W * texH * 4);
    this.clusterData = new Float32Array(TEX_W * texH * 4);
    for (let i = 0; i < n; i++) this.animData[i * 4] = -1000;
    this.colorTex = makeTex(this.colorData, texH);
    this.animTex = makeTex(this.animData, texH);
    this.clusterTex = makeTex(this.clusterData, texH);

    this.clusters = new ClusterManager(opts.land, this.centers, opts.land.avgHexRadius);

    const maxAniso = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    const loader = new THREE.TextureLoader();
    const { atlasMeta } = opts.land;
    const flagTex = loader.load(`${import.meta.env.BASE_URL}data/flag-atlas.png`);
    flagTex.minFilter = THREE.LinearMipmapLinearFilter;
    flagTex.magFilter = THREE.LinearFilter;
    flagTex.generateMipmaps = true;
    flagTex.anisotropy = maxAniso;
    flagTex.colorSpace = THREE.NoColorSpace;
    flagTex.wrapS = THREE.ClampToEdgeWrapping;
    flagTex.wrapT = THREE.ClampToEdgeWrapping;

    const earthTex = loader.load(`${import.meta.env.BASE_URL}textures/earth-color.jpg`);
    earthTex.minFilter = THREE.LinearMipmapLinearFilter;
    earthTex.magFilter = THREE.LinearFilter;
    earthTex.generateMipmaps = true;
    earthTex.anisotropy = maxAniso;
    earthTex.colorSpace = THREE.NoColorSpace;
    earthTex.wrapS = THREE.RepeatWrapping;
    earthTex.wrapT = THREE.ClampToEdgeWrapping;

    this.themeCurrent = Object.fromEntries(THEME_COLOR_KEYS.map((k) => [k, new THREE.Vector3()])) as Record<ThemeColorKey, THREE.Vector3>;
    this.themeTarget = Object.fromEntries(THEME_COLOR_KEYS.map((k) => [k, new THREE.Vector3()])) as Record<ThemeColorKey, THREE.Vector3>;
    this.waves = Array.from({ length: S.MAX_WAVES }, () => new THREE.Vector4(0, 0, 0, -1000));

    this.tileMat = new THREE.ShaderMaterial({
      vertexShader: S.TILE_VERT,
      fragmentShader: S.TILE_FRAG,
      uniforms: {
        uColorTex: { value: this.colorTex },
        uAnimTex: { value: this.animTex },
        uClusterTex: { value: this.clusterTex },
        uFlagAtlas: { value: flagTex },
        uEarthTex: { value: earthTex },
        uAtlasSize: { value: new THREE.Vector2(atlasMeta.width, atlasMeta.height) },
        uAtlasCell: { value: new THREE.Vector2(atlasMeta.cellW, atlasMeta.cellH) },
        uAtlasCols: { value: atlasMeta.cols },
        uTexWidth: { value: TEX_W },
        uGlobeRadius: { value: R },
        uTime: { value: 0 },
        uHover: { value: -1 },
        uHoverSmooth: { value: 0 },
        uZoomBlend: { value: 0 },
        uZoomLod: { value: 0 },
        uElevationScale: { value: 1.0 },
        uGapOpacity: { value: 0.85 },
        uAnimEnabled: { value: 1.0 },
        uWaves: { value: this.waves },
        uLightDir: { value: this.lightDir },
        uAtmo: { value: this.themeCurrent.atmosphere },
        uLandTint: { value: this.themeCurrent.land },
        uOceanTint: { value: this.oceanTintCurrent },
      },
    });

    // Partition ~247k tiles into ~48 regional spherical chunks (8 lng x 6 lat) with static matrices
    const baseHexGeo = buildFlatHexGeometry();
    const bucketTiles: number[][] = Array.from({ length: CHUNK_LNG_BINS * CHUNK_LAT_BINS }, () => []);
    for (let i = 0; i < n; i++) {
      const latBin = Math.max(0, Math.min(CHUNK_LAT_BINS - 1, Math.floor((opts.land.lats[i] + 90) / (180 / CHUNK_LAT_BINS))));
      const lngBin = Math.max(0, Math.min(CHUNK_LNG_BINS - 1, Math.floor((opts.land.lngs[i] + 180) / (360 / CHUNK_LNG_BINS))));
      bucketTiles[latBin * CHUNK_LNG_BINS + lngBin].push(i);
    }

    _color.setRGB(1, 1, 1);
    for (let b = 0; b < bucketTiles.length; b++) {
      const list = bucketTiles[b];
      if (list.length === 0) continue;

      const chunkIdx = this.chunks.length;
      const geo = baseHexGeo.clone();
      const tileIds = new Float32Array(list.length);
      for (let k = 0; k < list.length; k++) tileIds[k] = list[k];
      geo.setAttribute('aTileIndex', new THREE.InstancedBufferAttribute(tileIds, 1));

      const mesh = new THREE.InstancedMesh(geo, this.tileMat, list.length);
      mesh.frustumCulled = true;
      mesh.renderOrder = 0;

      // Compute chunk mean direction for back-hemisphere culling + exact bounding sphere
      let sx = 0, sy = 0, sz = 0;
      for (let k = 0; k < list.length; k++) {
        const ti = list[k];
        this.tileToChunk[ti] = chunkIdx;
        this.tileToLocalIdx[ti] = k;

        const o = ti * 3;
        const nx = this.centers[o], ny = this.centers[o + 1], nz = this.centers[o + 2];
        sx += nx; sy += ny; sz += nz;

        const spacing = findNearestNeighbor(opts.land, ti, _vecA);
        const hexR = (spacing * R / Math.sqrt(3)) * 0.985;

        // Deterministic geographic orthonormal tangent basis (east, north, up) -> all flags upright to North Pole
        _vecC.set(nx, ny, nz).normalize(); // up
        _vecD.set(0, 1, 0);
        _vecB.crossVectors(_vecD, _vecC); // east = (0,1,0) x up
        if (_vecB.lengthSq() < 1e-6) _vecB.set(1, 0, 0);
        _vecB.normalize();
        _vecE.crossVectors(_vecC, _vecB).normalize(); // north = up x east

        _vecB.multiplyScalar(hexR);
        _vecE.multiplyScalar(hexR);
        _mat4.makeBasis(_vecB, _vecE, _vecC);
        _mat4.setPosition(_vecC.x * R, _vecC.y * R, _vecC.z * R);
        mesh.setMatrixAt(k, _mat4);
        mesh.setColorAt(k, _color);
      }

      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

      const sl = Math.hypot(sx, sy, sz) || 1;
      const centerDir = new THREE.Vector3(sx / sl, sy / sl, sz / sl);
      let maxAng = 0;
      let maxDistSq = 0;
      const cx = centerDir.x * R, cy = centerDir.y * R, cz = centerDir.z * R;
      for (let k = 0; k < list.length; k++) {
        const o = list[k] * 3;
        const nx = this.centers[o], ny = this.centers[o + 1], nz = this.centers[o + 2];
        const dot = Math.max(-1, Math.min(1, nx * centerDir.x + ny * centerDir.y + nz * centerDir.z));
        const ang = Math.acos(dot);
        if (ang > maxAng) maxAng = ang;
        const dx = nx * R - cx, dy = ny * R - cy, dz = nz * R - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > maxDistSq) maxDistSq = d2;
      }

      const bsRadius = Math.sqrt(maxDistSq) + opts.land.avgHexRadius * R * 2.2;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), bsRadius);
      const backCullDot = -Math.sin(Math.min(Math.PI * 0.48, maxAng)) - 0.1;

      this.scene.add(mesh);
      this.chunks.push({ mesh, centerDir, backCullDot, colorDirty: false });
      this.disposables.push(geo);
    }
    this.disposables.push(baseHexGeo);

    // Clean single-line borders (THREE.LineSegments — reject any antimeridian/pole-to-pole chords)
    const maxSegLen = 2.5 * opts.land.avgHexRadius * R;
    const countryBorderGeo = buildCleanBorderGeometry(opts.land.borderSegments, R + 0.002 * MAP_SCALE, maxSegLen);
    this.countryBorderMat = new THREE.LineBasicMaterial({
      color: 0x0b1120,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    this.countryBorders = new THREE.LineSegments(countryBorderGeo, this.countryBorderMat);
    this.countryBorders.renderOrder = 2;
    this.scene.add(this.countryBorders);

    const provBorderGeo = buildCleanBorderGeometry(opts.land.provinceBorderSegments, R + 0.0018 * MAP_SCALE, maxSegLen);
    this.provinceBorderMat = new THREE.LineBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.provinceBorders = new THREE.LineSegments(provBorderGeo, this.provinceBorderMat);
    this.provinceBorders.visible = false;
    this.provinceBorders.renderOrder = 1;
    this.scene.add(this.provinceBorders);

    // Individual per-tile numbered shield icons (1..99), upright & flat on tangent plane at 65% of hexRadius
    const shieldAtlasTex = buildNumberedShieldAtlas();
    shieldAtlasTex.generateMipmaps = true;
    shieldAtlasTex.minFilter = THREE.LinearMipmapLinearFilter;
    shieldAtlasTex.magFilter = THREE.LinearFilter;
    shieldAtlasTex.anisotropy = maxAniso;
    const shieldGeo = new THREE.PlaneGeometry(1, 1);
    this.shieldAnchors = new Float32Array(this.shieldIconCap * 3);
    this.shieldLevels = new Float32Array(this.shieldIconCap);
    shieldGeo.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(this.shieldAnchors, 3));
    shieldGeo.setAttribute('aLevel', new THREE.InstancedBufferAttribute(this.shieldLevels, 1));
    this.shieldMat = new THREE.ShaderMaterial({
      vertexShader: SHIELD_ICON_VERT,
      fragmentShader: SHIELD_ICON_FRAG,
      uniforms: {
        uShieldAtlas: { value: shieldAtlasTex },
        uBaseSize: { value: opts.land.avgHexRadius * 1.3 * R },
        uCameraDist: { value: R * 2.1 },
        uGlobeRadius: { value: R },
        uCamDir: { value: this.camDir },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.shieldMesh = new THREE.InstancedMesh(shieldGeo, this.shieldMat, this.shieldIconCap);
    this.shieldMesh.frustumCulled = false;
    this.shieldMesh.count = 0;
    this.shieldMesh.renderOrder = 4;
    this.scene.add(this.shieldMesh);

    const oceanGeo = new THREE.SphereGeometry(R, tierCfg.oceanSegsW, tierCfg.oceanSegsH);
    this.oceanMat = new THREE.ShaderMaterial({
      vertexShader: S.OCEAN_VERT,
      fragmentShader: S.OCEAN_FRAG,
      uniforms: {
        uEarthTex: { value: earthTex },
        uDeep: { value: this.themeCurrent.deep },
        uShallow: { value: this.themeCurrent.shallow },
        uGrid: { value: this.themeCurrent.grid },
        uAtmo: { value: this.themeCurrent.atmosphere },
        uLightDir: { value: this.lightDir },
        uOceanTint: { value: this.oceanTintCurrent },
        uTime: { value: 0 },
      },
    });
    this.scene.add(new THREE.Mesh(oceanGeo, this.oceanMat));

    const atmoGeo = new THREE.SphereGeometry(R * 1.18, tierCfg.atmoSegsW, tierCfg.atmoSegsH);
    this.atmoMat = new THREE.ShaderMaterial({
      vertexShader: S.ATMO_VERT,
      fragmentShader: S.ATMO_FRAG,
      uniforms: {
        uAtmo: { value: this.themeCurrent.atmosphere },
        uGlobeRadius: { value: R },
        uThickness: { value: R * 0.18 },
      },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const atmo = new THREE.Mesh(atmoGeo, this.atmoMat);
    atmo.renderOrder = 1;
    this.scene.add(atmo);

    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(tierCfg.starCount * 3);
    for (let i = 0; i < tierCfg.starCount; i++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = R * (26 + Math.random() * 18);
      const s = Math.sqrt(1 - u * u);
      sp.set([s * Math.cos(th) * r, u * r, s * Math.sin(th) * r], i * 3);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const starMat = new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, color: 0xaec2e6, transparent: true, opacity: 0.42, depthWrite: false });
    this.scene.add(new THREE.Points(starGeo, starMat));

    const rippleGeo = new THREE.PlaneGeometry(1, 1);
    const rippleBase = new THREE.ShaderMaterial({
      vertexShader: S.RIPPLE_VERT,
      fragmentShader: S.RIPPLE_FRAG,
      uniforms: { uProgress: { value: 0 }, uColor: { value: new THREE.Vector3(1, 1, 1) }, uStyle: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < tierCfg.maxRipples; i++) {
      const mat = rippleBase.clone();
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.ripples.push({ mesh, mat, start: 0, dur: 1, active: false });
      this.disposables.push(mat);
    }

    this.disposables.push(
      this.tileMat,
      countryBorderGeo, this.countryBorderMat,
      provBorderGeo, this.provinceBorderMat,
      shieldGeo, this.shieldMat, shieldAtlasTex,
      oceanGeo, this.oceanMat, atmoGeo, this.atmoMat,
      starGeo, starMat, rippleGeo, rippleBase,
      flagTex, earthTex, this.colorTex, this.animTex, this.clusterTex,
    );

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }

  getAimDir(): [number, number, number] | null { return this.aimDir; }

  applySnapshot(countryIdOfTile: (tileIndex: number) => number): void {
    const n = this.opts.land.tileCount;
    this.pendingClusters.length = 0;
    for (let i = 0; i < n; i++) {
      const cid = countryIdOfTile(i);
      this.currentCountryIds[i] = cid;
      this.writeColor(i, cid);
      this.animData[i * 4] = -1000;
      this.animData[i * 4 + 1] = 0;
    }
    this.clusters.rebuildAll((i) => this.currentCountryIds[i], this.clusterData);
    this.texDirty = true;
    this.clusterDirty = true;
  }

  refreshCountryAppearance(countryId: number): void {
    const n = this.opts.land.tileCount;
    for (let i = 0; i < n; i++) {
      if (this.currentCountryIds[i] === countryId) this.writeColor(i, countryId);
    }
    this.texDirty = true;
  }

  applyClaims(events: ClaimEvent[]): void {
    const t = this.now();
    for (let k = 0; k < events.length; k++) {
      const ev = events[k];
      const i = ev.tileIndex;
      const prevCid = this.currentCountryIds[i];
      const nextCid = ev.countryId;
      this.currentCountryIds[i] = nextCid;
      this.writeColor(i, nextCid);
      this.animData[i * 4] = t;
      this.animData[i * 4 + 1] = ev.source === 'player' ? 1.0 : 0.45;
      if (prevCid !== nextCid) this.pendingClusters.push({ idx: i, prev: prevCid, next: nextCid });
    }
    this.texDirty = true;
  }

  syncShields(shields: Uint8Array): void {
    const n = Math.min(this.opts.land.tileCount, shields.length);
    const candidates: { idx: number; level: number }[] = [];
    for (let i = 0; i < n; i++) {
      const s = shields[i];
      this.animData[i * 4 + 2] = s;
      if (s > 0) candidates.push({ idx: i, level: Math.min(99, s) });
    }
    this.texDirty = true;

    if (candidates.length > this.shieldIconCap) {
      candidates.sort((a, b) => b.level - a.level);
      candidates.length = this.shieldIconCap;
    }

    const count = candidates.length;
    const c = this.centers;
    const sr = this.shieldIconRadius;
    for (let i = 0; i < count; i++) {
      const { idx, level } = candidates[i];
      const o = idx * 3;
      this.shieldAnchors[i * 3] = c[o] * sr;
      this.shieldAnchors[i * 3 + 1] = c[o + 1] * sr;
      this.shieldAnchors[i * 3 + 2] = c[o + 2] * sr;
      this.shieldLevels[i] = level;
      this.shieldMesh.setMatrixAt(i, _identity);
    }
    this.shieldMesh.count = count;
    (this.shieldMesh.geometry.getAttribute('aAnchor') as THREE.InstancedBufferAttribute).needsUpdate = true;
    (this.shieldMesh.geometry.getAttribute('aLevel') as THREE.InstancedBufferAttribute).needsUpdate = true;
    this.shieldMesh.instanceMatrix.needsUpdate = true;
  }

  setQuizBeacon(target: { lat: number; lng: number; label: string } | null): void {
    if (this.quizSprite) {
      this.scene.remove(this.quizSprite);
      this.quizSprite.material.map?.dispose();
      this.quizSprite.material.dispose();
      this.quizSprite = null;
      this.quizBaseDir = null;
    }
    if (!target) return;
    const tex = buildQuizSignTexture(target.label);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    const dir = latLngToVec3(target.lat, target.lng, 1) as number[];
    this.quizBaseDir = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
    sprite.position.copy(this.quizBaseDir).multiplyScalar(this.quizBeaconRadius);
    sprite.scale.set(0.24 * this.globeRadius, 0.09 * this.globeRadius, 1);
    sprite.renderOrder = 10;
    this.scene.add(sprite);
    this.quizSprite = sprite;
  }

  setPreviewTiles(tiles: number[], mode: 0 | 1 | 2 | 3): void {
    for (const old of this.previewedTiles) {
      if (old >= 0 && old < this.opts.land.tileCount) this.animData[old * 4 + 3] = 0;
    }
    this.previewedTiles = tiles;
    if (mode > 0) {
      for (const idx of tiles) {
        if (idx >= 0 && idx < this.opts.land.tileCount) this.animData[idx * 4 + 3] = mode;
      }
    }
    this.texDirty = true;
  }

  spawnRipple(tileIndex: number, color: RGB, style: RippleStyle | 'bomb' | 'spark'): void {
    if (!this.animationsEnabled && style !== 'bomb') return;
    const cfg = this.rippleCfg[style] ?? this.rippleCfg.ring;
    const t = this.now();
    const r = this.ripples.find((x) => !x.active) ?? this.ripples.reduce((a, b) => (a.start < b.start ? a : b));
    const c = this.centers;
    _vecA.set(c[tileIndex * 3], c[tileIndex * 3 + 1], c[tileIndex * 3 + 2]);
    r.mesh.position.copy(_vecA).multiplyScalar(this.rippleRadius);
    r.mesh.quaternion.setFromUnitVectors(Z_AXIS, _vecA);
    _quat.setFromAxisAngle(_vecA, Math.random() * Math.PI);
    r.mesh.quaternion.premultiply(_quat);
    r.mesh.scale.setScalar(cfg.radius * 2);
    r.mat.uniforms.uColor.value.set(color[0], color[1], color[2]);
    r.mat.uniforms.uStyle.value = cfg.style;
    r.mat.uniforms.uProgress.value = 0;
    r.mesh.visible = true;
    r.start = t;
    r.dur = cfg.dur;
    r.active = true;

    if (style === 'bomb') {
      this.waves[this.waveCursor].set(_vecA.x, _vecA.y, _vecA.z, t);
      this.waveCursor = (this.waveCursor + 1) % this.waves.length;
    }
  }

  spawnSpark(tileIndex: number): void { this.spawnRipple(tileIndex, [0.3, 0.88, 1.0], 'spark'); }

  spawnBombShockwave(tileIndex: number, color: RGB): void {
    this.spawnRipple(tileIndex, color, 'bomb');
    if (this.animationsEnabled) {
      this.shake = { start: this.now(), dur: 0.25, intensity: 0.012 * this.globeRadius };
    }
  }

  setTheme(theme: GlobeTheme): void {
    for (const k of THEME_COLOR_KEYS) {
      this.themeTarget[k].set(...theme[k]);
      if (!this.themeReady) this.themeCurrent[k].copy(this.themeTarget[k]);
    }
    this.oceanTintTarget = theme.oceanTint;
    if (!this.themeReady) this.oceanTintCurrent = theme.oceanTint;
    this.themeReady = true;
    this.applyBorderColors();
  }

  private applyBorderColors(): void {
    const o = this.themeCurrent.borderOuter;
    const p = this.themeCurrent.borderProvince;
    this.countryBorderMat.color.setRGB(o.x, o.y, o.z);
    this.provinceBorderMat.color.setRGB(p.x, p.y, p.z);
  }

  setBordersVisible(visible: boolean): void {
    this.bordersEnabled = visible;
    this.countryBorders.visible = visible;
    if (!visible) this.provinceBorders.visible = false;
  }

  setInteractive(enabled: boolean): void {
    this.interactive = enabled;
    if (!enabled) { this.setHover(-1); this.controls.autoRotate = true; }
  }

  applySettings(s: Settings): void {
    const capped = this.isMobile ? 1.0 : Math.min(s.maxDpr, 1.5);
    if (this.maxDpr !== capped) {
      this.maxDpr = capped;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, capped));
      this.resize();
    }
    this.animationsEnabled = s.animationsEnabled && !s.reducedMotion;
    this.reducedMotion = s.reducedMotion;
    this.unificationMode = s.flagUnificationMode;
    this.tileMat.uniforms.uElevationScale.value = s.elevationDepth;
    this.tileMat.uniforms.uGapOpacity.value = s.gapOpacity;
    this.tileMat.uniforms.uAnimEnabled.value = this.animationsEnabled ? 1.0 : 0.0;
    this.controls.enableDamping = !s.reducedMotion;
  }

  flyTo(lat: number, lng: number, distance = this.globeRadius * 1.8): void {
    const target = latLngToVec3(lat, lng, 1) as number[];
    const fromDir = this.camera.position.clone().normalize();
    const toDir = new THREE.Vector3(target[0], target[1], target[2]).normalize();
    const clamped = THREE.MathUtils.clamp(distance, this.controls.minDistance, this.controls.maxDistance);
    this.controls.autoRotate = false;
    clearTimeout(this.idleTimer);
    if (this.reducedMotion) { this.camera.position.copy(toDir).multiplyScalar(clamped); return; }
    this.flyAnim = { fromDir, toDir, fromDist: this.camera.position.length(), toDist: clamped, start: this.now(), dur: 0.78 };
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.idleTimer);
    this.resizeObserver.disconnect();
    this.setQuizBeacon(null);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.controls.removeEventListener('start', this.onControlStart);
    this.controls.removeEventListener('end', this.onControlEnd);
    this.controls.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }

  private onVisibilityChange = (): void => {
    this.hidden = document.hidden;
    if (!this.hidden) this.lastFrame = performance.now();
  };

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    if (this.hidden) return;

    const nowMs = performance.now();
    const dt = Math.min((nowMs - this.lastFrame) / 1000, 0.1);
    this.lastFrame = nowMs;
    const t = this.now();
    const R = this.globeRadius;

    this.fpsFrames++;
    if (nowMs - this.fpsLastReport >= 500) {
      const fps = Math.round((this.fpsFrames * 1000) / (nowMs - this.fpsLastReport));
      this.fpsFrames = 0;
      this.fpsLastReport = nowMs;
      this.opts.onFps?.(fps);
    }

    if (this.flyAnim) {
      const a = this.flyAnim;
      const p = Math.min((t - a.start) / a.dur, 1);
      const ease = 1 - Math.pow(1 - p, 3);
      slerpUnitInto(a.fromDir, a.toDir, ease, _vecA);
      this.camera.position.copy(_vecA).multiplyScalar(THREE.MathUtils.lerp(a.fromDist, a.toDist, ease));
      if (p >= 1) this.flyAnim = null;
    }

    const dist = this.camera.position.length();
    // Dynamic depth planes restore full z-buffer precision when zoomed out without close-zoom clipping
    if (Math.abs(dist - this.lastCamDist) > 1e-4) {
      this.lastCamDist = dist;
      const altitude = Math.max(0.02, dist - R);
      this.camera.near = Math.max(0.01, altitude * 0.15);
      this.camera.far = dist + R * 2.5;
      this.camera.updateProjectionMatrix();
    }
    this.controls.rotateSpeed = THREE.MathUtils.clamp(((dist - R) / R) * 0.24, 0.008, 0.65);
    this.controls.update(dt);
    this.camDir.copy(this.camera.position).normalize();
    this.shieldMat.uniforms.uCameraDist.value = dist;

    // Back-hemisphere spherical chunk culling (GPU renders only ~15-25% facing tiles)
    for (let k = 0; k < this.chunks.length; k++) {
      const ch = this.chunks[k];
      ch.mesh.visible = ch.centerDir.dot(this.camDir) > ch.backCullDot;
      if (ch.colorDirty && ch.mesh.instanceColor) {
        ch.mesh.instanceColor.needsUpdate = true;
        ch.colorDirty = false;
      }
    }

    if (nowMs - this.lastZoomReport > 120) {
      this.lastZoomReport = nowMs;
      this.opts.onZoom?.(dist);
    }

    const shakeDt = t - this.shake.start;
    if (shakeDt >= 0 && shakeDt < this.shake.dur) {
      const amp = this.shake.intensity * Math.pow(1 - shakeDt / this.shake.dur, 2);
      this.camera.position.x += (Math.random() * 2 - 1) * amp;
      this.camera.position.y += (Math.random() * 2 - 1) * amp;
      this.camera.position.z += (Math.random() * 2 - 1) * amp;
    }

    if (this.quizSprite && this.quizBaseDir) {
      const facing = this.quizBaseDir.dot(this.camDir);
      this.quizSprite.visible = facing > -0.15;
      if (this.quizSprite.visible) {
        const bob = Math.sin(t * 3.4) * 0.008 * R;
        const pulse = 1 + Math.sin(t * 5.0) * 0.06;
        const sc = Math.max(0.55, Math.min(1.5, dist / (R * 1.9))) * pulse;
        this.quizSprite.position.copy(this.quizBaseDir).multiplyScalar(this.quizBeaconRadius + bob);
        this.quizSprite.scale.set(0.24 * R * sc, 0.09 * R * sc, 1);
      }
    }

    this.hoverSmooth += ((this.hoverIndex >= 0 ? 1 : 0) - this.hoverSmooth) * (1 - Math.exp(-dt * 45));
    this.tileMat.uniforms.uHoverSmooth.value = this.hoverSmooth;

    let zoomBlend = 0;
    if (this.unificationMode === 'unified') zoomBlend = 1;
    else if (this.unificationMode === 'per-tile') zoomBlend = 0;
    else zoomBlend = THREE.MathUtils.smoothstep(dist, R * 1.28, R * 1.95);
    this.tileMat.uniforms.uZoomBlend.value = zoomBlend;
    this.tileMat.uniforms.uZoomLod.value = THREE.MathUtils.smoothstep(dist, R * 1.55, R * 2.35);

    if (this.bordersEnabled) {
      const provOp = (1.0 - THREE.MathUtils.smoothstep(dist, R * 1.18, R * 1.7)) * 0.42;
      this.provinceBorderMat.opacity = provOp;
      this.provinceBorders.visible = provOp > 0.01;
    }

    this.lightDir.copy(LIGHT_VIEW).applyQuaternion(this.camera.quaternion);

    if (this.interactive && this.pointerPos && !(this.down && this.dragged) && !this.hadMultiTouch) {
      this.setHover(this.pick(this.pointerPos.x, this.pointerPos.y));
    }

    if (this.pendingClusters.length > 0) {
      const getOwner = (i: number) => this.currentCountryIds[i];
      for (let k = 0; k < this.pendingClusters.length; k++) {
        const ch = this.pendingClusters[k];
        if (this.clusters.updateTile(ch.idx, ch.prev, ch.next, getOwner, this.clusterData)) {
          this.clusterDirty = true;
        }
      }
      this.pendingClusters.length = 0;
    }

    if (this.texDirty) {
      this.colorTex.needsUpdate = true;
      this.animTex.needsUpdate = true;
      this.texDirty = false;
    }
    if (this.clusterDirty) {
      this.clusterTex.needsUpdate = true;
      this.clusterDirty = false;
    }

    if (this.themeReady) {
      const k = 1 - Math.exp(-dt * 4.0);
      for (const key of THEME_COLOR_KEYS) this.themeCurrent[key].lerp(this.themeTarget[key], k);
      this.oceanTintCurrent += (this.oceanTintTarget - this.oceanTintCurrent) * k;
      this.tileMat.uniforms.uOceanTint.value = this.oceanTintCurrent;
      this.oceanMat.uniforms.uOceanTint.value = this.oceanTintCurrent;
      this.applyBorderColors();
    }

    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) continue;
      const p = (t - r.start) / r.dur;
      if (p >= 1) { r.active = false; r.mesh.visible = false; }
      else r.mat.uniforms.uProgress.value = p;
    }

    this.tileMat.uniforms.uTime.value = t;
    this.oceanMat.uniforms.uTime.value = t;
    this.renderer.render(this.scene, this.camera);
  };

  private pickQuizSprite(clientX: number, clientY: number): boolean {
    if (!this.quizSprite || !this.quizSprite.visible) return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.raycaster.intersectObject(this.quizSprite, false).length > 0;
  }

  /** O(1) analytical sphere intersection + spatial hash hex lookup. */
  private pick(clientX: number, clientY: number): number {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (!this.raycaster.ray.intersectSphere(this.pickSphere, this.hit)) return -1;
    _vecA.copy(this.hit).normalize();
    if (this.lastHoverVec.lengthSq() > 0.5) {
      _vecB.copy(_vecA).sub(this.lastHoverVec);
      if (_vecB.lengthSq() > 1e-6) {
        _vecB.normalize();
        this.aimDir = [_vecB.x, _vecB.y, _vecB.z];
      }
    }
    this.lastHoverVec.copy(_vecA);
    const [lat, lng] = vec3ToLatLng(this.hit.x, this.hit.y, this.hit.z);
    return pickTileAt(this.opts.land, lat, lng);
  }

  private setHover(i: number): void {
    if (i === this.hoverIndex) return;
    this.hoverIndex = i;
    this.tileMat.uniforms.uHover.value = i;
    if (!this.down) this.renderer.domElement.style.cursor = i >= 0 ? 'pointer' : 'grab';
    this.opts.onHover(i);
  }

  private onContextMenu = (e: MouseEvent): void => {
    if (this.opts.onRightClick) { e.preventDefault(); this.opts.onRightClick(); }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button === 2) return;
    this.activePointers.add(e.pointerId);
    if (this.activePointers.size >= 2) {
      // Pinch-to-zoom immediately cancels any pending tile tap
      this.hadMultiTouch = true;
      this.dragged = true;
      this.down = null;
      return;
    }
    this.hadMultiTouch = false;
    this.down = { x: e.clientX, y: e.clientY, id: e.pointerId };
    this.dragged = false;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') this.pointerPos = { x: e.clientX, y: e.clientY };
    const d = this.down;
    if (d && e.pointerId === d.id && !this.dragged && Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP_PX) {
      this.dragged = true;
      this.down = null;
      this.renderer.domElement.style.cursor = 'grabbing';
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    const d = this.down;
    if (d && e.pointerId === d.id) {
      this.down = null;
      if (this.interactive && !this.dragged && !this.hadMultiTouch && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= TAP_SLOP_PX) {
        if (this.pickQuizSprite(e.clientX, e.clientY)) {
          this.opts.onQuizBeaconClick?.();
        } else {
          const i = this.pick(e.clientX, e.clientY);
          if (i >= 0) this.opts.onTap(i);
        }
      }
      this.renderer.domElement.style.cursor = this.hoverIndex >= 0 ? 'pointer' : 'grab';
    }
    if (this.activePointers.size === 0) {
      this.dragged = false;
      this.hadMultiTouch = false;
    }
  };

  private onPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.down?.id === e.pointerId) this.down = null;
    if (this.activePointers.size === 0) {
      this.dragged = false;
      this.hadMultiTouch = false;
    }
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    this.pointerPos = null;
    this.setHover(-1);
  };

  private onControlStart = (): void => {
    this.flyAnim = null;
    this.controls.autoRotate = false;
    clearTimeout(this.idleTimer);
  };

  private onControlEnd = (): void => {
    clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => { if (!this.interactive) this.controls.autoRotate = true; }, AUTO_ROTATE_RESUME_MS);
  };

  private now(): number { return (performance.now() - this.t0) / 1000; }

  private writeColor(i: number, countryId: number): void {
    const o = i * 4;
    const ch = this.chunks[this.tileToChunk[i]];
    if (countryId > 0) {
      const app = this.opts.countryAppearance(countryId);
      this.colorData[o] = app.rgb[0];
      this.colorData[o + 1] = app.rgb[1];
      this.colorData[o + 2] = app.rgb[2];
      this.colorData[o + 3] = app.atlasIndex + 1;
      if (ch) {
        _color.setRGB(app.rgb[0], app.rgb[1], app.rgb[2]);
        ch.mesh.setColorAt(this.tileToLocalIdx[i], _color);
        ch.colorDirty = true;
      }
    } else {
      this.colorData[o + 3] = 0;
      if (ch) {
        _color.setRGB(1, 1, 1);
        ch.mesh.setColorAt(this.tileToLocalIdx[i], _color);
        ch.colorDirty = true;
      }
    }
  }

  private resize(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 52 : 38;
    this.camera.updateProjectionMatrix();
  }
}

function buildCleanBorderGeometry(segs: Float32Array, radius: number, maxSegLen: number): THREE.BufferGeometry {
  const valid: number[] = [];
  const p1 = [0, 0, 0];
  const p2 = [0, 0, 0];
  const maxD2 = maxSegLen * maxSegLen;
  for (let i = 0; i < segs.length; i += 4) {
    latLngToVec3(segs[i], segs[i + 1], radius, p1);
    latLngToVec3(segs[i + 2], segs[i + 3], radius, p2);
    const dx = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    const dz = p2[2] - p1[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    // Reject antimeridian (+/-180) wrap-around edges, pole-to-pole chords, and degenerate lines
    if (d2 > maxD2 || d2 < 1e-12) continue;
    valid.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
  }
  const pos = new Float32Array(valid);
  const emittedVertices = pos.length / 3;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setDrawRange(0, emittedVertices);
  return geo;
}

function slerpUnitInto(a: THREE.Vector3, b: THREE.Vector3, t: number, out: THREE.Vector3): THREE.Vector3 {
  const dot = THREE.MathUtils.clamp(a.dot(b), -1, 1);
  const theta = Math.acos(dot);
  if (theta < 1e-4) return out.copy(a).lerp(b, t).normalize();
  const s = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / s;
  const wb = Math.sin(t * theta) / s;
  return out.set(a.x * wa + b.x * wb, a.y * wa + b.y * wb, a.z * wa + b.z * wb);
}

function makeTex(data: Float32Array, height: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, TEX_W, height, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
