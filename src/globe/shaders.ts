/**
 * GLSL for the globe. Written against three's ShaderMaterial on WebGL2 (GLSL ES 3.00 via
 * three's compatibility defines), so texelFetch is available for per-tile state lookups.
 */

export const MAX_WAVES = 4;

export const TILE_VERT = /* glsl */ `
uniform sampler2D uColorTex;   // rgb = faction colour, a = claimed (0/1)
uniform sampler2D uAnimTex;    // r = claim time (s), g = pop strength
uniform sampler2D uCenterTex;  // xyz = tile centroid
uniform int uTexWidth;
uniform float uTime;
uniform float uHover;
uniform vec4 uWaves[${MAX_WAVES}]; // xyz = origin, w = start time

attribute float aTileIndex;
attribute float aTop;
attribute float aEdge;

varying vec3 vColor;
varying float vClaimed;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vEdge;
varying float vTop;
varying float vHover;
varying float vFlash;
varying float vWave;

void main() {
  int idx = int(aTileIndex + 0.5);
  ivec2 tc = ivec2(idx % uTexWidth, idx / uTexWidth);
  vec4 col = texelFetch(uColorTex, tc, 0);
  vec4 anim = texelFetch(uAnimTex, tc, 0);
  vec3 center = texelFetch(uCenterTex, tc, 0).xyz;

  // Damped spring toward the claimed height + a short impulse "pop" on capture.
  float t = max(uTime - anim.x, 0.0);
  float settle = 1.0 - exp(-7.0 * t) * cos(17.0 * t);
  float pop = anim.y * sin(clamp(t * 9.0, 0.0, 3.14159)) * exp(-2.5 * t);

  float hover = 1.0 - step(0.5, abs(aTileIndex - uHover));

  // Expanding surface wave from recent taps lifts neighbouring tiles rigidly (per-tile centroid).
  float wave = 0.0;
  for (int i = 0; i < ${MAX_WAVES}; i++) {
    vec4 w = uWaves[i];
    float dt = uTime - w.w;
    if (dt > 0.0 && dt < 1.3) {
      float d = length(center - w.xyz);
      float front = dt * 0.12;
      float band = exp(-pow((d - front) / 0.016, 2.0));
      wave += band * (1.0 - dt / 1.3);
    }
  }

  float h = 0.004 + col.a * 0.009 * settle + pop * 0.014 + hover * 0.003 + wave * 0.006;
  float r = mix(${(0.996).toFixed(3)}, 1.0 + h, aTop);
  vec4 world = modelMatrix * vec4(position * r, 1.0);

  vWorldPos = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vColor = col.rgb;
  vClaimed = col.a;
  vEdge = aEdge;
  vTop = aTop;
  vHover = hover;
  vFlash = exp(-9.0 * t) * (0.2 + 0.8 * anim.y);
  vWave = min(wave, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const TILE_FRAG = /* glsl */ `
uniform vec3 uLightDir;
uniform vec3 uAtmo;
uniform vec3 uLand;

varying vec3 vColor;
varying float vClaimed;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vEdge;
varying float vTop;
varying float vHover;
varying float vFlash;
varying float vWave;

void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float wall = 1.0 - step(-0.5, vEdge);
  float edge = clamp(vEdge, 0.0, 1.0);

  float diff = max(dot(N, uLightDir), 0.0);
  vec3 base = mix(uLand, vColor, vClaimed);
  vec3 c = base * (0.34 + 0.76 * diff);

  // Claimed tiles carry a little self-illumination so colours stay saturated on the night side.
  c += vColor * vClaimed * 0.2;

  // Crisp bevel highlight around each top face.
  float bevel = smoothstep(0.80, 0.985, edge) * (1.0 - wall);
  c += bevel * mix(vec3(0.05), vColor * 0.3 + 0.04, vClaimed);
  // Very soft centre dome for unclaimed matte tiles.
  c *= mix(1.0, 1.0 + 0.06 * (1.0 - edge), (1.0 - wall) * (1.0 - vClaimed));

  // Walls: darker with ambient occlusion toward the floor.
  c *= mix(1.0, 0.28 + 0.5 * vTop, wall);

  vec3 H = normalize(uLightDir + V);
  c += pow(max(dot(N, H), 0.0), 42.0) * mix(0.05, 0.3, vClaimed) * (1.0 - wall);

  c += vHover * mix(vec3(0.13), vColor * 0.45 + 0.07, vClaimed);
  c += vWave * mix(uAtmo * 0.3, vColor * 0.45, vClaimed);
  c += vFlash * vec3(1.0, 0.97, 0.92) * 0.9;

  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  c += uAtmo * fres * 0.16;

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
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uGrid;
uniform vec3 uAtmo;
uniform vec3 uLightDir;
uniform float uTime;
varying vec3 vN;
varying vec3 vW;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float ndv = max(dot(N, V), 0.0);

  // Procedural depth: layered value noise, very slowly drifting.
  vec3 q = N * 3.5 + vec3(uTime * 0.004, 0.0, uTime * 0.003);
  float n = vnoise(q) * 0.55 + vnoise(q * 2.3) * 0.3 + vnoise(q * 6.1) * 0.15;
  vec3 col = mix(uDeep, uShallow, smoothstep(0.3, 0.8, n) * 0.55 + (1.0 - ndv) * 0.25);

  float diff = max(dot(N, uLightDir), 0.0);
  col *= 0.5 + 0.65 * diff;

  // Faint lat/lng graticule every 15 degrees (anti-aliased with screen-space derivatives).
  float lat = degrees(asin(clamp(N.y, -1.0, 1.0)));
  float lng = degrees(atan(-N.z, N.x));
  vec2 g = vec2(lat, lng) / 15.0;
  vec2 fw = min(fwidth(g), vec2(0.25));
  vec2 gd = abs(fract(g - 0.5) - 0.5) / max(fw, vec2(1e-4));
  float line = 1.0 - min(min(gd.x, gd.y), 1.0);
  line *= smoothstep(0.985, 0.9, abs(N.y));
  col += uGrid * line * 0.075 * (0.35 + 0.65 * ndv);

  vec3 H = normalize(uLightDir + V);
  col += pow(max(dot(N, H), 0.0), 80.0) * 0.16 * mix(vec3(1.0), uAtmo, 0.4);

  float fres = pow(1.0 - ndv, 2.6);
  col = mix(col, uAtmo * 0.85, fres * 0.6);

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

/** Back-face shell; glow depends on the view ray's closest approach to the globe centre. */
export const ATMO_FRAG = /* glsl */ `
uniform vec3 uAtmo;
uniform float uThickness;
varying vec3 vW;
void main() {
  vec3 rd = normalize(vW - cameraPosition);
  vec3 oc = -cameraPosition;
  float tca = dot(oc, rd);
  float d = sqrt(max(dot(oc, oc) - tca * tca, 0.0));
  float t = clamp((d - 1.0) / uThickness, 0.0, 1.0);
  float glow = pow(1.0 - t, 3.4);
  gl_FragColor = vec4(uAtmo * glow * 0.95, glow);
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
  float fade = pow(1.0 - pr, 1.5);
  float d = length(p);
  float a;
  if (uStyle == 0) {
    a = band(d, e * 0.9, 0.03 + 0.06 * (1.0 - pr));
  } else if (uStyle == 1) {
    float e2 = 1.0 - pow(1.0 - clamp(pr * 1.25 - 0.18, 0.0, 1.0), 3.0);
    a = band(d, e * 0.92, 0.04) + 0.8 * band(d, e2 * 0.7, 0.035) * step(0.15, pr);
  } else if (uStyle == 2) {
    float h = hexLen(p);
    a = band(h, e * 0.82, 0.045) + 0.4 * band(h, e * 0.55, 0.02);
  } else {
    a = band(d, e * 0.94, 0.07) + (1.0 - smoothstep(0.0, e * 0.94, d)) * 0.4 * (1.0 - pr);
  }
  a *= fade * (1.0 - smoothstep(0.9, 1.0, d));
  vec3 c = mix(uColor, vec3(1.0), 0.15 + 0.5 * (1.0 - pr));
  gl_FragColor = vec4(c, a);
}
`;
