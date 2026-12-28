import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { latLngToCell } from 'h3-js';
import type { RGB } from '../lib/color';
import { ClusterManager } from '../game/ClusterManager';
import type { RippleStyle } from '../game/cosmetics';
import { getTierConfig, type DeviceTier } from '../game/deviceDetect';
import type { Settings } from '../game/settings';
import type { ClaimEvent, LandData } from '../game/types';
import { buildHexGeometry } from './hexGeometry';
import { GLOBE_RADIUS, latLngToVec3, vec3ToLatLng } from './geo';
import * as S from './shaders';

export interface GlobeTheme {
  atmosphere: RGB;
  deep: RGB;
  shallow: RGB;
  grid: RGB;
  land: RGB;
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
const PICK_RADIUS = GLOBE_RADIUS * 1.0018;
const TAP_SLOP_PX = 6;
const RIPPLE_RADIUS = GLOBE_RADIUS * 1.0034;
const COUNTRY_BORDER_RADIUS = GLOBE_RADIUS * 1.0028;
const PROVINCE_BORDER_RADIUS = GLOBE_RADIUS * 1.0024;
const SHIELD_ICON_RADIUS = GLOBE_RADIUS * 1.008;
const QUIZ_BEACON_RADIUS = GLOBE_RADIUS * 1.045;
const AUTO_ROTATE_RESUME_MS = 9000;
const LIGHT_VIEW = new THREE.Vector3(-0.42, 0.58, 0.69).normalize();
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const RIPPLE_CFG: Record<RippleStyle | 'bomb' | 'spark', { style: number; radius: number; dur: number }> = {
  ring: { style: 0, radius: 0.015 * GLOBE_RADIUS, dur: 0.17 },
  double: { style: 1, radius: 0.018 * GLOBE_RADIUS, dur: 0.2 },
  hex: { style: 2, radius: 0.017 * GLOBE_RADIUS, dur: 0.19 },
  shockwave: { style: 3, radius: 0.024 * GLOBE_RADIUS, dur: 0.28 },
  spark: { style: 4, radius: 0.02 * GLOBE_RADIUS, dur: 0.24 },
  bomb: { style: 3, radius: 0.088 * GLOBE_RADIUS, dur: 1.0 },
};

type ThemeKey = keyof GlobeTheme;
const THEME_KEYS: ThemeKey[] = ['atmosphere', 'deep', 'shallow', 'grid', 'land'];

interface Ripple {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  start: number;
  dur: number;
  active: boolean;
}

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
  float horizonFade = smoothstep(0.08, 0.28, facing);
  // Smoothly fade distant shield badges out at full-globe zoom so the planet stays uncluttered.
  float zoomFade = 1.0 - smoothstep(uGlobeRadius * 2.05, uGlobeRadius * 3.0, uCameraDist);
  vVis = horizonFade * zoomFade;
  float camDist = length(cameraPosition - aAnchor);
  float zoomScale = clamp((camDist - uGlobeRadius * 0.1) / (uGlobeRadius * 1.2), 0.45, 1.15);
  float size = uBaseSize * zoomScale * step(0.5, aLevel) * step(0.02, vVis);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 worldPos = aAnchor + (right * position.x + up * position.y) * size;
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

const SHIELD_ICON_FRAG = /* glsl */ `
uniform sampler2D uShieldAtlas;
varying vec2 vUv;
varying float vLevel;
varying float vVis;

void main() {
  if (vLevel < 0.5 || vVis < 0.05) discard;
  float idx = clamp(floor(vLevel + 0.5) - 1.0, 0.0, 7.0);
  vec2 atlasUv = vec2((idx + vUv.x) / 8.0, vUv.y);
  vec4 tex = texture2D(uShieldAtlas, atlasUv);
  if (tex.a < 0.12) discard;
  gl_FragColor = vec4(tex.rgb, tex.a * vVis);
}
`;

/** Builds a crisp 8-slot (1024x128) offscreen sprite atlas of illustrated metallic shields numbered 1..8. */
function buildNumberedShieldAtlas(): THREE.CanvasTexture {
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  for (let i = 0; i < 8; i++) {
    const level = i + 1;
    const cx = i * 128 + 64;
    const cy = 64;

    ctx.save();
    ctx.translate(cx, cy);

    // Outer glow aura scaled by shield level
    const aura = ctx.createRadialGradient(0, 0, 14, 0, 0, 56);
    if (level >= 6) {
      aura.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
      aura.addColorStop(1, 'rgba(251, 191, 36, 0)');
    } else {
      aura.addColorStop(0, 'rgba(56, 189, 248, 0.52)');
      aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
    }
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();

    // Illustrated kite shield silhouette
    const traceShield = (s: number) => {
      ctx.beginPath();
      ctx.moveTo(0, -48 * s);
      ctx.lineTo(39 * s, -34 * s);
      ctx.lineTo(36 * s, 8 * s);
      ctx.quadraticCurveTo(28 * s, 35 * s, 0, 50 * s);
      ctx.quadraticCurveTo(-28 * s, 35 * s, -36 * s, 8 * s);
      ctx.lineTo(-39 * s, -34 * s);
      ctx.closePath();
    };

    // Dark drop border
    traceShield(1.06);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.fill();

    // Metallic gradient fill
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

    // Inner bevel trim
    traceShield(0.84);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Center highlight sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(29, -29);
    ctx.lineTo(0, 12);
    ctx.closePath();
    ctx.fill();

    // Bold numeric badge sized for crisp readability at compact province scale.
    ctx.font = '900 58px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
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

  // Glowing halo
  const glow = ctx.createRadialGradient(256, 78, 24, 256, 78, 210);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Pointer triangle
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

  // Main banner pill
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

  // Illustrated quiz medal icon on left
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

  // Bold "NEW QUIZ" text
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 46px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('NEW QUIZ', 156, 70);

  // Province subtitle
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
 * 2.5x-scale WebGL globe renderer:
 * - Single merged H3 res-4 hex mesh (1 draw call) with Kurdistan + 41 formable banners
 * - Exact hex-edge Country & zoom-only Province borders
 * - Single-draw-call instanced numbered shield picture icons (1..8)
 * - Animated clickable 3D "NEW QUIZ" sign above active quiz provinces
 * - Device-tier auto optimization (`low-mobile`, `mid-mobile`, `desktop`)
 */
export class GlobeRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly tileMat: THREE.ShaderMaterial;
  private readonly oceanMat: THREE.ShaderMaterial;
  private readonly atmoMat: THREE.ShaderMaterial;
  private readonly countryBorders: THREE.LineSegments;
  private readonly provinceBorders: THREE.LineSegments;
  private readonly provinceBorderMat: THREE.ShaderMaterial;
  private readonly shieldMesh: THREE.InstancedMesh;
  private readonly shieldMat: THREE.ShaderMaterial;
  private readonly shieldAnchors: Float32Array;
  private readonly shieldLevels: Float32Array;
  private readonly shieldIconCap: number;
  private readonly provTileLists: number[][];
  private quizSprite: THREE.Sprite | null = null;
  private quizBaseDir: THREE.Vector3 | null = null;
  private readonly colorData: Float32Array;
  private readonly animData: Float32Array;
  private readonly clusterData: Float32Array;
  private readonly colorTex: THREE.DataTexture;
  private readonly animTex: THREE.DataTexture;
  private readonly centerTex: THREE.DataTexture;
  private readonly clusterTex: THREE.DataTexture;
  readonly centers: Float32Array;
  private readonly clusters: ClusterManager;
  private readonly currentCountryIds: Uint16Array;
  private readonly pendingClusters: { idx: number; prev: number; next: number }[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly pickSphere = new THREE.Sphere(new THREE.Vector3(), PICK_RADIUS);
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();
  private readonly lightDir = new THREE.Vector3();
  private readonly camDir = new THREE.Vector3();
  private readonly ripples: Ripple[] = [];
  private readonly waves: THREE.Vector4[];
  private readonly themeCurrent: Record<ThemeKey, THREE.Vector3>;
  private readonly themeTarget: Record<ThemeKey, THREE.Vector3>;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly resizeObserver: ResizeObserver;
  private readonly t0 = performance.now();
  private lastFrame = performance.now();
  private fpsFrames = 0;
  private fpsLastReport = performance.now();
  private lastZoomReport = 0;
  private bordersEnabled = true;
  private themeReady = false;
  private waveCursor = 0;
  private texDirty = false;
  private clusterDirty = false;
  private raf = 0;
  private hoverIndex = -1;
  private hoverSmooth = 0;
  private lastHoverVec = new THREE.Vector3();
  private aimDir: [number, number, number] | null = null;
  private previewedTiles: number[] = [];
  private interactive = true;
  private animationsEnabled = true;
  private reducedMotion = false;
  private unificationMode: Settings['flagUnificationMode'] = 'auto';
  private maxDpr = 2;
  private pointerPos: { x: number; y: number } | null = null;
  private down: { x: number; y: number; id: number } | null = null;
  private dragged = false;
  private readonly activePointers = new Set<number>();
  private idleTimer: number | undefined;
  private shake = { start: -10, dur: 0.28, intensity: 0 };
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
    this.maxDpr = tierCfg.maxDpr;
    this.shieldIconCap = tierCfg.shieldIconCap;

    const n = opts.land.cells.length;
    this.currentCountryIds = new Uint16Array(n);

    // Precompute province tile lists for fast shield icon aggregation.
    this.provTileLists = Array.from({ length: opts.land.provinces.length }, () => []);
    for (let i = 0; i < n; i++) {
      const pi = opts.land.provinceIndices[i];
      if (pi < this.provTileLists.length) this.provTileLists[pi].push(i);
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: tierCfg.antialias,
      alpha: true,
      powerPreference: tierCfg.tier === 'low-mobile' ? 'low-power' : 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDpr));
    this.renderer.setClearColor(0x000000, 0);
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    container.appendChild(canvas);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.01, 600);
    const start = latLngToVec3(32, 30, GLOBE_RADIUS * 2.15) as number[];
    this.camera.position.set(start[0], start[1], start[2]);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.075,
      enablePan: false,
      minDistance: GLOBE_RADIUS * 1.015,
      maxDistance: GLOBE_RADIUS * 4.6,
      zoomSpeed: 0.9,
      rotateSpeed: 0.5,
      autoRotate: true,
      autoRotateSpeed: 0.25,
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

    const hex = buildHexGeometry(opts.land.cells);
    this.centers = hex.centers;
    this.clusters = new ClusterManager(opts.land, this.centers, hex.avgRadius);

    const centerData = new Float32Array(TEX_W * texH * 4);
    for (let i = 0; i < n; i++) centerData.set(hex.centers.subarray(i * 3, i * 3 + 3), i * 4);
    this.centerTex = makeTex(centerData, texH);

    const loader = new THREE.TextureLoader();
    const { atlasMeta } = opts.land;
    const flagTex = loader.load(`${import.meta.env.BASE_URL}data/flag-atlas.png`);
    flagTex.minFilter = THREE.LinearMipmapLinearFilter;
    flagTex.magFilter = THREE.LinearFilter;
    flagTex.generateMipmaps = true;
    flagTex.anisotropy = tierCfg.tier === 'low-mobile' ? 1 : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    flagTex.colorSpace = THREE.NoColorSpace;
    flagTex.wrapS = THREE.ClampToEdgeWrapping;
    flagTex.wrapT = THREE.ClampToEdgeWrapping;

    const earthTex = loader.load(`${import.meta.env.BASE_URL}textures/earth-color.jpg`);
    earthTex.minFilter = THREE.LinearMipmapLinearFilter;
    earthTex.magFilter = THREE.LinearFilter;
    earthTex.generateMipmaps = true;
    earthTex.anisotropy = tierCfg.tier === 'low-mobile' ? 1 : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    earthTex.colorSpace = THREE.NoColorSpace;
    earthTex.wrapS = THREE.RepeatWrapping;
    earthTex.wrapT = THREE.ClampToEdgeWrapping;

    this.themeCurrent = Object.fromEntries(THEME_KEYS.map((k) => [k, new THREE.Vector3()])) as Record<ThemeKey, THREE.Vector3>;
    this.themeTarget = Object.fromEntries(THEME_KEYS.map((k) => [k, new THREE.Vector3()])) as Record<ThemeKey, THREE.Vector3>;
    this.waves = Array.from({ length: S.MAX_WAVES }, () => new THREE.Vector4(0, 0, 0, -1000));

    this.tileMat = new THREE.ShaderMaterial({
      vertexShader: S.TILE_VERT,
      fragmentShader: S.TILE_FRAG,
      uniforms: {
        uColorTex: { value: this.colorTex },
        uAnimTex: { value: this.animTex },
        uCenterTex: { value: this.centerTex },
        uClusterTex: { value: this.clusterTex },
        uFlagAtlas: { value: flagTex },
        uEarthTex: { value: earthTex },
        uAtlasSize: { value: new THREE.Vector2(atlasMeta.width, atlasMeta.height) },
        uAtlasCell: { value: new THREE.Vector2(atlasMeta.cellW, atlasMeta.cellH) },
        uAtlasCols: { value: atlasMeta.cols },
        uTexWidth: { value: TEX_W },
        uGlobeRadius: { value: GLOBE_RADIUS },
        uTime: { value: 0 },
        uHover: { value: -1 },
        uHoverSmooth: { value: 0 },
        uZoomBlend: { value: 0 },
        uElevationScale: { value: 1.0 },
        uGapOpacity: { value: 0.85 },
        uAnimEnabled: { value: 1.0 },
        uWaves: { value: this.waves },
        uLightDir: { value: this.lightDir },
        uAtmo: { value: this.themeCurrent.atmosphere },
      },
    });
    const tiles = new THREE.Mesh(hex.geometry, this.tileMat);
    tiles.frustumCulled = false;
    this.scene.add(tiles);

    // 100% hex-aligned Country Borders (1 draw call).
    const countryBorderGeo = buildBorderGeometry(opts.land.borderSegments, COUNTRY_BORDER_RADIUS);
    const countryBorderMat = new THREE.ShaderMaterial({
      vertexShader: S.BORDER_VERT,
      fragmentShader: S.BORDER_FRAG,
      uniforms: { uColor: { value: new THREE.Color(0xf1f5f9) }, uOpacity: { value: 0.54 } },
      transparent: true,
      depthWrite: false,
    });
    this.countryBorders = new THREE.LineSegments(countryBorderGeo, countryBorderMat);
    this.countryBorders.renderOrder = 2;
    this.scene.add(this.countryBorders);

    // 100% hex-aligned Province Borders (1 draw call, zoom-only smoothstep fade).
    const provBorderGeo = buildBorderGeometry(opts.land.provinceBorderSegments, PROVINCE_BORDER_RADIUS);
    this.provinceBorderMat = new THREE.ShaderMaterial({
      vertexShader: S.BORDER_VERT,
      fragmentShader: S.BORDER_FRAG,
      uniforms: { uColor: { value: new THREE.Color(0xcbd5e1) }, uOpacity: { value: 0.0 } },
      transparent: true,
      depthWrite: false,
    });
    this.provinceBorders = new THREE.LineSegments(provBorderGeo, this.provinceBorderMat);
    this.provinceBorders.visible = false;
    this.provinceBorders.renderOrder = 1;
    this.scene.add(this.provinceBorders);

    // Single-draw-call batched numbered shield picture icons (1..8) above shielded provinces.
    const shieldAtlasTex = buildNumberedShieldAtlas();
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
        // Compact ~40% size so badges nest neatly inside their province without covering neighbors.
        uBaseSize: { value: 0.0168 * GLOBE_RADIUS },
        uCameraDist: { value: GLOBE_RADIUS * 2.15 },
        uGlobeRadius: { value: GLOBE_RADIUS },
        uCamDir: { value: this.camDir },
      },
      transparent: true,
      depthWrite: false,
    });
    this.shieldMesh = new THREE.InstancedMesh(shieldGeo, this.shieldMat, this.shieldIconCap);
    this.shieldMesh.frustumCulled = false;
    this.shieldMesh.count = 0;
    this.shieldMesh.renderOrder = 4;
    this.scene.add(this.shieldMesh);

    const oceanGeo = new THREE.SphereGeometry(GLOBE_RADIUS, tierCfg.oceanSegsW, tierCfg.oceanSegsH);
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
        uTime: { value: 0 },
      },
    });
    this.scene.add(new THREE.Mesh(oceanGeo, this.oceanMat));

    const atmoGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.18, tierCfg.atmoSegsW, tierCfg.atmoSegsH);
    this.atmoMat = new THREE.ShaderMaterial({
      vertexShader: S.ATMO_VERT,
      fragmentShader: S.ATMO_FRAG,
      uniforms: {
        uAtmo: { value: this.themeCurrent.atmosphere },
        uGlobeRadius: { value: GLOBE_RADIUS },
        uThickness: { value: GLOBE_RADIUS * 0.18 },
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
      const r = 220 + Math.random() * 140;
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
      hex.geometry, this.tileMat, countryBorderGeo, countryBorderMat, provBorderGeo, this.provinceBorderMat,
      shieldGeo, this.shieldMat, shieldAtlasTex,
      oceanGeo, this.oceanMat, atmoGeo, this.atmoMat, starGeo, starMat, rippleGeo, rippleBase,
      flagTex, earthTex, this.colorTex, this.animTex, this.centerTex, this.clusterTex,
    );

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('contextmenu', this.onContextMenu);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }

  getAimDir(): [number, number, number] | null { return this.aimDir; }

  applySnapshot(countryIdOfTile: (tileIndex: number) => number): void {
    const n = this.opts.land.cells.length;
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

  /** Instantly refreshes flag + dominant color for all tiles owned by a country (e.g. formation/collapse). */
  refreshCountryAppearance(countryId: number): void {
    const n = this.opts.land.cells.length;
    for (let i = 0; i < n; i++) {
      if (this.currentCountryIds[i] === countryId) {
        this.writeColor(i, countryId);
      }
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
      if (prevCid !== nextCid) {
        this.pendingClusters.push({ idx: i, prev: prevCid, next: nextCid });
      }
    }
    this.texDirty = true;
  }

  /** Updates subtle per-tile shader borders AND ONE compact shield badge centered per shielded province. */
  syncShields(shields: Uint8Array): void {
    const n = Math.min(this.opts.land.cells.length, shields.length);
    for (let i = 0; i < n; i++) this.animData[i * 4 + 2] = shields[i];
    this.texDirty = true;

    const provinces = this.opts.land.provinces;
    const candidates: { x: number; y: number; z: number; level: number }[] = [];
    for (let p = 0; p < this.provTileLists.length; p++) {
      const tiles = this.provTileLists[p];
      let bestLevel = 0;
      let shieldedCount = 0;
      let sumX = 0, sumY = 0, sumZ = 0;
      for (let k = 0; k < tiles.length; k++) {
        const idx = tiles[k];
        const s = shields[idx];
        if (s > 0) {
          shieldedCount++;
          if (s > bestLevel) bestLevel = s;
          sumX += this.centers[idx * 3];
          sumY += this.centers[idx * 3 + 1];
          sumZ += this.centers[idx * 3 + 2];
        }
      }
      if (bestLevel > 0 && shieldedCount > 0) {
        const prov = provinces[p];
        let ax = sumX, ay = sumY, az = sumZ;
        if (prov && typeof prov.lat === 'number' && typeof prov.lng === 'number') {
          const v = latLngToVec3(prov.lat, prov.lng, 1) as number[];
          ax = v[0]; ay = v[1]; az = v[2];
        }
        const len = Math.hypot(ax, ay, az) || 1;
        candidates.push({
          x: (ax / len) * SHIELD_ICON_RADIUS,
          y: (ay / len) * SHIELD_ICON_RADIUS,
          z: (az / len) * SHIELD_ICON_RADIUS,
          level: bestLevel,
        });
      }
    }
    if (candidates.length > this.shieldIconCap) {
      candidates.sort((a, b) => b.level - a.level);
      candidates.length = this.shieldIconCap;
    }

    const identity = new THREE.Matrix4();
    const count = candidates.length;
    for (let i = 0; i < count; i++) {
      const { x, y, z, level } = candidates[i];
      this.shieldAnchors[i * 3] = x;
      this.shieldAnchors[i * 3 + 1] = y;
      this.shieldAnchors[i * 3 + 2] = z;
      this.shieldLevels[i] = level;
      this.shieldMesh.setMatrixAt(i, identity);
    }
    this.shieldMesh.count = count;
    (this.shieldMesh.geometry.getAttribute('aAnchor') as THREE.InstancedBufferAttribute).needsUpdate = true;
    (this.shieldMesh.geometry.getAttribute('aLevel') as THREE.InstancedBufferAttribute).needsUpdate = true;
    this.shieldMesh.instanceMatrix.needsUpdate = true;
  }

  /** Shows or hides the animated 3D "NEW QUIZ" sign above a target province. */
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
    sprite.position.copy(this.quizBaseDir).multiplyScalar(QUIZ_BEACON_RADIUS);
    sprite.scale.set(0.24 * GLOBE_RADIUS, 0.09 * GLOBE_RADIUS, 1);
    sprite.renderOrder = 10;
    this.scene.add(sprite);
    this.quizSprite = sprite;
  }

  setPreviewTiles(tiles: number[], mode: 0 | 1 | 2 | 3): void {
    for (const old of this.previewedTiles) {
      if (old >= 0 && old < this.opts.land.cells.length) this.animData[old * 4 + 3] = 0;
    }
    this.previewedTiles = tiles;
    if (mode > 0) {
      for (const idx of tiles) {
        if (idx >= 0 && idx < this.opts.land.cells.length) this.animData[idx * 4 + 3] = mode;
      }
    }
    this.texDirty = true;
  }

  spawnRipple(tileIndex: number, color: RGB, style: RippleStyle | 'bomb' | 'spark'): void {
    if (!this.animationsEnabled && style !== 'bomb') return;
    const cfg = RIPPLE_CFG[style] ?? RIPPLE_CFG.ring;
    const t = this.now();
    const r = this.ripples.find((x) => !x.active) ?? this.ripples.reduce((a, b) => (a.start < b.start ? a : b));
    const c = this.centers;
    const nrm = new THREE.Vector3(c[tileIndex * 3], c[tileIndex * 3 + 1], c[tileIndex * 3 + 2]);
    r.mesh.position.copy(nrm).multiplyScalar(RIPPLE_RADIUS);
    r.mesh.quaternion.setFromUnitVectors(Z_AXIS, nrm);
    r.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(nrm, Math.random() * Math.PI));
    r.mesh.scale.setScalar(cfg.radius * 2);
    r.mat.uniforms.uColor.value.set(color[0], color[1], color[2]);
    r.mat.uniforms.uStyle.value = cfg.style;
    r.mat.uniforms.uProgress.value = 0;
    r.mesh.visible = true;
    r.start = t;
    r.dur = cfg.dur;
    r.active = true;

    if (style === 'bomb') {
      this.waves[this.waveCursor].set(nrm.x, nrm.y, nrm.z, t);
      this.waveCursor = (this.waveCursor + 1) % this.waves.length;
    }
  }

  spawnSpark(tileIndex: number): void { this.spawnRipple(tileIndex, [0.3, 0.88, 1.0], 'spark'); }

  spawnBombShockwave(tileIndex: number, color: RGB): void {
    this.spawnRipple(tileIndex, color, 'bomb');
    if (this.animationsEnabled) {
      this.shake = { start: this.now(), dur: 0.25, intensity: 0.018 * GLOBE_RADIUS };
    }
  }

  setTheme(theme: GlobeTheme): void {
    for (const k of THEME_KEYS) {
      this.themeTarget[k].set(...theme[k]);
      if (!this.themeReady) this.themeCurrent[k].copy(this.themeTarget[k]);
    }
    this.themeReady = true;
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
    if (this.maxDpr !== s.maxDpr) {
      this.maxDpr = s.maxDpr;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, s.maxDpr));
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

  flyTo(lat: number, lng: number, distance = GLOBE_RADIUS * 1.8): void {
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

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    const nowMs = performance.now();
    const dt = Math.min((nowMs - this.lastFrame) / 1000, 0.1);
    this.lastFrame = nowMs;
    const t = this.now();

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
      const dir = slerpUnit(a.fromDir, a.toDir, ease);
      this.camera.position.copy(dir).multiplyScalar(THREE.MathUtils.lerp(a.fromDist, a.toDist, ease));
      if (p >= 1) this.flyAnim = null;
    }

    const dist = this.camera.position.length();
    this.controls.rotateSpeed = THREE.MathUtils.clamp(((dist - GLOBE_RADIUS) / GLOBE_RADIUS) * 0.24, 0.006, 0.65);
    this.controls.update(dt);
    this.camDir.copy(this.camera.position).normalize();
    this.shieldMat.uniforms.uCameraDist.value = dist;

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

    // Animate glowing "NEW QUIZ" sign above quiz province.
    if (this.quizSprite && this.quizBaseDir) {
      const facing = this.quizBaseDir.dot(this.camDir);
      this.quizSprite.visible = facing > -0.15;
      if (this.quizSprite.visible) {
        const bob = Math.sin(t * 3.4) * 0.008 * GLOBE_RADIUS;
        const pulse = 1 + Math.sin(t * 5.0) * 0.06;
        const sc = Math.max(0.55, Math.min(1.5, dist / (GLOBE_RADIUS * 1.9))) * pulse;
        this.quizSprite.position.copy(this.quizBaseDir).multiplyScalar(QUIZ_BEACON_RADIUS + bob);
        this.quizSprite.scale.set(0.24 * GLOBE_RADIUS * sc, 0.09 * GLOBE_RADIUS * sc, 1);
      }
    }

    this.hoverSmooth += ((this.hoverIndex >= 0 ? 1 : 0) - this.hoverSmooth) * (1 - Math.exp(-dt * 45));
    this.tileMat.uniforms.uHoverSmooth.value = this.hoverSmooth;

    let zoomBlend = 0;
    if (this.unificationMode === 'unified') zoomBlend = 1;
    else if (this.unificationMode === 'per-tile') zoomBlend = 0;
    else zoomBlend = THREE.MathUtils.smoothstep(dist, GLOBE_RADIUS * 1.38, GLOBE_RADIUS * 2.05);
    this.tileMat.uniforms.uZoomBlend.value = zoomBlend;

    if (this.bordersEnabled) {
      const provOp = (1.0 - THREE.MathUtils.smoothstep(dist, GLOBE_RADIUS * 1.24, GLOBE_RADIUS * 1.88)) * 0.42;
      this.provinceBorderMat.uniforms.uOpacity.value = provOp;
      this.provinceBorders.visible = provOp > 0.005;
    }

    this.lightDir.copy(LIGHT_VIEW).applyQuaternion(this.camera.quaternion);

    if (this.interactive && this.pointerPos && !(this.down && this.dragged)) {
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
      const k = 1 - Math.exp(-dt * 3.5);
      for (const key of THEME_KEYS) this.themeCurrent[key].lerp(this.themeTarget[key], k);
    }

    for (const r of this.ripples) {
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

  private pick(clientX: number, clientY: number): number {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (!this.raycaster.ray.intersectSphere(this.pickSphere, this.hit)) return -1;
    const unitHit = this.hit.clone().normalize();
    if (this.lastHoverVec.lengthSq() > 0.5) {
      const delta = unitHit.clone().sub(this.lastHoverVec);
      if (delta.lengthSq() > 1e-6) {
        delta.normalize();
        this.aimDir = [delta.x, delta.y, delta.z];
      }
    }
    this.lastHoverVec.copy(unitHit);
    const [lat, lng] = vec3ToLatLng(this.hit.x, this.hit.y, this.hit.z);
    return this.opts.land.index.get(latLngToCell(lat, lng, this.opts.land.res)) ?? -1;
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
    if (this.activePointers.size > 1) { this.dragged = true; return; }
    this.down = { x: e.clientX, y: e.clientY, id: e.pointerId };
    this.dragged = false;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') this.pointerPos = { x: e.clientX, y: e.clientY };
    const d = this.down;
    if (d && e.pointerId === d.id && !this.dragged && Math.hypot(e.clientX - d.x, e.clientY - d.y) >= TAP_SLOP_PX) {
      this.dragged = true;
      this.renderer.domElement.style.cursor = 'grabbing';
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    const d = this.down;
    if (d && e.pointerId === d.id) {
      this.down = null;
      if (this.interactive && !this.dragged && Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP_SLOP_PX) {
        if (this.pickQuizSprite(e.clientX, e.clientY)) {
          this.opts.onQuizBeaconClick?.();
        } else {
          const i = this.pick(e.clientX, e.clientY);
          if (i >= 0) this.opts.onTap(i);
        }
      }
      this.renderer.domElement.style.cursor = this.hoverIndex >= 0 ? 'pointer' : 'grab';
    }
    if (this.activePointers.size === 0) this.dragged = false;
  };

  private onPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.down?.id === e.pointerId) this.down = null;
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
    if (countryId > 0) {
      const app = this.opts.countryAppearance(countryId);
      this.colorData[o] = app.rgb[0];
      this.colorData[o + 1] = app.rgb[1];
      this.colorData[o + 2] = app.rgb[2];
      // a = atlasIndex + 1 (0 = unclaimed, 1..N+41 = countries & formed empires)
      this.colorData[o + 3] = app.atlasIndex + 1;
    } else {
      this.colorData[o + 3] = 0;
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

function buildBorderGeometry(segs: Float32Array, radius: number): THREE.BufferGeometry {
  const pos = new Float32Array((segs.length / 4) * 6);
  const p = [0, 0, 0];
  for (let i = 0, o = 0; i < segs.length; i += 4, o += 6) {
    latLngToVec3(segs[i], segs[i + 1], radius, p);
    pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2];
    latLngToVec3(segs[i + 2], segs[i + 3], radius, p);
    pos[o + 3] = p[0]; pos[o + 4] = p[1]; pos[o + 5] = p[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return geo;
}

function slerpUnit(a: THREE.Vector3, b: THREE.Vector3, t: number): THREE.Vector3 {
  const dot = THREE.MathUtils.clamp(a.dot(b), -1, 1);
  const theta = Math.acos(dot);
  if (theta < 1e-4) return a.clone().lerp(b, t).normalize();
  const s = Math.sin(theta);
  return a.clone().multiplyScalar(Math.sin((1 - t) * theta) / s).add(b.clone().multiplyScalar(Math.sin(t * theta) / s));
}

function makeTex(data: Float32Array, height: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, TEX_W, height, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
