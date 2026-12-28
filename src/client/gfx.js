// Renderer, HDR pipeline (MSAA scene -> bloom -> grade) and the shared material patch.
import * as THREE from 'three';
import { PX, PZ, REACH, START_FRONT } from '../shared/config.js';

// The light. Each city in shared/maps.js names one of these. over: how much of the sky is cloud.
export const LOOKS = {
  night: { sun: [-0.62, 0.62, 0.34], light: [0.50, 0.68, 1.0], power: 4.6, sky: [0.30, 0.42, 0.80], ground: [0.12, 0.15, 0.25], hemi: 1.9, env: 1.15, fog: [0.020, 0.047, 0.125], fogSun: [0.05, 0.13, 0.32], dens: 0.0078, windows: 1.0, exposure: 1.12,
    zen: [0.008, 0.018, 0.05], mid: [0.022, 0.05, 0.12], hor: [0.05, 0.115, 0.24], horSun: [0.10, 0.23, 0.46], cloud: [0.018, 0.032, 0.07], cloudLit: [0.17, 0.30, 0.55], disk: [7, 9, 12], stars: 1 },
  dusk: { sun: [-0.62, 0.5, -0.42], light: [1, 0.67, 0.4], power: 5.2, sky: [0.42, 0.5, 0.72], ground: [0.32, 0.22, 0.18], hemi: 0.9, env: 0.85, fog: [0.36, 0.30, 0.32], fogSun: [1.5, 0.62, 0.24], dens: 0.0085, windows: 0.8, exposure: 0.92,
    zen: [0.075, 0.13, 0.25], mid: [0.30, 0.31, 0.42], hor: [0.42, 0.33, 0.36], horSun: [1.55, 0.62, 0.22], cloud: [0.16, 0.14, 0.2], cloudLit: [1.7, 0.78, 0.4], disk: [26, 15, 7.5], stars: 0 },
  day: { sun: [-0.5, 0.75, 0.3], light: [0.95, 0.97, 1.0], power: 3.6, sky: [0.75, 0.82, 0.95], ground: [0.4, 0.4, 0.42], hemi: 1.6, env: 0.8, fog: [0.62, 0.68, 0.76], fogSun: [0.8, 0.82, 0.85], dens: 0.007, windows: 0.25, exposure: 0.8,
    zen: [0.32, 0.45, 0.68], mid: [0.55, 0.64, 0.78], hor: [0.75, 0.79, 0.85], horSun: [0.85, 0.87, 0.9], cloud: [0.6, 0.64, 0.7], cloudLit: [1.0, 1.02, 1.05], disk: [8, 8, 8], stars: 0 },
  desert: { sun: [-0.7, 0.34, -0.42], light: [1, 0.62, 0.36], power: 5.4, sky: [0.44, 0.42, 0.74], ground: [0.40, 0.24, 0.16], hemi: 1.05, env: 0.85, fog: [0.30, 0.19, 0.22], fogSun: [1.35, 0.52, 0.2], dens: 0.0058, high: 0.0033, windows: 1.0, exposure: 0.92,
    zen: [0.045, 0.065, 0.19], mid: [0.24, 0.19, 0.36], hor: [0.52, 0.28, 0.27], horSun: [1.6, 0.6, 0.2], cloud: [0.17, 0.11, 0.19], cloudLit: [1.7, 0.62, 0.34], disk: [26, 14, 6.5], stars: 0.5 },
  snow: { sun: [0.45, 0.66, -0.4], light: [0.62, 0.76, 1.0], power: 2.5, sky: [0.42, 0.53, 0.78], ground: [0.34, 0.41, 0.56], hemi: 1.7, env: 0.9, fog: [0.105, 0.155, 0.245], fogSun: [0.17, 0.23, 0.34], dens: 0.0135, high: 0.0052, windows: 1.0, exposure: 0.95, over: 0.3,
    zen: [0.05, 0.075, 0.13], mid: [0.085, 0.125, 0.2], hor: [0.12, 0.175, 0.27], horSun: [0.17, 0.23, 0.33], cloud: [0.075, 0.105, 0.165], cloudLit: [0.17, 0.225, 0.32], disk: [0.6, 0.7, 0.9], stars: 0 },
  sunset: { sun: [0.72, 0.3, 0.42], light: [1, 0.52, 0.44], power: 4.8, sky: [0.52, 0.42, 0.82], ground: [0.36, 0.2, 0.3], hemi: 1.15, env: 0.9, fog: [0.30, 0.17, 0.33], fogSun: [1.45, 0.45, 0.42], dens: 0.0066, high: 0.0035, windows: 0.9, exposure: 0.95,
    zen: [0.05, 0.075, 0.25], mid: [0.30, 0.17, 0.42], hor: [0.62, 0.28, 0.42], horSun: [1.7, 0.55, 0.36], cloud: [0.2, 0.11, 0.25], cloudLit: [1.7, 0.56, 0.62], disk: [26, 12, 8], stars: 0 },
  fog: { sun: [-0.4, 0.72, 0.38], light: [0.70, 0.84, 0.92], power: 1.9, sky: [0.44, 0.54, 0.60], ground: [0.2, 0.23, 0.25], hemi: 1.6, env: 1.0, fog: [0.085, 0.115, 0.13], fogSun: [0.14, 0.18, 0.2], dens: 0.0155, high: 0.0062, windows: 1.1, exposure: 1.12, over: 0.32,
    zen: [0.045, 0.06, 0.07], mid: [0.07, 0.095, 0.108], hor: [0.095, 0.13, 0.145], horSun: [0.15, 0.19, 0.21], cloud: [0.05, 0.068, 0.078], cloudLit: [0.13, 0.17, 0.19], disk: [0.5, 0.6, 0.65], stars: 0 },
};
const asked = new URLSearchParams(globalThis.location?.search || '').get('look');
const LOOK = LOOKS.night;
const c3 = a => new THREE.Color(...a);
export const SUN = new THREE.Vector3(...LOOK.sun).normalize();
export const HUMAN = new THREE.Color(0.10, 0.52, 1.0), INFECTED = new THREE.Color(0.18, 1.0, 0.10); // blue holds, green spreads
export const U = { // uniforms shared by every patched material
  uTime: { value: 0 }, uReach: { value: new THREE.Vector4().setScalar(REACH[START_FRONT]) }, uSun: { value: SUN }, uFogSun: { value: c3(LOOK.fogSun) }, uAlt: { value: 0 }, uHeat: { value: 0 }, uNoise: { value: null }, uWin: { value: LOOK.windows },
  kZen: { value: c3(LOOK.zen) }, kMid: { value: c3(LOOK.mid) }, kHor: { value: c3(LOOK.hor) }, kHorSun: { value: c3(LOOK.horSun) }, kCloud: { value: c3(LOOK.cloud) }, kCloudLit: { value: c3(LOOK.cloudLit) }, kDisk: { value: c3(LOOK.disk) }, kStars: { value: LOOK.stars }, kOver: { value: 0 },
  uCover: { value: new THREE.Vector4() }, uWet: { value: 1 }, uTone: { value: new THREE.Color(1, 1, 1) }, // what lies on the ground in this city: see cover, wet and ground in shared/maps.js
};

export const QUALITY = {
  low: { scale: 0.7, msaa: 0, shadow: 1024, bloom: true, rays: false, lights: 1, parts: 500, far: 45 },
  medium: { scale: 1, msaa: 2, shadow: 2048, bloom: true, rays: true, lights: 2, parts: 900, far: 60 },
  high: { scale: 1.25, msaa: 4, shadow: 3072, bloom: true, rays: true, lights: 3, parts: 1400, far: 75 },
};

function noiseTexture() {
  const n = 256, d = new Uint8Array(n * n * 4);
  const lat = (s, seed) => { const g = new Float32Array(s * s); let a = seed; for (let i = 0; i < g.length; i++) { a = (a * 16807) % 2147483647; g[i] = a / 2147483647; } return g; };
  const layers = [[8, 0.5], [16, 0.27], [32, 0.15], [64, 0.08]].map(([s, w], i) => [s, w, lat(s, 77 + i * 991), lat(s, 5077 + i * 331)]);
  const smp = (g, s, x, y) => { const fx = x * s, fy = y * s, ix = fx | 0, iy = fy | 0; let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = g[iy % s * s + ix % s], b = g[iy % s * s + (ix + 1) % s], c = g[(iy + 1) % s * s + ix % s], e = g[(iy + 1) % s * s + (ix + 1) % s]; return (a + (b - a) * u) * (1 - v) + (c + (e - c) * u) * v; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let a = 0, b = 0; for (const [s, w, g, h] of layers) { a += smp(g, s, x / n, y / n) * w; b += smp(h, s, x / n, y / n) * w; }
    const i = (y * n + x) * 4; d[i] = a * 255; d[i + 1] = b * 255; d[i + 2] = Math.random() * 255; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// Meters inside held ground, negative once infected. Same sum as held() in config.js. uReach is north, east, south, west.
export const HELD = `uniform vec4 uReach; float held(vec2 p) { vec2 q = abs(p) / vec2(${PX}.0, ${PZ}.0); float k = smoothstep(-0.3, 0.3, (q.x - q.y) / (q.x + q.y + 1e-4));
  float R = mix(p.y > 0.0 ? uReach.z : uReach.x, p.x > 0.0 ? uReach.y : uReach.w, k); q *= q; q *= q; return (R - sqrt(sqrt(q.x + q.y))) * 43.0; }`;

// Adds sun-tinted height fog to a standard material, plus infection growth when asked.
// extra: { infect, uniforms, vPars, vNormal, vPos, vMain, fPars, color, normal, rough, emissive }
export function patch(mat, extra = {}) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, extra.uniforms || {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;\n${extra.vPars || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wPos = instanceMatrix * wPos;
        #endif
        vW = (modelMatrix * wPos).xyz;\n${extra.vMain || ''}`);
    if (extra.vNormal) sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', extra.vNormal); if (extra.vPos) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', extra.vPos);
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform float uTime, uAlt, uWin, uHeat, uWet; uniform vec3 uSun, uFogSun, uTone; uniform vec4 uCover; uniform sampler2D uNoise;\n${HELD}\nfloat infect, sick, cov; vec3 pw;\n${extra.fPars || ''}`);
    f = f.replace('#include <color_fragment>', `#include <color_fragment>
      infect = sick = cov = 0.0; pw = floor((vW + 0.0137) * 14.0) / 14.0; // world locked pixel grid
      ${extra.infect ? `{ vec2 nz = texture2D(uNoise, pw.xz * 0.016 + pw.y * 0.021).rg;
        float veins = 1.0 - abs(texture2D(uNoise, pw.xz * 0.055 + vec2(pw.y * 0.07, -pw.y * 0.05)).g * 2.0 - 1.0);
        infect = smoothstep(6.0, -10.0, held(vW.xz) + (nz.r - 0.5) * 50.0) * smoothstep(3.2, 0.2, vW.y - (nz.g - 0.46) * 9.0) * smoothstep(0.47, 0.62, nz.g); // GREEN: raise the last two numbers for less, lower them for more
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.040, 0.022) * (0.6 + veins), infect * 0.9);
        sick = infect; infect *= pow(veins, 30.0); }` : ''}
      ${extra.color || ''}
      ${extra.cover ? `if (uCover.a > 0.0) { vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix); float cn = texture2D(uNoise, pw.xz * 0.09 + pw.y * 0.03).g; // snow or sand on everything that faces up
        cov = uCover.a * smoothstep(0.35, 0.75, wn.y) * smoothstep(0.5 - uCover.a * 0.35, 1.4 - uCover.a * 1.15, cn + 0.12) * (1.0 - sick * 0.7); diffuseColor.rgb = mix(diffuseColor.rgb, uCover.rgb * (0.8 + 0.4 * cn), cov); }` : ''}`);
    if (extra.normal) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${extra.normal}`);
    if (extra.rough) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${extra.rough}`);
    f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(0.22, 1.9, 0.14) * infect * (0.26 + uAlt * 0.1) * (1.0 - uHeat * 0.85) * (0.65 + 0.35 * sin(uTime * 2.2 + vW.x * 0.3 + vW.z * 0.2));
      ${extra.emissive || ''}`);
    f = f.replace('#include <fog_fragment>', `#ifdef USE_FOG
      { vec3 vd = vW - cameraPosition; float dist = length(vd); vd /= dist;
        float ff = 1.0 - exp(-pow(dist * fogDensity, 1.35)); ff *= mix(1.0, smoothstep(70.0, 0.0, vW.y), 0.55);
        ff *= 1.0 - uAlt * 0.86;
        float sg = pow(max(dot(vd, uSun), 0.0), 5.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uFogSun, sg * 0.75), ff); }
      #endif`);
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => JSON.stringify([extra.infect, extra.cover, extra.vPars, extra.vNormal, extra.vPos, extra.vMain, extra.fPars, extra.color, extra.normal, extra.rough, extra.emissive]);
  return mat;
}

export const SKY_FRAG = /* glsl */`
  varying vec3 vDir; uniform vec3 uSun, kZen, kMid, kHor, kHorSun, kCloud, kCloudLit, kDisk; uniform float kStars, kOver; uniform float uTime; uniform sampler2D uNoise;
  float fbm(vec2 p) { return texture2D(uNoise, p).r * 0.62 + texture2D(uNoise, p * 2.7 + 0.3).g * 0.38; }
  void main() {
    vec3 d = normalize(vDir); float h = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
    float az = max(dot(normalize(d.xz + 1e-5), normalize(uSun.xz)), 0.0);
    vec3 hor = mix(kHor, kHorSun, az * az * 0.85);
    vec3 c = mix(hor, kMid, smoothstep(0.0, 0.28, h)); c = mix(c, kZen, smoothstep(0.18, 0.8, h));
    c += kHorSun * pow(s, 9.0) * 0.55 + kDisk * 0.06 * pow(s, 90.0);
    vec2 uv = d.xz / (h + 0.16) * 0.052 + uTime * 0.0007;
    float n = fbm(uv), cl = smoothstep(0.47 - kOver, 0.72 - kOver, n) * smoothstep(0.02, 0.2, d.y);
    vec2 sg = floor(d.xz / (d.y + 0.35) * 260.0); float st = fract(sin(dot(sg, vec2(12.9898, 78.233))) * 43758.5453);
    c += vec3(0.7, 0.85, 1.0) * step(0.9975, st) * fract(st * 971.0) * smoothstep(0.05, 0.4, d.y) * kStars * (1.0 - cl);
    float lit = clamp((n - fbm(uv + uSun.xz * 0.012)) * 7.0 + 0.45, 0.0, 1.0);
    c = mix(c, mix(kCloud, kCloudLit, lit * (0.35 + 0.65 * pow(s, 1.5))), cl * 0.82);
    c += kDisk * smoothstep(0.9990, 0.9994, s) * (1.0 - cl * 0.7);
    c = mix(c, kHor * 0.5, smoothstep(0.0, -0.2, d.y));
    gl_FragColor = vec4(c, 1.0);
  }`;

const quadVS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: quadVS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });

export class Gfx {
  constructor(canvas, quality) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.r.autoClear = false; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.info.autoReset = false;
    U.uNoise.value = noiseTexture();
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2(c3(LOOK.fog), LOOK.dens);
    this.vm = new THREE.Scene(); // weapon layer, drawn after depth is cleared
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.08, 900);
    this.vmCamera = new THREE.PerspectiveCamera(55, 1, 0.01, 10);

    const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U, vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: SKY_FRAG }));
    sky.frustumCulled = false; sky.renderOrder = -10; this.sky = sky;
    this.scene.add(sky);

    this.sun = new THREE.DirectionalLight(c3(LOOK.light), LOOK.power); this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(c3(LOOK.sky), c3(LOOK.ground), LOOK.hemi); this.scene.add(this.hemi);
    const vs = this.vmSun = new THREE.DirectionalLight(c3(LOOK.light), LOOK.power * 1.7); vs.position.set(-2, 3, 1.5); this.rim = new THREE.DirectionalLight(0x4aa8ff, 0); this.rim.position.set(1.5, 1.2, -2); this.key = new THREE.DirectionalLight(0xdfeeff, 0); this.key.position.set(-1, 2.2, 2.5); this.vm.add(this.rim, this.key); this.vmHemi = new THREE.HemisphereLight(c3(LOOK.sky), c3(LOOK.ground), LOOK.hemi * 1.7); this.vm.add(vs, this.vmHemi);
    this.vmFlash = new THREE.PointLight(0xffb060, 0, 3); this.vm.add(this.vmFlash);

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; this.quad = quad; this.qs = new THREE.Scene(); this.qs.add(quad); this.qc = new THREE.Camera();
    const T = () => ({ value: null });
    this.down = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(40.0)); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= max(l - 1.05, 0.0) / max(l, 1e-4); c /= 1.0 + l * 0.04; } return c; }
      void main(){ vec3 c = s(vec2(0)) * 0.25 + (s(vec2(-1,-1)) + s(vec2(1,-1)) + s(vec2(-1,1)) + s(vec2(1,1))) * 0.125 + (s(vec2(-2,0)) + s(vec2(2,0)) + s(vec2(0,-2)) + s(vec2(0,2))) * 0.0625; gl_FragColor = vec4(c, 1.0); }`, { t: T(), px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = pass(`varying vec2 vUv; uniform sampler2D t, b; uniform vec2 px; uniform float k;
      void main(){ vec3 c = texture2D(t, vUv).rgb * 4.0; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) if (i != 0 || j != 0) c += texture2D(t, vUv + vec2(i, j) * px).rgb * ((i == 0 || j == 0) ? 2.0 : 1.0); gl_FragColor = vec4(c / 16.0 * k + texture2D(b, vUv).rgb, 1.0); }`, { t: T(), b: T(), px: { value: new THREE.Vector2() }, k: { value: 0.85 } });
    this.final = pass(`varying vec2 vUv; uniform sampler2D t, bl; uniform float bloom, hurt, time, warp, low, gray, thermal, expo; uniform vec3 sunP; uniform vec2 res;
      vec3 aces(vec3 v){ v = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777) * v; vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; v = a / b; return clamp(mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602) * v, 0.0, 1.0); }
      void main(){
        vec2 q = vUv - 0.5; float r2 = dot(q, q); vec3 c;
        if (warp > 0.002) { c = vec3(0.0); for (int i = 0; i < 9; i++) c += texture2D(t, 0.5 + q * (1.0 - warp * float(i) / 9.0)).rgb; c /= 9.0; }
        else { vec2 ca = q * r2 * (0.0035 + hurt * 0.03); c = vec3(texture2D(t, vUv + ca).r, texture2D(t, vUv).g, texture2D(t, vUv - ca).b); }
        c = min(c, vec3(60.0));
        c += texture2D(bl, vUv).rgb * bloom;
        #ifdef RAYS
          if (sunP.z > 0.0) { vec2 st = (sunP.xy - vUv) / 20.0; vec2 p = vUv + st * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); vec3 g = vec3(0.0); float w = 1.0; for (int i = 0; i < 18; i++) { g += texture2D(bl, p).rgb * w; w *= 0.93; p += st; } c += min(g, vec3(30.0)) * 0.014 * sunP.z; }
        #endif
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(c, vec3(l), gray); c *= expo;
        c = aces(c);
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
        l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c += (vec3(-0.010, 0.000, 0.030) * (1.0 - l) + vec3(0.012, 0.008, -0.004) * l);
        c *= 1.0 - r2 * 0.75;
        if (thermal > 0.5) { float th = clamp(l * 1.25, 0.0, 1.0); c = mix(vec3(0.01, 0.03, 0.05), vec3(0.75, 0.92, 1.0), th) * (0.92 + 0.08 * sin(gl_FragCoord.y * 1.6)); }
        c = mix(c, vec3(0.30, 0.012, 0.004), smoothstep(0.10, 0.55, r2) * clamp(hurt * 0.75 + low * (0.38 + 0.12 * sin(time * 5.0)), 0.0, 0.85));
        c = pow(max(c, 0.0), vec3(1.0 / 2.2));
        c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.022;
        gl_FragColor = vec4(c, 1.0); }`, { t: T(), bl: T(), bloom: { value: 0.5 }, hurt: { value: 0 }, low: { value: 0 }, gray: { value: 0 }, thermal: { value: 0 }, expo: { value: LOOK.exposure }, time: U.uTime, warp: { value: 0 }, sunP: { value: new THREE.Vector3() }, res: { value: new THREE.Vector2() } });
    this.feed = null; // set to a Feed to see through the drone's camera
    this.dyn = 1; this.frameMs = 12; this.setQuality(quality); this.setCity();
    this.v = new THREE.Vector3(); this.sunPos = new THREE.Vector3();
  }

  // Relights everything for a city from shared/maps.js.
  setCity(M = {}) {
    const K = LOOKS[asked] || LOOKS[M.look] || LOOK, set = (u, v) => U[u].value.setRGB(...v); SUN.set(...K.sun).normalize(); for (const [u, k] of [['uFogSun', 'fogSun'], ['kZen', 'zen'], ['kMid', 'mid'], ['kHor', 'hor'], ['kHorSun', 'horSun'], ['kCloud', 'cloud'], ['kCloudLit', 'cloudLit'], ['kDisk', 'disk']]) set(u, K[k]);
    set('uTone', M.ground || [1, 1, 1]); U.uCover.value.set(...(M.cover || [0, 0, 0, 0])); U.uWet.value = M.wet ?? 1; U.uWin.value = K.windows; U.kStars.value = K.stars; U.kOver.value = K.over || 0; this.final.uniforms.expo.value = K.exposure;
    this.scene.fog.color.setRGB(...K.fog); this.dens = [K.dens, K.high ?? K.dens]; for (const [l, k] of [[this.sun, 1], [this.vmSun, 1.7]]) { l.color.setRGB(...K.light); l.intensity = K.power * k; } for (const [l, k] of [[this.hemi, 1], [this.vmHemi, 1.7]]) { l.color.setRGB(...K.sky); l.groundColor.setRGB(...K.ground); l.intensity = K.hemi * k; }
    const es = new THREE.Scene(), pm = new THREE.PMREMGenerator(this.r), old = this.env; this.sky.position.set(0, 0, 0); es.add(this.sky); this.env = pm.fromScene(es, 0, 1, 1000); this.scene.add(this.sky); pm.dispose(); old?.dispose();
    this.scene.environment = this.vm.environment = this.env.texture; this.scene.environmentIntensity = K.env; this.vm.environmentIntensity = K.env * 2.4;
  }

  setQuality(q) {
    this.qName = QUALITY[q] ? q : 'medium'; this.q = QUALITY[this.qName];
    const s = this.sun; s.castShadow = true; s.shadow.mapSize.set(this.q.shadow, this.q.shadow); if (s.shadow.map) { s.shadow.map.dispose(); s.shadow.map = null; }
    const e = this.q.far; Object.assign(s.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 320 }); s.shadow.camera.updateProjectionMatrix(); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.05;
    this.final.defines = this.q.rays ? { RAYS: 1 } : {}; this.final.needsUpdate = true;
    this.resize(true);
  }

  resize(force) {
    const w = innerWidth, h = innerHeight, k = Math.min(this.q.scale, (window.devicePixelRatio || 1) * (this.qName === 'high' ? 1 : 1)) * this.dyn;
    const pw = Math.max(320, Math.round(w * k)), ph = Math.max(180, Math.round(h * k));
    if (!force && pw === this.pw && ph === this.ph) return;
    this.pw = pw; this.ph = ph; this.r.setPixelRatio(1); this.r.setSize(pw, ph, false);
    this.camera.aspect = this.vmCamera.aspect = w / h; this.camera.updateProjectionMatrix(); this.vmCamera.updateProjectionMatrix();
    for (const t of this.targets || []) t.dispose();
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(pw, ph, { ...o, depthBuffer: true, samples: this.q.msaa });
    this.mips = []; this.ups = [];
    let mw = pw, mh = ph; for (let i = 0; i < 6; i++) { mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1); this.mips.push(new THREE.WebGLRenderTarget(mw, mh, o)); if (i < 5) this.ups.push(new THREE.WebGLRenderTarget(mw, mh, o)); }
    this.targets = [this.rt, ...this.mips, ...this.ups];
  }

  // Drops internal resolution when the GPU cannot keep up, raises it again when it can.
  adapt(ms) {
    if (ms > 200) return;
    this.frameMs += (ms - this.frameMs) * 0.05; this.adT = (this.adT || 0) + ms;
    if (this.adT < 1200) return;
    this.adT = 0; const was = this.dyn;
    if (this.frameMs > 20) this.dyn = Math.max(0.5, this.dyn - 0.12); else if (this.frameMs < 17.2 && this.dyn < 1) this.dyn = Math.min(1, this.dyn + 0.04);
    if (was !== this.dyn && Math.abs(was - this.dyn) > 0.03) this.resize();
  }

  draw(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }

  render(focus, showVm) {
    const r = this.r, cam = this.camera; r.info.reset();
    // Shadow box follows the action, snapped to texels so edges do not crawl.
    const e = this.q.far, tx = e * 2 / this.q.shadow, f = this.v.copy(focus);
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN).normalize(), up = new THREE.Vector3().crossVectors(SUN, right);
    const a = Math.round(f.dot(right) / tx) * tx, b = Math.round(f.dot(up) / tx) * tx, c = f.dot(SUN);
    f.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(SUN, c);
    this.sun.target.position.copy(f); this.sun.position.copy(f).addScaledVector(SUN, 150);
    this.sky.position.copy(cam.position);
    this.scene.fog.density = THREE.MathUtils.lerp(...this.dens, THREE.MathUtils.smoothstep(cam.position.y, 14, 60)); // thinner from the air, so a pilot can see the streets
    r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, cam);
    if (showVm) { r.clearDepth(); r.shadowMap.autoUpdate = false; r.render(this.vm, this.vmCamera); r.shadowMap.autoUpdate = true; }
    const D = this.down.uniforms, P = this.up.uniforms;
    let src = this.rt; for (let i = 0; i < 6; i++) { D.t.value = src.texture; D.px.value.set(1 / src.width, 1 / src.height); D.first.value = i === 0 ? 1 : 0; this.draw(this.down, this.mips[i]); src = this.mips[i]; }
    for (let i = 4; i >= 0; i--) { P.t.value = src.texture; P.b.value = this.mips[i].texture; P.px.value.set(1 / src.width, 1 / src.height); this.draw(this.up, this.ups[i]); src = this.ups[i]; }
    const F = this.final.uniforms; F.t.value = this.rt.texture; F.bl.value = this.ups[0].texture; F.bloom.value = 0.42;
    this.sunPos.copy(SUN).multiplyScalar(500).add(cam.position).project(cam); const vis = this.sunPos.z < 1 ? Math.max(0, 1 - Math.max(Math.abs(this.sunPos.x), Math.abs(this.sunPos.y)) * 0.55) : 0;
    F.sunP.value.set(this.sunPos.x * 0.5 + 0.5, this.sunPos.y * 0.5 + 0.5, vis);
    if (this.feed) { this.feed.size(cam.aspect); this.draw(this.final, this.feed.rt); this.draw(this.feed.ready(U.uTime.value), null); } else this.draw(this.final, null);
  }
}
