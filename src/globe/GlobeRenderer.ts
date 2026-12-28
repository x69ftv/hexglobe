import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { latLngToCell } from 'h3-js';
import type { RGB } from '../lib/color';
import type { ClaimEvent, LandData } from '../game/types';
import type { RippleStyle } from '../game/cosmetics';
import { buildHexGeometry } from './hexGeometry';
import { latLngToXYZ, xyzToLatLng } from './geo';
import * as S from './shaders';

export interface GlobeTheme {
  atmosphere: RGB;
  deep: RGB;
  shallow: RGB;
  grid: RGB;
  land: RGB;
}

export interface GlobeOptions {
  land: LandData;
  factionColor: (id: string) => RGB;
  onTap: (tileIndex: number) => void;
  onHover: (tileIndex: number) => void;
}

const TEX_W = 128;
const PICK_RADIUS = 1.008;
const TAP_SLOP_PX = 5;
const MAX_RIPPLES = 24;
const RIPPLE_RADIUS = 1.021;
const AUTO_ROTATE_RESUME_MS = 9000;
const LIGHT_VIEW = new THREE.Vector3(-0.45, 0.62, 0.64).normalize();
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const RIPPLE_CFG: Record<RippleStyle, { style: number; radius: number; dur: number }> = {
  ring: { style: 0, radius: 0.055, dur: 0.8 },
  double: { style: 1, radius: 0.065, dur: 0.95 },
  hex: { style: 2, radius: 0.06, dur: 0.85 },
  shockwave: { style: 3, radius: 0.085, dur: 1.1 },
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

/**
 * Owns the WebGL scene. Every land tile is part of a single merged mesh (one draw call);
 * per-tile colour/animation state lives in float DataTextures sampled in the vertex shader.
 * Picking is analytic: ray vs. sphere -> lat/lng -> h3.latLngToCell -> Map lookup.
 */
export class GlobeRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly tileMat: THREE.ShaderMaterial;
  private readonly oceanMat: THREE.ShaderMaterial;
  private readonly atmoMat: THREE.ShaderMaterial;
  private readonly colorData: Float32Array;
  private readonly animData: Float32Array;
  private readonly colorTex: THREE.DataTexture;
  private readonly animTex: THREE.DataTexture;
  private readonly centerTex: THREE.DataTexture;
  private readonly centers: Float32Array;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pickSphere = new THREE.Sphere(new THREE.Vector3(), PICK_RADIUS);
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();
  private readonly lightDir = new THREE.Vector3();
  private readonly ripples: Ripple[] = [];
  private readonly waves: THREE.Vector4[];
  private readonly themeCurrent: Record<ThemeKey, THREE.Vector3>;
  private readonly themeTarget: Record<ThemeKey, THREE.Vector3>;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly resizeObserver: ResizeObserver;
  private readonly t0 = performance.now();
  private lastFrame = performance.now();
  private themeReady = false;
  private waveCursor = 0;
  private texDirty = false;
  private raf = 0;
  private hoverIndex = -1;
  private pointerPos: { x: number; y: number } | null = null;
  private down: { x: number; y: number; id: number } | null = null;
  private dragged = false;
  private readonly activePointers = new Set<number>();
  private idleTimer: number | undefined;

  constructor(
    private readonly container: HTMLElement,
    private readonly opts: GlobeOptions,
  ) {
    const n = opts.land.cells.length;

    // Renderer ----------------------------------------------------------------
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.cursor = 'grab';
    container.appendChild(canvas);

    // Camera + controls -----------------------------------------------------------
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 200);
    const start = [0, 0, 0];
    latLngToXYZ(28, 10, start);
    this.camera.position.set(start[0], start[1], start[2]).multiplyScalar(3.4);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.075,
      enablePan: false,
      minDistance: 1.3,
      maxDistance: 4.6,
      zoomSpeed: 0.75,
      rotateSpeed: 0.5,
      autoRotate: true,
      autoRotateSpeed: 0.3,
    });
    this.controls.addEventListener('start', this.onControlStart);
    this.controls.addEventListener('end', this.onControlEnd);

    // Per-tile state textures ----------------------------------------------------
    const texH = Math.max(1, Math.ceil(n / TEX_W));
    this.colorData = new Float32Array(TEX_W * texH * 4);
    this.animData = new Float32Array(TEX_W * texH * 4);
    for (let i = 0; i < n; i++) this.animData[i * 4] = -1000;
    this.colorTex = makeTex(this.colorData, texH);
    this.animTex = makeTex(this.animData, texH);

    const hex = buildHexGeometry(opts.land.cells);
    this.centers = hex.centers;
    const centerData = new Float32Array(TEX_W * texH * 4);
    for (let i = 0; i < n; i++) centerData.set(hex.centers.subarray(i * 3, i * 3 + 3), i * 4);
    this.centerTex = makeTex(centerData, texH);

    // Theme uniforms (smoothly lerped) ---------------------------------------------
    this.themeCurrent = Object.fromEntries(THEME_KEYS.map((k) => [k, new THREE.Vector3()])) as Record<ThemeKey, THREE.Vector3>;
    this.themeTarget = Object.fromEntries(THEME_KEYS.map((k) => [k, new THREE.Vector3()])) as Record<ThemeKey, THREE.Vector3>;
    this.waves = Array.from({ length: S.MAX_WAVES }, () => new THREE.Vector4(0, 0, 0, -1000));

    // Tiles: one merged mesh, one draw call -----------------------------------------
    this.tileMat = new THREE.ShaderMaterial({
      vertexShader: S.TILE_VERT,
      fragmentShader: S.TILE_FRAG,
      uniforms: {
        uColorTex: { value: this.colorTex },
        uAnimTex: { value: this.animTex },
        uCenterTex: { value: this.centerTex },
        uTexWidth: { value: TEX_W },
        uTime: { value: 0 },
        uHover: { value: -1 },
        uWaves: { value: this.waves },
        uLightDir: { value: this.lightDir },
        uAtmo: { value: this.themeCurrent.atmosphere },
        uLand: { value: this.themeCurrent.land },
      },
    });
    const tiles = new THREE.Mesh(hex.geometry, this.tileMat);
    tiles.frustumCulled = false;
    this.scene.add(tiles);

    // Ocean ---------------------------------------------------------------------------
    const oceanGeo = new THREE.SphereGeometry(1, 160, 120);
    this.oceanMat = new THREE.ShaderMaterial({
      vertexShader: S.OCEAN_VERT,
      fragmentShader: S.OCEAN_FRAG,
      uniforms: {
        uDeep: { value: this.themeCurrent.deep },
        uShallow: { value: this.themeCurrent.shallow },
        uGrid: { value: this.themeCurrent.grid },
        uAtmo: { value: this.themeCurrent.atmosphere },
        uLightDir: { value: this.lightDir },
        uTime: { value: 0 },
      },
    });
    this.scene.add(new THREE.Mesh(oceanGeo, this.oceanMat));

    // Atmosphere rim glow ---------------------------------------------------------------
    const atmoGeo = new THREE.SphereGeometry(1.2, 96, 64);
    this.atmoMat = new THREE.ShaderMaterial({
      vertexShader: S.ATMO_VERT,
      fragmentShader: S.ATMO_FRAG,
      uniforms: { uAtmo: { value: this.themeCurrent.atmosphere }, uThickness: { value: 0.2 } },
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const atmo = new THREE.Mesh(atmoGeo, this.atmoMat);
    atmo.renderOrder = 1;
    this.scene.add(atmo);

    // Starfield ---------------------------------------------------------------------------
    const starGeo = new THREE.BufferGeometry();
    const sp = new Float32Array(1800 * 3);
    for (let i = 0; i < 1800; i++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = 60 + Math.random() * 40;
      const s = Math.sqrt(1 - u * u);
      sp.set([s * Math.cos(th) * r, u * r, s * Math.sin(th) * r], i * 3);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const starMat = new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, color: 0x9fb2d4, transparent: true, opacity: 0.45, depthWrite: false });
    this.scene.add(new THREE.Points(starGeo, starMat));

    // Ripple pool -------------------------------------------------------------------------------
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
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const mat = rippleBase.clone();
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      this.ripples.push({ mesh, mat, start: 0, dur: 1, active: false });
      this.disposables.push(mat);
    }

    this.disposables.push(hex.geometry, this.tileMat, oceanGeo, this.oceanMat, atmoGeo, this.atmoMat, starGeo, starMat,
      rippleGeo, rippleBase, this.colorTex, this.animTex, this.centerTex);

    // Input ---------------------------------------------------------------------------------------
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('pointerleave', this.onPointerLeave);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }

  // Public API ----------------------------------------------------------------------------------

  /** Bulk initial state (no animation). */
  applySnapshot(ownerOf: (tileIndex: number) => string | null): void {
    const n = this.opts.land.cells.length;
    for (let i = 0; i < n; i++) {
      const o = ownerOf(i);
      this.writeColor(i, o ? this.opts.factionColor(o) : null);
      this.animData[i * 4] = -1000;
      this.animData[i * 4 + 1] = 0;
    }
    this.texDirty = true;
  }

  /** Instant colour flip + GPU spring-pop for each claim. Uploads are coalesced per frame. */
  applyClaims(events: ClaimEvent[]): void {
    const t = this.now();
    for (const ev of events) {
      const i = ev.tileIndex;
      this.writeColor(i, this.opts.factionColor(ev.factionId));
      this.animData[i * 4] = t;
      this.animData[i * 4 + 1] = ev.source === 'player' ? 1 : 0.35;
    }
    this.texDirty = true;
  }

  spawnRipple(tileIndex: number, color: RGB, style: RippleStyle): void {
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

    this.waves[this.waveCursor].set(nrm.x, nrm.y, nrm.z, t);
    this.waveCursor = (this.waveCursor + 1) % this.waves.length;
  }

  setTheme(theme: GlobeTheme): void {
    for (const k of THEME_KEYS) {
      this.themeTarget[k].set(...theme[k]);
      if (!this.themeReady) this.themeCurrent[k].copy(this.themeTarget[k]);
    }
    this.themeReady = true;
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.idleTimer);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.controls.removeEventListener('start', this.onControlStart);
    this.controls.removeEventListener('end', this.onControlEnd);
    this.controls.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }

  // Frame loop ------------------------------------------------------------------------------------

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    const nowMs = performance.now();
    const dt = Math.min((nowMs - this.lastFrame) / 1000, 0.1);
    this.lastFrame = nowMs;
    const t = this.now();

    // Rotation feels constant in screen space regardless of zoom.
    const dist = this.camera.position.length();
    this.controls.rotateSpeed = THREE.MathUtils.clamp((dist - 1) * 0.26, 0.06, 0.7);
    this.controls.update(dt);

    // Key light rides with the camera so the visible hemisphere is always readable.
    this.lightDir.copy(LIGHT_VIEW).applyQuaternion(this.camera.quaternion);

    // Hover re-pick each frame (camera may be moving under a still cursor). O(1).
    if (this.pointerPos && !(this.down && this.dragged)) this.setHover(this.pick(this.pointerPos.x, this.pointerPos.y));

    if (this.texDirty) {
      this.colorTex.needsUpdate = true;
      this.animTex.needsUpdate = true;
      this.texDirty = false;
    }

    if (this.themeReady) {
      const k = 1 - Math.exp(-dt * 3.5);
      for (const key of THEME_KEYS) this.themeCurrent[key].lerp(this.themeTarget[key], k);
    }

    for (const r of this.ripples) {
      if (!r.active) continue;
      const p = (t - r.start) / r.dur;
      if (p >= 1) {
        r.active = false;
        r.mesh.visible = false;
      } else r.mat.uniforms.uProgress.value = p;
    }

    this.tileMat.uniforms.uTime.value = t;
    this.oceanMat.uniforms.uTime.value = t;
    this.renderer.render(this.scene, this.camera);
  };

  // Picking -----------------------------------------------------------------------------------------

  private pick(clientX: number, clientY: number): number {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (!this.raycaster.ray.intersectSphere(this.pickSphere, this.hit)) return -1;
    const [lat, lng] = xyzToLatLng(this.hit.x, this.hit.y, this.hit.z);
    return this.opts.land.index.get(latLngToCell(lat, lng, this.opts.land.res)) ?? -1;
  }

  private setHover(i: number): void {
    if (i === this.hoverIndex) return;
    this.hoverIndex = i;
    this.tileMat.uniforms.uHover.value = i;
    if (!this.down) this.renderer.domElement.style.cursor = i >= 0 ? 'pointer' : 'grab';
    this.opts.onHover(i);
  }

  // Input ---------------------------------------------------------------------------------------------

  private onPointerDown = (e: PointerEvent): void => {
    this.activePointers.add(e.pointerId);
    if (this.activePointers.size > 1) {
      this.dragged = true; // pinch: never a tap
      return;
    }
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
      if (!this.dragged && Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP_SLOP_PX) {
        const i = this.pick(e.clientX, e.clientY);
        if (i >= 0) this.opts.onTap(i);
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
    this.controls.autoRotate = false;
    clearTimeout(this.idleTimer);
  };

  private onControlEnd = (): void => {
    clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => (this.controls.autoRotate = true), AUTO_ROTATE_RESUME_MS);
  };

  // Helpers --------------------------------------------------------------------------------------------

  private now(): number {
    return (performance.now() - this.t0) / 1000;
  }

  private writeColor(i: number, rgb: RGB | null): void {
    const o = i * 4;
    if (rgb) {
      this.colorData[o] = rgb[0];
      this.colorData[o + 1] = rgb[1];
      this.colorData[o + 2] = rgb[2];
      this.colorData[o + 3] = 1;
    } else {
      this.colorData[o + 3] = 0;
    }
  }

  private resize(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the globe comfortably framed on portrait screens.
    this.camera.fov = w / h < 0.8 ? 52 : 38;
    this.camera.updateProjectionMatrix();
  }
}

function makeTex(data: Float32Array, height: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, TEX_W, height, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
