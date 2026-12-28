const D2R = Math.PI / 180;

/** Exact 2.5× larger playable globe/map scale requested over the previous baseline. */
export const MAP_SCALE = 2.5;
export const BASE_GLOBE_RADIUS = 2.0;
export const GLOBE_RADIUS = BASE_GLOBE_RADIUS * MAP_SCALE; // 5.0

/**
 * Single unified spherical projection across the ocean sphere, H3 hex prisms,
 * country/province border polylines, shield/quiz sprites, and raycast picker.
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

/** Convenience unit-sphere projection (radius = 1). */
export function latLngToXYZ(lat: number, lng: number, out: number[] | Float32Array, o = 0): void {
  latLngToVec3(lat, lng, 1, out, o);
}

export function vec3ToLatLng(x: number, y: number, z: number): [number, number] {
  const r = Math.hypot(x, y, z) || 1;
  return [Math.asin(Math.max(-1, Math.min(1, y / r))) / D2R, Math.atan2(-z, x) / D2R];
}

export const xyzToLatLng = vec3ToLatLng;
