/**
 * GLSL for the 3x-denser InstancedMesh globe (~248k tiles, 1 draw call):
 * - Single InstancedMesh template prism + per-instance aCenter & aTileIndex
 * - GPU back-hemisphere horizon culling for locked 60fps on mobile & desktop
 * - Sleek low-profile inlaid plates (unclaimed 100% flush, claimed razor-thin step)
 * - Frame-0 instant color/flag flip + fast 120ms non-bouncy exponential ease-out settle
 * - Crisp 90ms emissive tap flash + lightweight hover lift + hit-based shield rim (1..8)
 * - 5-theme ocean tinting (uOceanTint) + zoom-only province border fade
 */

export const MAX_WAVES = 4;

export const TILE_VERT = /* glsl */ `
uniform sampler2D uColorTex;    // rgb = dominant country color, a = atlasIndex + 1 (0 = unclaimed)
uniform sampler2D uAnimTex;     // r = claim time (s), g = flash strength, b = shieldCount (0..8), a = previewMode (0..3)
uniform sampler2D uClusterTex;  // xy = normalized offset inside cluster, zw = tile scale inside cluster
uniform int uTexWidth;
uniform float uGlobeRadius;
uniform float uHexRadius;
uniform float uTime;
uniform float uHover;
uniform float uHoverSmooth;
uniform float uZoomBlend;
uniform float uElevationScale;
uniform float uGapOpacity;
uniform float uAnimEnabled;
uniform vec3 uCamDir;
uniform vec4 uWaves[${MAX_WAVES}]; // xyz = unit-sphere origin, w = start time

// Shared hex prism template attributes
attribute float aTop;
attribute float aEdge;
attribute vec2 aLocalUV;
// Per-instance attributes
attribute vec3 aCenter;
attribute float aTileIndex;

varying vec3 vColor;
varying float vClaimed;
varying float vFlagIdx;
varying float vInCluster;
varying vec2 vLocalUV;
varying vec2 vClusterUV;
varying vec3 vCenterDir;
varying vec3 vUnitPos;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vEdge;
varying float vTop;
varying float vHover;
varying float vFlash;
varying float vWave;
varying float vShields;
varying float vPreviewMode;

void main() {
  vec3 center = normalize(aCenter);

  // GPU back-hemisphere horizon culling (skips rasterization of far-side tiles)
  if (dot(center, uCamDir) < -0.18) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  int idx = int(aTileIndex + 0.5);
  ivec2 tc = ivec2(idx % uTexWidth, idx / uTexWidth);
  vec4 col = texelFetch(uColorTex, tc, 0);
  vec4 anim = texelFetch(uAnimTex, tc, 0);
  vec4 cl = texelFetch(uClusterTex, tc, 0);

  float claimed = step(0.5, col.a);
  float inCluster = step(1e-5, cl.z) * claimed;

  // Fast, crisp 120ms non-bouncy exponential ease-out micro-settle
  float t = max(uTime - anim.x, 0.0);
  float pSettle = clamp(t / 0.12, 0.0, 1.0);
  float settle = mix(1.0, 1.0 - pow(1.0 - pSettle, 3.0), uAnimEnabled);

  float hoverMask = 1.0 - step(0.5, abs(aTileIndex - uHover));
  float hoverAmt = hoverMask * uHoverSmooth;

  // Wave displacement reserved strictly for Bomb shockwaves
  float wave = 0.0;
  if (uAnimEnabled > 0.5) {
    for (int i = 0; i < ${MAX_WAVES}; i++) {
      vec4 w = uWaves[i];
      float dt = uTime - w.w;
      if (dt > 0.0 && dt < 0.9) {
        float d = length(center - w.xyz);
        float front = dt * 0.085;
        float band = exp(-pow((d - front) / 0.0085, 2.0));
        wave += band * (1.0 - dt / 0.9);
      }
    }
  }

  // Orthonormal tangent basis on the unit sphere at tile centroid
  vec3 upRef = abs(center.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 tangent = normalize(cross(upRef, center));
  vec3 bitangent = cross(center, tangent);

  // Smoothly expand inset edges when gaps fade or same-country clusters unify on zoom-out
  float effectiveGap = uGapOpacity * (1.0 - uZoomBlend * inCluster * 0.96);
  float insetScale = 1.0 - effectiveGap * 0.082;
  vec2 localXY = position.xy * (uHexRadius * insetScale);
  vec3 dir = normalize(center + tangent * localXY.x + bitangent * localXY.y);

  // Sleek low-profile plates: unclaimed completely flush, claimed razor-thin inlaid step
  float baseH = mix(0.00035, 0.00035 + 0.00145 * settle * uElevationScale, claimed);
  float h = baseH + hoverAmt * 0.0003 + wave * 0.0012;
  float r = mix(0.9993, 1.0 + h, aTop);
  vec4 world = modelMatrix * vec4(dir * (r * uGlobeRadius), 1.0);

  vec3 sideNrm = normalize(tangent * position.x + bitangent * position.y + center * 0.3);
  vec3 nrm = mix(sideNrm, dir, aTop);

  vWorldPos = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * nrm);
  vColor = col.rgb;
  vClaimed = claimed;
  vFlagIdx = col.a - 1.0;
  vInCluster = inCluster;
  vLocalUV = aLocalUV;
  vClusterUV = cl.xy + (aLocalUV - 0.5) * cl.zw;
  vCenterDir = center;
  vUnitPos = dir;
  vEdge = aEdge;
  vTop = aTop;
  vHover = hoverAmt;
  vFlash = exp(-t / 0.042) * anim.y * uAnimEnabled;
  vWave = min(wave, 1.0);
  vShields = anim.z;
  vPreviewMode = anim.w;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const TILE_FRAG = /* glsl */ `
uniform sampler2D uFlagAtlas;
uniform sampler2D uEarthTex;
uniform vec2 uAtlasSize;
uniform vec2 uAtlasCell;
uniform float uAtlasCols;
uniform float uZoomBlend;
uniform float uTime;
uniform vec3 uLightDir;
uniform vec3 uAtmo;
uniform vec3 uLandTint;
uniform float uOceanTint;

varying vec3 vColor;
varying float vClaimed;
varying float vFlagIdx;
varying float vInCluster;
varying vec2 vLocalUV;
varying vec2 vClusterUV;
varying vec3 vCenterDir;
varying vec3 vUnitPos;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vEdge;
varying float vTop;
varying float vHover;
varying float vFlash;
varying float vWave;
varying float vShields;
varying float vPreviewMode;

vec2 sphereToEquirectUV(vec3 d) {
  float lat = asin(clamp(d.y, -1.0, 1.0));
  float lng = atan(-d.z, d.x);
  return vec2(fract(lng / 6.28318530718 + 0.5), lat / 3.14159265359 + 0.5);
}

vec3 sampleFlag(float idx, vec2 uv) {
  float fi = floor(idx + 0.5);
  float col = mod(fi, uAtlasCols);
  float row = floor(fi / uAtlasCols);
  vec2 c = clamp(uv, vec2(0.0), vec2(1.0));
  float px = col * uAtlasCell.x + mix(2.0, uAtlasCell.x - 2.0, c.x);
  float py = row * uAtlasCell.y + mix(uAtlasCell.y - 2.0, 2.0, c.y);
  return texture2D(uFlagAtlas, vec2(px / uAtlasSize.x, 1.0 - py / uAtlasSize.y)).rgb;
}

void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float wall = 1.0 - step(-0.5, vEdge);
  float edge = clamp(vEdge, 0.0, 1.0);

  vec3 base;
  float blend = uZoomBlend * vInCluster;

  if (vClaimed > 0.5) {
    if (wall > 0.5) {
      base = vColor;
    } else if (blend <= 0.001) {
      base = sampleFlag(vFlagIdx, vLocalUV);
    } else if (blend >= 0.999) {
      base = sampleFlag(vFlagIdx, vClusterUV);
    } else {
      vec3 perTile = sampleFlag(vFlagIdx, vLocalUV);
      vec3 unified = sampleFlag(vFlagIdx, vClusterUV);
      base = mix(perTile, unified, blend);
    }
  } else {
    // Realistic color-only land biome/desert/mountain/polar color blended gently with theme tint
    vec3 ec = texture2D(uEarthTex, sphereToEquirectUV(normalize(vCenterDir))).rgb;
    vec3 ep = texture2D(uEarthTex, sphereToEquirectUV(normalize(vUnitPos))).rgb;
    base = mix(ec, ep, 0.35);
    float waterLike = smoothstep(0.04, 0.16, base.b - max(base.r, base.g) * 0.92);
    base = mix(base, vec3(0.32, 0.39, 0.25), waterLike * 0.8);
    base = pow(clamp(base, 0.0, 1.0), vec3(0.92)) * 1.08;
    float lum = dot(base, vec3(0.299, 0.587, 0.114));
    vec3 themedLand = uLandTint * (0.65 + lum * 0.95);
    base = mix(base, themedLand, clamp(uOceanTint * 0.65, 0.0, 0.62));
    // Ultra-subtle hex rim for crisp grid clarity without clutter
    base *= mix(1.0, 0.86, smoothstep(0.84, 0.99, edge) * (1.0 - wall));
  }

  float diff = max(dot(N, uLightDir), 0.0);
  vec3 c = base * (0.56 + 0.54 * diff);
  c += base * vClaimed * 0.16;

  // Soft crisp micro-bevel on claimed plates
  float bevel = smoothstep(0.85, 0.99, edge) * (1.0 - wall);
  c += bevel * mix(vec3(0.0), (vColor * 0.16 + 0.025) * (1.0 - 0.85 * blend), vClaimed);

  // Thin side-edges read as subtle darkened micro-bevels
  c *= mix(1.0, 0.38 + 0.32 * vTop, wall);

  vec3 H = normalize(uLightDir + V);
  c += pow(max(dot(N, H), 0.0), 52.0) * mix(0.015, 0.12, vClaimed) * (1.0 - wall);

  // Subtle thin border highlight on individual shielded tiles
  if (vClaimed > 0.5 && vShields > 0.5 && wall < 0.5) {
    float lvl = clamp(vShields / 8.0, 0.0, 1.0);
    float rim = smoothstep(mix(0.91, 0.82, lvl), 0.99, edge);
    float pulse = 0.85 + 0.15 * sin(uTime * 2.4 + vUnitPos.y * 8.0);
    vec3 rimCol = mix(vec3(0.32, 0.82, 1.0), vec3(0.98, 0.82, 0.34), smoothstep(0.65, 0.95, lvl));
    c += rimCol * rim * mix(0.24, 0.48, lvl) * pulse;
  }

  // Ability targeting preview tint (1 = Bomb, 2 = Shield, 3 = Spear)
  if (vPreviewMode > 0.5 && wall < 0.5) {
    float p = 0.65 + 0.35 * sin(uTime * 7.0);
    vec3 tint = vPreviewMode < 1.5
      ? vec3(1.0, 0.32, 0.16)
      : (vPreviewMode < 2.5 ? vec3(0.22, 0.86, 1.0) : vec3(0.95, 0.72, 0.18));
    c = mix(c, tint, 0.44 * p) + tint * smoothstep(0.75, 0.99, edge) * 0.4;
  }

  // Clean lightweight hover lift
  c += vHover * mix(vec3(0.11), vec3(0.12) + vColor * 0.14, vClaimed);
  c += vHover * smoothstep(0.8, 0.98, edge) * (1.0 - wall) * 0.18;

  c += vWave * mix(uAtmo * 0.25, vColor * 0.35, vClaimed);
  c += vFlash * vec3(1.0, 0.98, 0.94) * 0.42;

  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  c += uAtmo * fres * 0.09;

  gl_FragColor = vec4(c, 1.0);
}
`;

export const OCEAN_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
void main() {
  vN = normalize(position);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const OCEAN_FRAG = /* glsl */ `
uniform sampler2D uEarthTex;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uGrid;
uniform vec3 uAtmo;
uniform vec3 uLightDir;
uniform float uOceanTint;
uniform float uTime;
varying vec3 vN;
varying vec3 vW;

vec2 sphereToEquirectUV(vec3 d) {
  float lat = asin(clamp(d.y, -1.0, 1.0));
  float lng = atan(-d.z, d.x);
  return vec2(fract(lng / 6.28318530718 + 0.5), lat / 3.14159265359 + 0.5);
}

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float ndv = max(dot(N, V), 0.0);

  vec3 tex = texture2D(uEarthTex, sphereToEquirectUV(N)).rgb;
  float lum = dot(tex, vec3(0.25, 0.55, 0.2));
  float shallowFactor = smoothstep(0.06, 0.36, lum);
  vec3 trench = vec3(0.015, 0.06, 0.17);
  vec3 midOcean = vec3(0.04, 0.22, 0.44);
  vec3 shelf = vec3(0.11, 0.54, 0.68);
  vec3 bathy = mix(mix(trench, midOcean, smoothstep(0.0, 0.55, shallowFactor)), shelf, smoothstep(0.55, 1.0, shallowFactor));

  vec3 baseOcean = mix(tex * 1.15, bathy, 0.42);
  vec3 themeOcean = mix(uDeep, uShallow, pow(shallowFactor, 0.85));
  vec3 col = mix(baseOcean, themeOcean, clamp(uOceanTint, 0.0, 0.92));

  float diff = max(dot(N, uLightDir), 0.0);
  col *= 0.54 + 0.56 * diff;

  float lat = degrees(asin(clamp(N.y, -1.0, 1.0)));
  float phi = atan(-N.z, N.x);
  float gLat = lat / 15.0;
  float fwLat = max(min(fwidth(gLat), 0.2), 1e-4);
  float lineLat = (1.0 - min(abs(fract(gLat - 0.5) - 0.5) / fwLat, 1.0)) * smoothstep(0.92, 0.78, abs(N.y));

  float gLng = phi / (3.14159265 / 12.0);
  vec2 cs = vec2(cos(phi), sin(phi));
  float dPhi = length(fwidth(cs));
  float fwLng = max(min(dPhi * (12.0 / 3.14159265), 0.25), 1e-4);
  float lineLng = (1.0 - min(abs(fract(gLng - 0.5) - 0.5) / fwLng, 1.0)) * smoothstep(0.82, 0.58, abs(N.y));

  float line = max(lineLat, lineLng);
  col += uGrid * line * (0.042 + 0.06 * uOceanTint) * (0.35 + 0.65 * ndv);

  vec3 H = normalize(uLightDir + V);
  col += pow(max(dot(N, H), 0.0), 72.0) * 0.2 * mix(vec3(1.0), uAtmo, 0.25);

  float fres = pow(1.0 - ndv, 2.8);
  col = mix(col, uAtmo * 0.9, fres * 0.45);

  gl_FragColor = vec4(col, 1.0);
}
`;

export const ATMO_VERT = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const ATMO_FRAG = /* glsl */ `
uniform vec3 uAtmo;
uniform float uGlobeRadius;
uniform float uThickness;
varying vec3 vW;
void main() {
  vec3 rd = normalize(vW - cameraPosition);
  vec3 oc = -cameraPosition;
  float tca = dot(oc, rd);
  float d = sqrt(max(dot(oc, oc) - tca * tca, 0.0));
  float t = clamp((d - uGlobeRadius) / uThickness, 0.0, 1.0);
  float glow = pow(1.0 - t, 3.4);
  gl_FragColor = vec4(uAtmo * glow * 0.9, glow);
}
`;

export const RIPPLE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const RIPPLE_FRAG = /* glsl */ `
uniform float uProgress;
uniform vec3 uColor;
uniform int uStyle;
varying vec2 vUv;

float band(float d, float r, float w) { return 1.0 - smoothstep(0.0, w, abs(d - r)); }
float hexLen(vec2 p) { p = abs(p); return max(p.x * 0.8660254 + p.y * 0.5, p.y); }

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float pr = clamp(uProgress, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - pr, 3.0);
  float fade = pow(1.0 - pr, 1.8);
  float d = length(p);
  float a;
  if (uStyle == 0) {
    a = band(d, e * 0.88, 0.022 + 0.02 * (1.0 - pr)) * 0.55;
  } else if (uStyle == 1) {
    float e2 = 1.0 - pow(1.0 - clamp(pr * 1.25 - 0.18, 0.0, 1.0), 3.0);
    a = (band(d, e * 0.9, 0.025) + 0.65 * band(d, e2 * 0.68, 0.02) * step(0.15, pr)) * 0.6;
  } else if (uStyle == 2) {
    float h = hexLen(p);
    a = (band(h, e * 0.82, 0.03) + 0.35 * band(h, e * 0.55, 0.018)) * 0.65;
  } else if (uStyle == 4) {
    a = band(d, e * 0.92, 0.045) * 0.95;
  } else {
    a = band(d, e * 0.94, 0.08) + (1.0 - smoothstep(0.0, e * 0.94, d)) * 0.4 * (1.0 - pr);
  }
  a *= fade * (1.0 - smoothstep(0.9, 1.0, d));
  vec3 c = mix(uColor, vec3(1.0), 0.18 + 0.4 * (1.0 - pr));
  gl_FragColor = vec4(c, a);
}
`;
