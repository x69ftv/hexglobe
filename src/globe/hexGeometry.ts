import * as THREE from 'three';
import { cellToBoundary } from 'h3-js';
import { latLngToXYZ } from './geo';

/** Fraction of the centroid->vertex distance kept after insetting (0.92 = 8% inset gap). */
export const TILE_INSET = 0.92;
/** Prism floor radius; sits below the ocean (r = 1) so gaps read as deep seams. */
export const PRISM_FLOOR = 0.9985;
/** Flat unclaimed top radius (pure color only — zero terrain displacement). */
export const UNCLAIMED_TOP = 1.0014;

export interface HexMesh {
  geometry: THREE.BufferGeometry;
  /** Unit-sphere centroid per tile (xyz). */
  centers: Float32Array;
  /** Mean angular circumradius (radians) of the hex tiles. */
  avgRadius: number;
}

/**
 * Builds ONE merged BufferGeometry for every land cell from its exact H3 boundary.
 *
 * `position` stores unit-sphere directions; the vertex shader scales them by a per-tile
 * radius and optionally expands inset edges when same-country tiles unify on zoom-out.
 *
 * Attributes:
 *   - position     (vec3) unit-sphere direction
 *   - normal       (vec3) outward normal
 *   - aTileIndex   (float) 0..N-1 tile index
 *   - aTop         (float) 0 = wall floor, 1 = top surface
 *   - aEdge        (float) 0 = top center, 1 = top rim, -1 = side wall
 *   - aLocalUV     (vec2) 0..1 local tangent UV centered on each tile's top face (4:3 aspect)
 */
export function buildHexGeometry(cells: string[]): HexMesh {
  const n = cells.length;
  const boundaries: number[][][] = new Array(n);
  const sizes = new Uint8Array(n);
  let vCount = 0;
  let iCount = 0;
  for (let i = 0; i < n; i++) {
    const b = cellToBoundary(cells[i], true); // GeoJSON order [lng, lat], closed loop
    let k = b.length;
    if (k > 1 && b[0][0] === b[k - 1][0] && b[0][1] === b[k - 1][1]) k--;
    boundaries[i] = b;
    sizes[i] = k;
    vCount += 1 + k + 4 * k;
    iCount += 3 * k + 6 * k;
  }

  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const tile = new Float32Array(vCount);
  const top = new Float32Array(vCount);
  const edge = new Float32Array(vCount);
  const localUv = new Float32Array(vCount * 2);
  const idx = new Uint32Array(iCount);
  const centers = new Float32Array(n * 3);

  let v = 0;
  let ii = 0;
  let radiusSum = 0;

  const put = (
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    t: number, tp: number, e: number,
    u: number, uvV: number,
  ) => {
    const o = v * 3;
    pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
    nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
    tile[v] = t; top[v] = tp; edge[v] = e;
    const uo = v * 2;
    localUv[uo] = u;
    localUv[uo + 1] = uvV;
    return v++;
  };

  const raw: number[] = [];
  const ring: number[] = [];
  const tmp = [0, 0, 0];

  for (let i = 0; i < n; i++) {
    const b = boundaries[i];
    const k = sizes[i];

    // Exact boundary vertices on the unit sphere + spherical centroid.
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < k; j++) {
      latLngToXYZ(b[j][1], b[j][0], tmp);
      raw[j * 3] = tmp[0]; raw[j * 3 + 1] = tmp[1]; raw[j * 3 + 2] = tmp[2];
      cx += tmp[0]; cy += tmp[1]; cz += tmp[2];
    }
    let l = Math.hypot(cx, cy, cz);
    cx /= l; cy /= l; cz /= l;
    centers[i * 3] = cx; centers[i * 3 + 1] = cy; centers[i * 3 + 2] = cz;

    // Local East / North tangent frame at C (matches ClusterManager exactly so flags never rotate/flip).
    const upx = Math.abs(cy) > 0.99 ? 1 : 0;
    const upy = Math.abs(cy) > 0.99 ? 0 : 1;
    let ex = upy * cz;
    let ey = -upx * cz;
    let ez = upx * cy - upy * cx;
    const eLen = Math.hypot(ex, ey, ez) || 1;
    ex /= eLen; ey /= eLen; ez /= eLen;
    const nx = cy * ez - cz * ey;
    const ny = cz * ex - cx * ez;
    const nz = cx * ey - cy * ex;

    // Inset toward the centroid, re-projected onto the sphere, and track circumradius.
    let maxR = 0;
    for (let j = 0; j < k; j++) {
      let x = cx + (raw[j * 3] - cx) * TILE_INSET;
      let y = cy + (raw[j * 3 + 1] - cy) * TILE_INSET;
      let z = cz + (raw[j * 3 + 2] - cz) * TILE_INSET;
      l = Math.hypot(x, y, z);
      const rx = x / l, ry = y / l, rz = z / l;
      ring[j * 3] = rx; ring[j * 3 + 1] = ry; ring[j * 3 + 2] = rz;
      const d = Math.hypot(rx - cx, ry - cy, rz - cz);
      if (d > maxR) maxR = d;
    }
    radiusSum += maxR / TILE_INSET;

    const invSpanU = 1 / Math.max(2 * maxR, 1e-6);
    const invSpanV = 1 / Math.max(2 * maxR * 0.75, 1e-6);

    // Winding: ensure top-face triangles are CCW seen from outside.
    const e1x = ring[0] - cx, e1y = ring[1] - cy, e1z = ring[2] - cz;
    const e2x = ring[3] - cx, e2y = ring[4] - cy, e2z = ring[5] - cz;
    const ccw = (e1y * e2z - e1z * e2y) * cx + (e1z * e2x - e1x * e2z) * cy + (e1x * e2y - e1y * e2x) * cz > 0;

    // Top face: centroid fan with centered 4:3 tangent-plane UV.
    const c0 = put(cx, cy, cz, cx, cy, cz, i, 1, 0, 0.5, 0.5);
    for (let j = 0; j < k; j++) {
      const x = ring[j * 3], y = ring[j * 3 + 1], z = ring[j * 3 + 2];
      const dx = x - cx, dy = y - cy, dz = z - cz;
      const u = 0.5 + (dx * ex + dy * ey + dz * ez) * invSpanU;
      const vv = 0.5 + (dx * nx + dy * ny + dz * nz) * invSpanV;
      put(x, y, z, x, y, z, i, 1, 1, u, vv);
    }
    for (let j = 0; j < k; j++) {
      const a = c0 + 1 + j;
      const bb = c0 + 1 + ((j + 1) % k);
      idx[ii++] = c0;
      idx[ii++] = ccw ? a : bb;
      idx[ii++] = ccw ? bb : a;
    }

    // Side walls: one flat-shaded quad per edge, floor -> top.
    for (let j = 0; j < k; j++) {
      const j2 = (j + 1) % k;
      const ax = ring[j * 3], ay = ring[j * 3 + 1], az = ring[j * 3 + 2];
      const bx = ring[j2 * 3], by = ring[j2 * 3 + 1], bz = ring[j2 * 3 + 2];
      const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5, mz = (az + bz) * 0.5;
      const ex2 = bx - ax, ey2 = by - ay, ez2 = bz - az;
      let wx = ey2 * mz - ez2 * my, wy = ez2 * mx - ex2 * mz, wz = ex2 * my - ey2 * mx;
      if (wx * (mx - cx) + wy * (my - cy) + wz * (mz - cz) < 0) { wx = -wx; wy = -wy; wz = -wz; }
      l = Math.hypot(wx, wy, wz) || 1;
      wx /= l; wy /= l; wz /= l;

      const w0 = put(ax, ay, az, wx, wy, wz, i, 0, -1, 0.5, 0.5);
      const w1 = put(bx, by, bz, wx, wy, wz, i, 0, -1, 0.5, 0.5);
      const w2 = put(bx, by, bz, wx, wy, wz, i, 1, -1, 0.5, 0.5);
      const w3 = put(ax, ay, az, wx, wy, wz, i, 1, -1, 0.5, 0.5);
      const f = PRISM_FLOOR, tp = 1.006;
      const p1x = bx * f - ax * f, p1y = by * f - ay * f, p1z = bz * f - az * f;
      const p2x = bx * tp - ax * f, p2y = by * tp - ay * f, p2z = bz * tp - az * f;
      const outward = (p1y * p2z - p1z * p2y) * wx + (p1z * p2x - p1x * p2z) * wy + (p1x * p2y - p1y * p2x) * wz > 0;
      if (outward) {
        idx[ii++] = w0; idx[ii++] = w1; idx[ii++] = w2;
        idx[ii++] = w0; idx[ii++] = w2; idx[ii++] = w3;
      } else {
        idx[ii++] = w0; idx[ii++] = w2; idx[ii++] = w1;
        idx[ii++] = w0; idx[ii++] = w3; idx[ii++] = w2;
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geometry.setAttribute('aTileIndex', new THREE.BufferAttribute(tile, 1));
  geometry.setAttribute('aTop', new THREE.BufferAttribute(top, 1));
  geometry.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
  geometry.setAttribute('aLocalUV', new THREE.BufferAttribute(localUv, 2));
  geometry.setIndex(new THREE.BufferAttribute(idx, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.1);
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-1.1, -1.1, -1.1), new THREE.Vector3(1.1, 1.1, 1.1));
  return { geometry, centers, avgRadius: radiusSum / Math.max(n, 1) };
}
