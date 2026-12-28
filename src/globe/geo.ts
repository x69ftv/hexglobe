const D2R = Math.PI / 180;

/**
 * Globe convention: +Y is north, lng 0 faces +X, east is toward -Z.
 * Viewed from outside the sphere, east is to the viewer's right (no mirroring).
 */
export function latLngToXYZ(lat: number, lng: number, out: number[] | Float32Array, o = 0): void {
  const la = lat * D2R;
  const ln = lng * D2R;
  const c = Math.cos(la);
  out[o] = c * Math.cos(ln);
  out[o + 1] = Math.sin(la);
  out[o + 2] = -c * Math.sin(ln);
}

export function xyzToLatLng(x: number, y: number, z: number): [number, number] {
  const r = Math.hypot(x, y, z) || 1;
  return [Math.asin(Math.max(-1, Math.min(1, y / r))) / D2R, Math.atan2(-z, x) / D2R];
}
