/**
 * GLSL for the chunk-culled InstancedMesh globe (~247k tiles across ~48 regional chunks):
 * - Static per-tile instanceMatrix (position + tangent orientation + exact hexRadius scale)
 * - Per-tile instanceColor (updated only on chunks where ownership changed)
 * - Lightweight 6-triangle flat hex prism with razor-thin 1.5% seam
 * - Fast 120ms ease-out settle, 90ms emissive tap flash, shield rim, ability preview
 * - 5-theme ocean tinting (uOceanTint)
 */

export const MAX_WAVES = 4;

export const TILE_VERT = /* glsl */ `
uniform sampler2D uColorTex;    // rgb = dominant country color, a = atlasIndex + 1 (0 = unclaimed)
uniform sampler2D uAnimTex;     // r = claim time (s), g = flash strength, b = shieldCount (0..99), a = previewMode (0..3)
uniform sampler2D uClusterTex;  // xy = normalized offset inside cluster, zw = tile scale inside cluster
uniform int uTexWidth;
uniform float uGlobeRadius;
uniform float uTime;
uniform float uHover;
uniform float uHoverSmooth;
uniform float uZoomBlend;
uniform float uElevationScale;
uniform float uGapOpacity;
uniform float uAnimEnabled;
uniform vec4 uWaves[${MAX_WAVES}]; // xyz = unit-sphere origin, w = start time

attribute float aEdge;
attribute vec2 aLocalUV;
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
varying float vHover;
varying float vFlash;
varying float vWave;
varying float vShields;
varying float vPreviewMode;

void main() {
  int idx = int(aTileIndex + 0.5);
  ivec2 tc = ivec2(idx % uTexWidth, idx / uTexWidth);
  vec4 col = texelFetch(uColorTex, tc, 0);
  vec4 anim = texelFetch(uAnimTex, tc, 0);
  vec4 cl = texelFetch(uClusterTex, tc, 0);

  vec3 center = normalize(instanceMatrix[2].xyz);
  float claimed = step(0.5, col.a);
  float inCluster = step(1e-5, cl.z) * claimed;

  // Fast 120ms non-bouncy exponential ease-out micro-settle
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

  // Slight seam closure when clusters unify on zoom-out or gaps are lowered
  float seamExpand = 1.0 + uZoomBlend * inCluster * 0.024 + (1.0 - uGapOpacity) * 0.016;
  vec4 baseLocal = vec4(position.xy * seamExpand, 0.0, 1.0);
  vec4 instPos = instanceMatrix * baseLocal;

  // Subtle low-profile elevation step along unit normal
  float h = (0.0002 + claimed * 0.00095 * settle * uElevationScale + hoverAmt * 0.00022 + wave * 0.00085) * uGlobeRadius;
  vec4 world = modelMatrix * vec4(instPos.xyz + center * h, 1.0);

  vWorldPos = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * center);
  #ifdef USE_INSTANCING_COLOR
    vColor = mix(col.rgb, instanceColor.rgb, claimed);
  #else
    vColor = col.rgb;
  #endif
  vClaimed = claimed;
  vFlagIdx = col.a - 1.0;
  vInCluster = inCluster;
  vLocalUV = aLocalUV;
  vClusterUV = cl.xy + (aLocalUV - 0.5) * cl.zw;
  vCenterDir = center;
  vUnitPos = normalize(instPos.xyz);
  vEdge = aEdge;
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
uniform float uZoomLod;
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
varying float vHover;
varying float vFlash;
varying float vWave;
varying float vShields;
varying float vPreviewMode;

vec3 sampleEarth(vec3 d) {
  float lat = asin(clamp(d.y, -1.0, 1.0));
  float lng = atan(-d.z, d.x);
  float v = lat / 3.14159265359 + 0.5;
  float uA = lng / 6.28318530718 + 0.5;
  float uB = fract(lng / 6.28318530718 + 1.0) + 0.5;
  float u = fwidth(uA) < fwidth(uB) ? uA : uB;
  return texture2D(uEarthTex, vec2(u, v)).rgb;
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
  float edge = clamp(vEdge, 0.0, 1.0);

  vec3 base;
  float blend = uZoomBlend * vInCluster;

  if (vClaimed > 0.5) {
    if (blend <= 0.001) {
      base = sampleFlag(vFlagIdx, vLocalUV);
    } else if (blend >= 0.999) {
      base = sampleFlag(vFlagIdx, vClusterUV);
    } else {
      vec3 perTile = sampleFlag(vFlagIdx, vLocalUV);
      vec3 unified = sampleFlag(vFlagIdx, vClusterUV);
      base = mix(perTile, unified, blend);
    }
  } else {
    vec3 ec = sampleEarth(normalize(vCenterDir));
    vec3 ep = sampleEarth(normalize(vUnitPos));
    base = mix(ec, ep, 0.35);
    float waterLike = smoothstep(0.04, 0.16, base.b - max(base.r, base.g) * 0.92);
    base = mix(base, vec3(0.32, 0.39, 0.25), waterLike * 0.8);
    base = pow(clamp(base, 0.0, 1.0), vec3(0.92)) * 1.08;
    float lum = dot(base, vec3(0.299, 0.587, 0.114));
    vec3 themedLand = uLandTint * (0.65 + lum * 0.95);
    base = mix(base, themedLand, clamp(uOceanTint * 0.65, 0.0, 0.62));
    // Fade subtle hex seam shading out at full-globe zoom to prevent moire shimmer
    base *= mix(1.0, 0.9, smoothstep(0.88, 1.0, edge) * (1.0 - uZoomLod));
  }

  float diff = max(dot(N, uLightDir), 0.0);
  vec3 c = base * (0.58 + 0.52 * diff);
  c += base * vClaimed * 0.14;

  // Crisp subtle edge highlight on claimed tiles
  float bevel = smoothstep(0.89, 1.0, edge);
  c += bevel * mix(vec3(0.0), (vColor * 0.14 + 0.02) * (1.0 - 0.85 * blend), vClaimed);

  vec3 H = normalize(uLightDir + V);
  c += pow(max(dot(N, H), 0.0), 48.0) * mix(0.015, 0.1, vClaimed);

  // Subtle protective rim on shielded tiles
  if (vClaimed > 0.5 && vShields > 0.5) {
    float lvl = clamp(vShields / 8.0, 0.0, 1.0);
    float rim = smoothstep(mix(0.9, 0.82, lvl), 0.99, edge);
    float pulse = 0.86 + 0.14 * sin(uTime * 2.4 + vUnitPos.y * 8.0);
    vec3 rimCol = mix(vec3(0.32, 0.82, 1.0), vec3(0.98, 0.82, 0.34), smoothstep(0.65, 0.95, lvl));
    c += rimCol * rim * mix(0.22, 0.45, lvl) * pulse;
  }

  // Ability targeting preview tint (1 = Bomb, 2 = Shield, 3 = Spear)
  if (vPreviewMode > 0.5) {
    float p = 0.65 + 0.35 * sin(uTime * 7.0);
    vec3 tint = vPreviewMode < 1.5
      ? vec3(1.0, 0.32, 0.16)
      : (vPreviewMode < 2.5 ? vec3(0.22, 0.86, 1.0) : vec3(0.95, 0.72, 0.18));
    c = mix(c, tint, 0.44 * p) + tint * smoothstep(0.76, 0.99, edge) * 0.38;
  }

  c += vHover * mix(vec3(0.11), vec3(0.12) + vColor * 0.14, vClaimed);
  c += vHover * smoothstep(0.82, 0.98, edge) * 0.18;

  c += vWave * mix(uAtmo * 0.25, vColor * 0.35, vClaimed);
  c += vFlash * vec3(1.0, 0.98, 0.94) * 0.4;

  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  c += uAtmo * fres * 0.08;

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

vec3 sampleEarthOcean(vec3 d) {
  float lat = asin(clamp(d.y, -1.0, 1.0));
  float lng = atan(-d.z, d.x);
  float v = lat / 3.14159265359 + 0.5;
  float uA = lng / 6.28318530718 + 0.5;
  float uB = fract(lng / 6.28318530718 + 1.0) + 0.5;
  float u = fwidth(uA) < fwidth(uB) ? uA : uB;
  return texture2D(uEarthTex, vec2(u, v)).rgb;
}

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float ndv = max(dot(N, V), 0.0);

  vec3 tex = sampleEarthOcean(N);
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

  float uA = phi / 6.28318530718 + 0.5;
  float uB = fract(phi / 6.28318530718 + 1.0) + 0.5;
  float gLng = phi / (3.14159265 / 12.0);
  float fwLng = max(min(min(fwidth(uA), fwidth(uB)) * 24.0, 0.25), 1e-4);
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
