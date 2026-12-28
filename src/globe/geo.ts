const D2R = Math.PI / 180;

export const BASE_TILE_COUNT = 81409;
export const BASE_GLOBE_RADIUS = 5.0;

/** Proportional sphere radius (strict 1:1:1 uniform scale so 3x denser tiles get 3x surface area). */
export let GLOBE_RADIUS = BASE_GLOBE_RADIUS * Math.sqrt(247595 / BASE_TILE_COUNT);
export let MAP_SCALE = GLOBE_RADIUS / 2.0;

export function setGlobeScaleForTileCount(tileCount: number): number {
  GLOBE_RADIUS = BASE_GLOBE_RADIUS * Math.sqrt(Math.max(1, tileCount) / BASE_TILE_COUNT);
  MAP_SCALE = GLOBE_RADIUS / 2.0;
  return GLOBE_RADIUS;
}

/**
 * Single unified spherical projection across the ocean sphere, chunked instanced hex tiles,
 * clean THREE.LineSegments borders, shield/quiz sprites, and O(1) sphere picker.
 * +Y is north, lng 0 faces +X, east is toward -Z (right-handed outside view).
 */
export function latLngToVec3(
  lat: number,
  lng: number,
  radius = GLOBE_RADIUS,
  out: number[] | Float32Array = [0, 0, 0],
  offset = 0,
): number[] | Float32Array {
  const la = lat * D2R;
  const ln = lng * D2R;
  const c = Math.cos(la);
  out[offset] = c * Math.cos(ln) * radius;
  out[offset + 1] = Math.sin(la) * radius;
  out[offset + 2] = -c * Math.sin(ln) * radius;
  return out;
}

export function latLngToXYZ(lat: number, lng: number, out: number[] | Float32Array, o = 0): void {
  latLngToVec3(lat, lng, 1, out, o);
}

export function vec3ToLatLng(x: number, y: number, z: number): [number, number] {
  const r = Math.hypot(x, y, z) || 1;
  return [Math.asin(Math.max(-1, Math.min(1, y / r))) / D2R, Math.atan2(-z, x) / D2R];
}

export const xyzToLatLng = vec3ToLatLng;
