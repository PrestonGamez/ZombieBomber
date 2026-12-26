// What the zombies look like. Bodies are built here in code and painted pixel by pixel into one texture.
import * as THREE from 'three';
import { mergeGeometries } from 'three';
import { ZTYPES } from '../shared/config.js';
import { BONE } from './horde.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rgb = h => [h >> 16 & 255, h >> 8 & 255, h & 255];
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, z) => { const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z); let u = x - a, v = y - b, w = z - c; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); const h = (i, j, k) => hash(a + i, b + j, c + k); return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v), mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v), w); };
const fbm = (p, k, o = 0) => noise(p[0] * k + o, p[1] * k + o * 1.7, p[2] * k + o * 0.6) * 0.6 + noise(p[0] * k * 2.2 + o, p[1] * k * 2.2, p[2] * k * 2.2 + o) * 0.4;

// ---- palettes, dark to light. Edit these to recolor every zombie at once. -------------------------
const R = (...h) => h.map(rgb);
const SKIN = R(0x352923, 0x59483e, 0x7f6d5d, 0xa3937f, 0xc0b59d, 0xd8d2bc), FLESH = R(0x24070a, 0x48100f, 0x74201a, 0x9a3b2c), BLOOD = R(0x1c0405, 0x380808, 0x570d0b, 0x74140f), BONES = R(0x5b4f3c, 0x8d8064, 0xbcb08d, 0xded5b6);
const CLOTH = R(0x4a4a4c, 0x707072, 0x99999b, 0xbdbdbf, 0xdededf), BRUISE = R(0x231a26, 0x3d2c3d, 0x5a4453, 0x7a6169), SORE = R(0x43343a, 0x634c50, 0x866b69, 0xa58a80, 0xbca596), HAIR = R(0x0d0a09, 0x1c1512, 0x2e231c, 0x44352a), RAW = R(0x22090a, 0x451513, 0x6d2620, 0x964335, 0xb9705a, 0xd2a189), LEATHER = R(0x120e0c, 0x241b16, 0x382a21, 0x4d3b2e), CHAR = R(0x070708, 0x111113, 0x1d1c1f, 0x2d2b2d, 0x423e3d), GROW = R(0x0c2410, 0x1a4a1c, 0x348c2a, 0x7ee04a, 0xd6ff9a), STONE = R(0x141b18, 0x25332a, 0x3c5040, 0x5d7859);
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16 - 0.5);
const tone = (r, s, x, y, d = 0.7) => r[clamp(Math.floor(s * r.length + B4[(y & 3) * 4 + (x & 3)] * d), 0, r.length - 1)];

// ---- one texture for everything ------------------------------------------------------------------
class Atlas {
  constructor(w = 1024, h = 1024) { this.w = w; this.h = h; this.c = new Uint8Array(w * h * 4).fill(255); this.m = new Uint8Array(w * h * 4); this.x = this.y = this.row = 0; this.done = new Map(); }
  // fn(x, y, u, v) returns [r, g, b, cloth, glow, skin, hole]
  paint(key, w, h, fn) {
    if (this.done.has(key)) return this.done.get(key); if (this.x + w + 4 > this.w) { this.x = 0; this.y += this.row; this.row = 0; } if (this.y + h + 4 > this.h) throw new Error('zombie atlas is full'); const X = this.x + 2, Y = this.y + 2; this.x += w + 4; this.row = Math.max(this.row, h + 4);
    for (let y = -2; y < h + 2; y++) for (let x = -2; x < w + 2; x++) { const i = ((Y + y) * this.w + X + x) * 4, a = clamp(x, 0, w - 1), b = clamp(y, 0, h - 1), o = fn(a, b, (a + 0.5) / w, (b + 0.5) / h); this.c[i] = o[0]; this.c[i + 1] = o[1]; this.c[i + 2] = o[2]; this.m[i] = (o[3] || 0) * 255; this.m[i + 1] = (o[4] === 1 ? 1 : Math.sqrt(0.11 * (o[4] || 0))) * 255; // the shader squares it, so eyes can burn while veins only smolder
      this.m[i + 2] = (o[5] || 0) * 255; this.m[i + 3] = o[6] ? 0 : 255; }
    const r = { x: X / this.w, y: Y / this.h, w: w / this.w, h: h / this.h }; this.done.set(key, r); return r;
  }
  textures() { const t = (d, srgb) => { const q = new THREE.DataTexture(d, this.w, this.h, THREE.RGBAFormat); q.magFilter = THREE.NearestFilter; q.minFilter = THREE.NearestMipmapLinearFilter; q.generateMipmaps = true; q.anisotropy = 2; if (srgb) q.colorSpace = THREE.SRGBColorSpace; q.needsUpdate = true; return q; }; return { map: t(this.c, true), mask: t(this.m, false) }; }
}

// A stack of rings from top to bottom: [y, half width, half depth, center x, center z]. pow under 1 makes it boxier.
class Loft {
  constructor(rings, pow = 1, shape = null) { this.r = rings; this.pow = pow; this.shape = shape; this.s = [0]; for (let i = 1; i < rings.length; i++) this.s.push(this.s[i - 1] + Math.hypot(rings[i][0] - rings[i - 1][0], (rings[i][1] - rings[i - 1][1]) * 0.7) + 1e-5); this.L = this.s[this.s.length - 1]; }
  at(u, v) { const s = v * this.L, S = this.s; let i = 1; while (i < S.length - 1 && S[i] < s) i++; const t = clamp((s - S[i - 1]) / (S[i] - S[i - 1]), 0, 1), A = this.r[i - 1], B = this.r[i], g = k => mix(A[k] || 0, B[k] || 0, t), a = Math.PI / 2 + u * TAU; let c = Math.cos(a), d = Math.sin(a); if (this.pow !== 1) { c = Math.sign(c) * Math.abs(c) ** this.pow; d = Math.sign(d) * Math.abs(d) ** this.pow; } const p = [g(3) + c * g(1), g(0), g(4) + d * g(2)]; return this.shape ? this.shape(p) : p; }
}
const grow = (rings, k, from = 0, to = 99) => rings.slice(from, to).map(([y, a, b, x, z]) => [y, a + k, b + k, x, z]);
const shift = (rings, x, y, z = 0, s = 1) => rings.map(([a, b, c, d = 0, e = 0]) => [a + y, b, c, d * s + x, e + z]);

class Body {
  constructor(atlas, J, far) { this.A = atlas; this.J = J; this.far = far; this.g = []; }
  push(pos, uv, idx, bind, local) {
    const n = pos.length / 3, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const p1 = new Float32Array(n * 3), p2 = new Float32Array(n * 3), b = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], [b0, b1 = b0, w = 0, slot = 0] = bind(p), j0 = local ? [0, 0, 0] : this.J[b0], j1 = local ? j0 : this.J[b1]; for (let k = 0; k < 3; k++) { p1[i * 3 + k] = p[k] - j0[k]; p2[i * 3 + k] = p[k] - j1[k]; } b.set([b0, b1, w, slot], i * 4); }
    g.setAttribute('position', new THREE.BufferAttribute(p1, 3)); g.setAttribute('aP2', new THREE.BufferAttribute(p2, 3)); g.setAttribute('aB', new THREE.BufferAttribute(b, 4)); g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2)); this.g.push(g); return g;
  }
  loft(L, reg, bind, { seg = 12, rows = 0, cap = true, local = false } = {}) {
    if (this.far) { seg = Math.max(5, Math.round(seg * 0.5)); rows = Math.ceil(rows * 0.5); } let vs = rows ? Array.from({ length: rows + 1 }, (_, i) => i / rows) : L.s.map(s => s / L.L); if (this.far && !rows && vs.length > 4) vs = vs.filter((_, i) => i % 2 === 0 || i === vs.length - 1);
    const pos = [], uv = [], idx = [], W = seg + 1; for (const v of vs) for (let k = 0; k <= seg; k++) { const p = L.at(k / seg, v); pos.push(...p); uv.push(reg.x + reg.w * (0.002 + 0.996 * k / seg), reg.y + reg.h * (0.002 + 0.996 * v)); }
    for (let i = 0; i < vs.length - 1; i++) for (let k = 0; k < seg; k++) { const a = i * W + k; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
    if (cap) for (const [i, f] of [[0, 1], [vs.length - 1, 0]]) { const o = pos.length / 3, q = [0, 0, 0]; for (let k = 0; k < seg; k++) for (let j = 0; j < 3; j++) q[j] += pos[(i * W + k) * 3 + j] / seg; pos.push(...q); uv.push(reg.x + reg.w * 0.5, reg.y + reg.h * (i ? 0.998 : 0.002)); for (let k = 0; k < seg; k++) f ? idx.push(o, i * W + k + 1, i * W + k) : idx.push(o, i * W + k, i * W + k + 1); }
    const g = this.push(pos, uv, idx, bind, local), N = g.attributes.normal; for (let i = 0; i < vs.length; i++) { const a = i * W, b = a + seg, n = [0, 1, 2].map(k => N.array[a * 3 + k] + N.array[b * 3 + k]), l = Math.hypot(...n) || 1; for (const q of [a, b]) N.setXYZ(q, n[0] / l, n[1] / l, n[2] / l); } return g;
  }
  // Rigid bits, placed relative to their bone
  box(w, h, d, reg, [x, y, z], bone, [rx = 0, ry = 0, rz = 0] = [], slot = 0) { const g = new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), n = g.attributes.position.count, uv = []; for (let i = 0; i < n; i++) uv.push(reg.x + reg.w * mix(0.05, 0.95, g.attributes.uv.getX(i)), reg.y + reg.h * mix(0.95, 0.05, g.attributes.uv.getY(i))); return this.push([...g.attributes.position.array], uv, [...g.index.array], () => [bone, bone, 0, slot], true); }
  // A tube along points [x, y, z, radius]
  tube(pts, reg, bone, { n = 4, slot = 0, flat = 1 } = {}) {
    const pos = [], uv = [], idx = [], t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(); if (this.far) { n = 3; if (pts.length > 3) pts = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1); }
    pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); u.set(0, 1, 0); if (Math.abs(t.y) > 0.85) u.set(0, 0, 1); v.crossVectors(t, u).normalize(); u.crossVectors(v, t); for (let k = 0; k <= n; k++) { const q = k / n * TAU, c = Math.cos(q) * p[3], s = Math.sin(q) * p[3] * flat; pos.push(p[0] + v.x * c + u.x * s, p[1] + v.y * c + u.y * s, p[2] + v.z * c + u.z * s); uv.push(reg.x + reg.w * mix(0.02, 0.98, k / n), reg.y + reg.h * mix(0.02, 0.98, i / (pts.length - 1))); } });
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const a = i * (n + 1) + k; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } return this.push(pos, uv, idx, () => [bone, bone, 0, slot], true);
  }
  done() { const g = mergeGeometries(this.g); return g; }
}

// ---- skeleton ------------------------------------------------------------------------------------
// w shoulder width, hip height, limb lengths. The animation in actors.js reads the same numbers.
const joints = ({ w = 0.185, hip = 0.88, spine = 0.55, ua = 0.28, fa = 0.255, th = 0.41, sh = 0.385, hw = 0.095 } = {}) => { const J = []; J[0] = [0, hip, 0]; J[1] = [0, hip + 0.12, 0]; J[2] = [0, hip + spine, 0.012]; J[3] = [0, hip + spine + 0.108, 0]; for (const i of [0, 1]) { const s = i ? 1 : -1, y = hip + spine - 0.095; J[4 + i] = [s * w, y, 0.01]; J[6 + i] = [s * w, y - ua, 0.01]; J[8 + i] = [s * w, y - ua - fa, 0.01]; J[10 + i] = [s * hw, hip, 0]; J[12 + i] = [s * hw, hip - th, 0]; J[14 + i] = [s * hw, hip - th - sh, 0]; } return J; };
// Which two bones a point follows: bones from the top down, and how soft each joint is.
const chain = (J, list, soft = 0.06, slot = 0) => p => { for (let i = 1; i < list.length; i++) { const y = J[list[i]][1]; if (p[1] > y + soft) return [list[i - 1], list[i - 1], 0, slot]; if (p[1] > y - soft) return [list[i - 1], list[i], sstep(y + soft, y - soft, p[1]), slot]; } const b = list[list.length - 1]; return [b, b, 0, slot]; };
const only = (b, slot = 0) => () => [b, b, 0, slot];

// ---- paint ---------------------------------------------------------------------------------------
const wound = (p, x, y, list) => { // returns a color inside a wound, or null
  for (const [cx, cy, cz, r, kind] of list) { const d = Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz) / r + (fbm(p, 34, cx * 50) - 0.5) * 0.9; if (d > 1.15) continue; if (d > 0.88) return [...tone(BLOOD, 0.35 + d * 0.3, x, y), 0, 0, 0]; if (d > 0.55) return [...tone(FLESH, 0.75 - d * 0.3 + (noise(p[0] * 90, p[1] * 40, p[2] * 90) - 0.5) * 0.7, x, y), 0, 0, 0]; if (kind === 'bone') return [...tone(BONES, 0.75 - d * 0.5 + (noise(p[0] * 120, p[1] * 30, 3) - 0.5) * 0.4, x, y), 0, 0, 0]; if (kind === 'ribs') { const f = ((p[1] + Math.abs(p[0]) * 0.45) * 26 % 1 + 1) % 1; return f < 0.5 ? [...tone(BONES, 0.95 - Math.abs(f - 0.22) * 2.2, x, y), 0, 0, 0] : [...tone(FLESH, 0.12 + (f > 0.9 ? 0.2 : 0), x, y), 0, 0, 0]; } return [...tone(FLESH, 0.15 + noise(p[0] * 70, p[1] * 70, p[2] * 70) * 0.35, x, y), 0, 0, 0]; } return null;
};
const skin = (p, x, y, s = 0.62, w = [], pal = SKIN) => {
  const q = wound(p, x, y, w); if (q) return q; const n = fbm(p, 14), k = s + (n - 0.5) * 0.55; if (pal === SKIN && fbm(p, 9, 31) > 0.66) return [...tone(SORE, k - 0.04, x, y, 0.5), 0, 0, 0.8];
  if (pal === RAW) { const m = noise(p[0] * 70 + 20, p[1] * 10, p[2] * 70); return m > 0.8 ? [...tone(BONES, 0.5 + (m - 0.8), x, y), 0, 0, 0] : [...tone(RAW, s - 0.08 + (m - 0.5) * 0.8 + (n - 0.5) * 0.3, x, y, 0.5), 0, 0, 0]; } // no skin left, just muscle and tendon
  const vein = Math.abs(noise(p[0] * 26 + 50, p[1] * 17, p[2] * 26) - 0.5) < 0.022; return [...tone(pal, k - (vein ? 0.2 : 0), x, y, 0.55), 0, 0, 1];
};
const cloth = (p, x, y, o = {}) => { // folds run down the body, dirt gathers low, kind picks the pattern
  const f = noise(p[0] * 26 + 9, p[1] * 7 + p[0] * 8, p[2] * 26), g = fbm(p, 9, 5); let s = (o.s ?? 0.62) + (f - 0.5) * 0.6 + (g - 0.5) * 0.25, c = 1; const ang = Math.atan2(p[0], -p[2]) / TAU * 30;
  if (o.kind === 'plaid') { const a = ((ang % 6) + 6) % 6 < 2, b = ((p[1] * 26 % 3) + 3) % 3 < 1; s -= (a ? 0.2 : 0) + (b ? 0.2 : 0); } if (o.kind === 'stripe') s -= ((p[1] * 14 % 1) + 1) % 1 < 0.42 ? 0.3 : 0; if (o.kind === 'pin') s -= ((ang * 1.5 % 1) + 1) % 1 < 0.3 ? 0.1 : 0;
  if (o.kind === 'denim') { s += Math.abs(p[0] - (p[0] > 0 ? 0.095 : -0.095)) < 0.022 && p[2] < 0 ? 0.14 : 0; s += (hash(x, y, 4) - 0.5) * 0.2; }
  const b = (o.blood ? o.blood(p) : -1) + fbm(p, 24, 12) * 0.9; if (b > 0.62) return [...tone(BLOOD, 0.75 - (b - 0.62) * 0.7, x, y), 0, 0, 0]; if (fbm(p, 7, 77) > 0.66) s -= 0.2; return [...tone(CLOTH, s, x, y, 0.45), c, 0, 0];
};
const spill = (cx, cy, r) => p => (p[2] > 0.02 ? -1 : 0.46 - Math.hypot((p[0] - cx) / r, (p[1] - cy) / (r * (p[1] < cy ? 2.1 : 0.9))) * 0.8); // runs down from the mouth or a wound

// ---- body parts ----------------------------------------------------------------------------------
const CRANIUM = [[0.298, 0.02, 0.028, 0, 0.016], [0.285, 0.05, 0.066, 0, 0.014], [0.255, 0.073, 0.093, 0, 0.012], [0.215, 0.082, 0.105, 0, 0.006], [0.175, 0.08, 0.104, 0, 0.001], [0.135, 0.073, 0.097, 0, -0.006], [0.105, 0.064, 0.086, 0, -0.014], [0.083, 0.052, 0.072, 0, -0.02], [0.074, 0.03, 0.045, 0, -0.02]];
const bump = (d2, k) => k * Math.exp(-d2);
// Brow, eye sockets, cheekbones, sunken cheeks and what is left of the nose. deep: how gaunt.
const face = (jy, deep = 1) => p => {
  const x = p[0], y = p[1] - jy, ax = Math.abs(x); let z = p[2], X = x; const f = sstep(-0.02, -0.07, z);
  z += f * (bump(((ax - 0.034) / 0.019) ** 2 + ((y - 0.17) / 0.015) ** 2, 0.024 * deep) - bump(((ax - 0.028) / 0.03) ** 2 + ((y - 0.199) / 0.009) ** 2, 0.009) - bump(((ax - 0.05) / 0.016) ** 2 + ((y - 0.142) / 0.011) ** 2, 0.009) - bump((x / 0.01) ** 2 + ((y - 0.158) / 0.014) ** 2, 0.011));
  X *= 1 - 0.2 * deep * bump(((y - 0.108) / 0.018) ** 2, 1) * sstep(0.03, -0.05, p[2]); return [X, p[1], z];
};
const headPaint = (jy, o = {}) => (L, q) => (x, y, u, v) => {
  const p = L.at(u, v), X = p[0], Y = p[1] - jy, ax = Math.abs(X), front = p[2] < -0.03, lp = [X, Y, p[2]]; const pal = o.pal || SKIN;
  if (front) {
    const e = Math.hypot((ax - 0.034) / 0.02, (Y - 0.169) / 0.0155); if (e < 0.8) return [...tone(o.pal ? CHAR : BLOOD, 0.05, x, y), 0, e < 0.55 ? 0.22 : 0, 0]; if (e < 1.35) return [...tone(o.pal ? CHAR : BRUISE, 0.2 + (e - 0.8) * 0.5, x, y), 0, 0, 0];
    if (ax < 0.006 + (0.146 - Y) * 0.3 && Y > 0.12 && Y < 0.146) return [18, 9, 9, 0, 0, 0]; if (Y < 0.1 && ax < 0.055) return Y < 0.09 ? [...tone(FLESH, 0.3, x, y), 0, 0, 0] : [...tone(FLESH, 0.5 + (hash(x, y, 1) - 0.5) * 0.4, x, y), 0, 0, 0];
  }
  let s = 0.66 + (front ? -0.1 * bump(((ax - 0.06) / 0.02) ** 2 + ((Y - 0.115) / 0.02) ** 2, 1) * 3 : 0) + (Y - 0.17) * 0.6; if (front && Math.abs(Y - 0.2) < 0.01) s += 0.12; if (front && Y > 0.215 && Math.abs(((Y * 60) % 1) - 0.5) < 0.18) s -= 0.14;
  if (o.paint) { const c = o.paint(lp, x, y, s, front); if (c) return c; } if (o.pal) return skin(lp, x, y, s, o.wounds || [], pal); const b = fbm(lp, 40, 3) - (front ? Math.max(0, Y - 0.095) * 9 + (ax < 0.02 && Y > 0.1 ? 1 : 0) - (X * (o.bloody || 1) > 0.03 ? 0.18 : 0) : 0.6); if (b > 0.42) return [...tone(BLOOD, 0.6, x, y), 0, 0, 0]; return skin(lp, x, y, s, o.wounds || []);
};
function swatches(A) { // plain materials for teeth, bones, buckles
  const flat = (k, r, s = 0.6, d = 0.5, ex = [0, 0, 0]) => A.paint('sw-' + k, 12, 12, (x, y) => [...tone(r, s + (hash(x >> 1, y >> 1, k.length) - 0.5) * d, x, y), ...ex]);
  return { tooth: flat('tooth', BONES, 0.72, 0.5), bone: flat('bone', BONES, 0.6, 0.7), gore: flat('gore', FLESH, 0.4, 0.8), dark: flat('dark', FLESH, 0.02, 0.1), nail: flat('nail', LEATHER, 0.5, 0.6), char: flat('char', CHAR, 0.5, 0.9), eye: A.paint('sw-eye', 6, 6, () => [190, 255, 150, 0, 1, 0]), rope: flat('rope', LEATHER, 0.7, 0.5), cloth: flat('cloth', CLOTH, 0.5, 0.7, [1, 0, 0]),
    pod: A.paint('sw-pod', 40, 24, (x, y, u, v) => { const n = noise(x * 0.33, y * 0.33, 3), k = v < 0.45 ? 0.75 : 0.35; return n > 0.62 ? [214, 255, 154, 0, 0.75, 0] : [...tone(GROW, k * 0.6 + n * 0.35, x, y), 0, 0.18 + (v < 0.4 ? 0.14 : 0), 0]; }), shard: A.paint('sw-shard', 10, 32, (x, y, u, v) => [...tone(GROW, 0.15 + v * 0.85 + (hash(x >> 1, y >> 2, 5) - 0.5) * 0.3, x, y), 0, 0.08 + v * v * 0.62, 0]), bark: A.paint('sw-bark', 24, 24, (x, y) => [...tone(STONE, 0.5 + (noise(x * 0.5, y * 0.16, 8) - 0.5) * 1.3, x, y), 0, hash(x >> 1, y >> 1, 3) > 0.95 ? 0.4 : 0, 0]) };
}
function addHead(B, S, key, o = {}) {
  const J = B.J, jy = J[2][1], L = new Loft(shift(CRANIUM, 0, jy), 0.95, face(jy, o.deep ?? 1)), A = B.A, h = BONE.head;
  B.loft(L, A.paint(key + 'head', 84, 48, headPaint(jy, o)(L)), only(h), { seg: 22, rows: 18 });
  // Neck, then the dark of the throat, then a jaw on its own bone so it can hang and snap
  const nk = o.neck || 1, N = new Loft(shift([[0.11, 0.045 * nk, 0.05 * nk, 0, 0.012], [0.05, 0.048 * nk, 0.05 * nk, 0, 0.016], [-0.01, 0.055 * nk, 0.055 * nk, 0, 0.018], [-0.07, 0.1 * nk, 0.074 * nk, 0, 0.018]], 0, jy)); B.loft(N, A.paint(key + 'neck', 40, 20, (x, y, u, v) => { const p = N.at(u, v), t = Math.abs(((u * 14) % 1) - 0.5) < 0.16 ? -0.13 : 0.04; return skin(p, x, y, 0.52 + t, o.neckWounds || [], o.pal); }), p => [h, BONE.chest, sstep(0.07, -0.05, p[1] - jy)], { seg: 10 });
  const T = new Loft(shift([[0.1, 0.05, 0.062, 0, -0.02], [0.065, 0.05, 0.062, 0, -0.024], [0.03, 0.04, 0.05, 0, -0.03]], 0, jy)); B.loft(T, S.dark, p => [h, BONE.jaw, sstep(0.09, 0.045, p[1] - jy)], { seg: 10 });
  const jw = o.jaw || 1, Q = new Loft([[0.004, 0.06 * jw, 0.066, 0, -0.03], [-0.02, 0.056 * jw, 0.066, 0, -0.032], [-0.042, 0.042 * jw, 0.05, 0, -0.042], [-0.058, 0.018 * jw, 0.024, 0, -0.056]], 0.9); B.loft(Q, A.paint(key + 'jaw', 44, 14, (x, y, u, v) => { const p = Q.at(u, v); if (v < 0.12) return [...tone(FLESH, 0.1, x, y), 0, 0, 0]; if (!o.pal && fbm(p, 40, 9) > 0.42) return [...tone(BLOOD, 0.75, x, y), 0, 0, 0]; return skin(p, x, y, 0.55, [], o.pal); }), only(BONE.jaw), { seg: 14, local: true });
  if (!B.far) for (const i of [-4, -3, -2, -1, 0, 1, 2, 3, 4]) { const a = i * 0.21, bad = hash(i + 9, key.length, 2); if (bad > 0.15) B.box(0.0095, 0.013 + bad * 0.007, 0.006, S.tooth, [Math.sin(a) * 0.05, 0.073, -0.022 - Math.cos(a) * 0.07], h, [0.05, -a, (bad - 0.5) * 0.4]); if (bad < 0.85) B.box(0.009, 0.012 + bad * 0.008, 0.006, S.tooth, [Math.sin(a) * 0.047 * jw, 0.008, -0.034 - Math.cos(a) * 0.056], BONE.jaw, [-0.05, -a, (bad - 0.5) * 0.5]); }
  for (const s of [-1, 1]) if (s !== o.blind) B.box(0.015, 0.011, 0.01, S.eye, [s * 0.034, 0.169, -0.083], h);
}
// Matted hair: a shell over the skull with strands cut out along its edge
function addHair(B, key, { len = 0, side = 1, col = HAIR } = {}) {
  const jy = B.J[2][1], L = new Loft(shift([...grow(CRANIUM, 0.01, 0, 6), ...(len ? [[0.09, 0.078, 0.085, 0, 0.02], [0.09 - len, 0.07, 0.06, 0, 0.045]] : [])], 0, jy)); const k = L.r[0]; k[0] += 0.008;
  B.loft(L, B.A.paint(key + 'hair', 72, len ? 56 : 32, (x, y, u, v) => { const p = L.at(u, v), Y = p[1] - jy, st = hash(x >> 1, 3, 7) * 0.6 + hash(x, 5, 7) * 0.4, ed = p[2] < -0.02 ? 0.232 - st * 0.035 + (p[0] * side > 0.03 ? -0.03 : 0) : p[2] < 0.03 ? 0.165 - st * 0.03 - len * 0.5 : 0.115 - len - st * 0.03; return [...tone(col, 0.55 + (st - 0.5) * 0.5 + (Y - 0.2) * 1.5, x, y, 0.4), 0, 0, 0, Y < ed || (Y < 0.27 && hash(x >> 1, y >> 3, 11) > 0.965)]; }), only(BONE.head), { seg: 16, cap: true });
}
const hangs = J => (i, slotArm = 0) => { const a = [BONE.uaL + i, BONE.faL + i, BONE.haL + i], c = chain(J, a, 0.045, slotArm), y = J[a[0]][1]; return p => (p[1] > y - 0.01 ? [a[0], BONE.chest, sstep(-0.01, 0.075, p[1] - y) * 0.85, slotArm] : c(p)); };
const legs = J => i => { const a = [BONE.thL + i, BONE.shL + i, BONE.ftL + i], c = chain(J, a, 0.06, 1), y = J[a[0]][1]; return p => (p[1] > y - 0.03 ? [a[0], BONE.hips, sstep(-0.03, 0.07, p[1] - y) * 0.8, 1] : c(p)); };
function addHand(B, S, reg, i, claw = 1) { // palm and four curled fingers
  const s = i ? 1 : -1, b = BONE.haL + i, P = new Loft([[0.01, 0.022, 0.016], [-0.03, 0.036, 0.017], [-0.075, 0.04, 0.016], [-0.095, 0.03, 0.012]]); B.loft(P, reg, only(b), { seg: 7, local: true }); if (B.far) return;
  for (let f = 0; f < 4; f++) { const x = (f - 1.5) * 0.019, l = 0.036 + (f === 1 || f === 2 ? 0.008 : 0), sp = (f - 1.5) * 0.007; B.tube([[x, -0.088, 0, 0.0095], [x + sp, -0.088 - l, -0.012, 0.0085], [x + sp * 1.6, -0.088 - l * 1.7 * claw, -0.036 * claw, 0.0065], [x + sp * 1.8, -0.088 - l * 2 * claw, -0.056 * claw, 0.002]], f === 3 ? S.gore : reg, b, { n: 4 }); }
  B.tube([[s * -0.03, -0.03, -0.006, 0.012], [s * -0.052, -0.065, -0.022, 0.0095], [s * -0.05, -0.095, -0.04, 0.003]], reg, b, { n: 4 });
}
function addShoe(B, A, key, i, bare) { const L = new Loft([[0.04, 0.036, 0.042, 0, 0.004], [0.0, 0.042, 0.055, 0, -0.008], [-0.035, 0.046, 0.1, 0, -0.045], [-0.07, 0.05, 0.128, 0, -0.056], [-0.084, 0.048, 0.126, 0, -0.056]], 0.8), k = bare === i; B.loft(L, A.paint(`${key}shoe${k}`, 36, 16, (x, y, u, v) => { const p = L.at(u, v); if (k) return skin(p, x, y, 0.5, [[0, -0.05, -0.12, 0.05]]); return v > 0.82 ? [...tone(LEATHER, 0.05, x, y), 0, 0, 0] : [...tone(LEATHER, 0.55 + (fbm(p, 30) - 0.5) * 0.9, x, y), 0, 0, 0]; }), only(BONE.ftL + i), { seg: 9, local: true }); }

const TORSO = [[0.545, 0.05, 0.05, 0, 0.018], [0.515, 0.1, 0.066, 0, 0.02], [0.48, 0.164, 0.082, 0, 0.016], [0.43, 0.178, 0.1, 0, 0.01], [0.37, 0.176, 0.113, 0, 0], [0.29, 0.166, 0.118, 0, -0.005], [0.21, 0.146, 0.106, 0, -0.002], [0.13, 0.13, 0.092], [0.05, 0.136, 0.097], [-0.01, 0.148, 0.108], [-0.06, 0.142, 0.108], [-0.11, 0.08, 0.08]];
const ARM = [[0.062, 0.022, 0.03, -0.024], [0.04, 0.044, 0.048, -0.008], [0, 0.052, 0.054], [-0.06, 0.049, 0.05], [-0.15, 0.041, 0.043], [-0.23, 0.035, 0.037], [-0.28, 0.038, 0.041], [-0.33, 0.041, 0.04], [-0.4, 0.036, 0.034], [-0.48, 0.027, 0.025], [-0.54, 0.024, 0.02]];
const LEG = [[0.07, 0.066, 0.082, -0.01], [0, 0.092, 0.097], [-0.1, 0.09, 0.094], [-0.22, 0.078, 0.083], [-0.34, 0.067, 0.073], [-0.41, 0.064, 0.071], [-0.48, 0.061, 0.068], [-0.57, 0.062, 0.071, 0, 0.008], [-0.68, 0.058, 0.063, 0, 0.004], [-0.765, 0.062, 0.067]];
const SHANK = [[-0.62, 0.044, 0.05, 0, 0.008], [-0.72, 0.036, 0.04], [-0.8, 0.036, 0.042]];
const reach = (r, k) => r.map(([y, ...q]) => [y < 0 ? y * k : y, ...q]); // longer or shorter limbs
const wide = (r, kx, kz) => r.map(([y, a, b, x = 0, z = 0]) => [y, a * kx, b * kz, x, z]);

// ---- a dead body, dressed and torn up -------------------------------------------------------------
// tw/td torso width and depth, belly adds a gut, aw/lw arm and leg thickness, pal swaps the skin,
// shirt is the pattern (plain, plaid, stripe, pin), wounds are [x, y above the hips, z, size, what shows]
function dead(B, S, key, o) {
  const J = B.J, A = B.A, hy = J[0][1], gut = o.belly || 0, fit = R => wide(R, o.tw || 1, o.td || 1).map(([y, a, b, x, z]) => { const q = gut * bump(((y - 0.17) / 0.17) ** 2, 1); return [y, a * (1 + q * 0.62), b * (1 + q), x, (z || 0) - q * 0.06]; });
  const ak = (J[4][1] - J[8][1]) / 0.535, lk = (J[10][1] - J[14][1]) / 0.795, ARMS = reach(ARM, ak), LEGS = reach(LEG, lk);
  const sk = (p, x, y, s, w) => skin(p, x, y, s, w || [], o.pal || SKIN), vk = o.veins ? 'v' : '', T = new Loft(shift(fit(TORSO), 0, hy), 0.86), arm = hangs(J), leg = legs(J), W = (o.wounds || []).map(([x, y, z, r, k]) => [x, y + hy, z, r, k]);
  const spine = p => [BONE.chest, BONE.hips, sstep(J[1][1] + 0.09, J[1][1] - 0.09, p[1])];
  B.loft(T, A.paint(key + 'torso' + vk, 96, 62, (x, y, u, v) => { const p = T.at(u, v), Y = p[1] - hy, rib = Y > 0.16 && Y < 0.4 ? Math.sin((Y + Math.abs(p[0]) * 0.5) * 150) * 0.13 : 0, col = Math.abs(p[0]) < 0.012 && p[2] < 0 ? -0.12 : 0; const c = sk(p, x, y, 0.56 + rib + col + (Y - 0.25) * 0.4, W); if (o.drip && p[2] < 0 && Y > 0.08) { const n = fbm([p[0], p[1] * 0.4, 1], 40), e = Math.abs(p[0]) - 0.05 - (Y - 0.3) * 0.12 + n * 0.09; if (e < 0) return [...tone(GROW, 0.55 + n * 0.5, x, y), 0, 0.32, 0]; if (e < 0.018) return [...tone(FLESH, 0.4, x, y), 0, 0, 0]; } // acid burned down the chest
    if (gut && p[2] < 0.03 && Y > 0.0 && Y < 0.34) { const f = Math.abs(noise(p[0] * 15 + 7, p[1] * 13, p[2] * 15) - 0.5); if (f < 0.018) return [190, 255, 130, 0, 0.62, 0]; if (f < 0.055) return [...tone(GROW, 0.35, x, y), 0, 0.14, 0]; } // stretched skin splitting over what is inside
    const g = o.veins && glowVein(p, x, y, o.veins); return g || c; }), spine, { seg: 14, rows: gut ? 14 : 0 });
  if (o.shirt) { const H = new Loft(shift(fit(grow([...TORSO.slice(1, 10), [-0.07, 0.158, 0.122], [-0.13, 0.166, 0.132]], 0.014)), 0, hy), 0.86), hem = o.hem ?? -0.09;
    B.loft(H, A.paint(key + 'shirt', 104, 68, (x, y, u, v) => { const p = H.at(u, v), Y = p[1] - hy, n = fbm(p, 30, 21), fr = p[2] < 0; let cut = Y < hem + n * 0.13 - 0.03; for (const [cx, cy, cz, r] of W) if (Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz) < r * (0.7 + n * 0.75)) cut = true; if (Y > 0.508 + (n - 0.5) * 0.012 - (fr ? Math.max(0, 0.085 - Math.abs(p[0])) * 0.85 : 0)) cut = true; if (o.open && fr && Math.abs(p[0] + (Y - 0.2) * 0.12) < 0.035 + (0.4 - Y) * 0.09 + n * 0.03) cut = true; if (n > 0.8 && Y < 0.25) cut = true;
      if (o.tie && fr && !cut) { const tw = 0.012 + (0.45 - Y) * 0.05, tx = p[0] - (0.45 - Y) * 0.07; if (Math.abs(tx) < Math.min(0.026, tw) && Y > 0.07) return [...tone(FLESH, 0.6 + (((x + y) >> 1) % 2 ? 0.2 : 0), x, y), 0, 0, 0]; if (Math.abs(p[0]) < 0.05 && Y > 0.44) return [...tone(CLOTH, 0.95, x, y), 0, 0, 0]; }
      const c = cloth(p, x, y, { kind: o.shirt, s: o.cs, blood: o.blood && (q => o.blood([q[0], q[1] - hy, q[2]])) }); return [c[0], c[1], c[2], c[3], c[4], c[5], cut]; }), spine, { seg: 16, cap: false }); }
  for (const i of [0, 1]) { const s = i ? 1 : -1, k = o.aw || 1, L = new Loft(shift(wide(ARMS, k, k), J[4 + i][0], J[4 + i][1], 0.01, s)), aw = o.boneArm === i ? [[J[6 + i][0], J[6 + i][1] - 0.13, -0.02, 0.09, 'bone']] : [[J[6 + i][0] + s * 0.03, J[6 + i][1] + 0.08 * (i ? 1 : -1.4), 0, 0.045]];
    if (o.boneArm === i) L.r.forEach(r => { const d = r[0] - J[6 + i][1]; if (d < -0.06 && d > -0.22) { r[1] *= 0.55; r[2] *= 0.6; } });
    B.loft(L, A.paint(`${key}arm${i}${vk}`, 34, 62, (x, y, u, v) => { const p = L.at(u, v), g = o.veins && glowVein(p, x, y, o.veins); return g || sk(p, x, y, 0.56 + (o.boneArm === i ? 0 : (0.5 - v) * 0.1) - (v > 0.8 ? (v - 0.8) * 1.4 : 0), aw); }), arm(i), { seg: 9 }); addHand(B, S, A.paint(key + 'hand', 20, 14, (x, y) => sk([x * 0.012, y * 0.012, 0.4], x, y, 0.4, [[0.12, 0.1, 0.4, 0.07]])), i, o.claw || 1);
    const cut = (o.sleeve || [0.17, 0.24])[i]; if (o.shirt && cut) { const Q = new Loft(shift(grow(wide(ARMS, k, k), 0.013, 0, 8), J[4 + i][0], J[4 + i][1], 0.01, s)); B.loft(Q, A.paint(`${key}sl${i}`, 38, 40, (x, y, u, v) => { const p = Q.at(u, v), c = cloth(p, x, y, { kind: o.shirt === 'plaid' ? 'plaid' : o.shirt === 'stripe' ? 'stripe' : '', s: o.cs }), n = fbm(p, 34, 4); return [c[0], c[1], c[2], c[3], c[4], c[5], J[4 + i][1] - p[1] > cut - n * 0.09 || n > 0.8]; }), arm(i), { seg: 10, cap: true }); }
    const lw = o.lw || 1, P = new Loft(shift(wide(LEGS, lw, lw), J[10 + i][0], J[10 + i][1], 0, s)), rip = [[J[12 + i][0], J[12 + i][1] + (i ? 0.02 : -0.16), -0.06, i ? 0.075 : 0.05]], len = o.shorts || (o.cuff || [0.74, 0.66])[i];
    B.loft(P, A.paint(`${key}leg${i}`, 52, 82, (x, y, u, v) => { const p = P.at(u, v), n = fbm(p, 30, 8), d = Math.hypot(p[0] - rip[0][0], p[1] - rip[0][1], p[2] - rip[0][2]); if (d < rip[0][3] * (0.7 + n * 0.6)) return sk(p, x, y, 0.5, [[rip[0][0], rip[0][1], rip[0][2], rip[0][3] * 0.55]]); const c = cloth(p, x, y, { kind: 'denim', s: 0.5 - (p[1] < 0.25 ? (0.25 - p[1]) * 0.9 : 0) }); return [c[0], c[1], c[2], c[3], c[4], c[5], J[10 + i][1] - p[1] > len + n * 0.1 - 0.05]; }), leg(i), { seg: 11, cap: false });
    const K = new Loft(shift(reach(o.shorts ? [[0, 0.084, 0.09], [-0.12, 0.08, 0.086], [-0.3, 0.056, 0.062], [-0.41, 0.05, 0.055], [-0.55, 0.05, 0.057, 0, 0.01], ...SHANK.slice(1)] : SHANK, lk), J[10 + i][0], J[10 + i][1], 0, s)); B.loft(K, A.paint(`${key}shank${i}`, 28, 30, (x, y, u, v) => sk(K.at(u, v), x, y, 0.5, [[J[12 + i][0], J[12 + i][1] - 0.27, -0.03, 0.05, i ? 'bone' : '']])), leg(i), { seg: 8, cap: false }); addShoe(B, A, key, i, o.bare); }
  const pel = new Loft(shift(fit([[0.045, 0.148, 0.11], [0.02, 0.154, 0.116], [-0.03, 0.158, 0.122], [-0.08, 0.13, 0.11], [-0.12, 0.05, 0.07]]), 0, hy), 0.86); B.loft(pel, A.paint(key + 'pelvis', 72, 18, (x, y, u, v) => { const p = pel.at(u, v); if (v < 0.2) return Math.abs(p[0]) < 0.018 && p[2] < 0 ? [...tone(CHAR, 0.95, x, y), 0, 0, 0] : [...tone(LEATHER, 0.4, x, y), 0, 0, 0]; return cloth(p, x, y, { kind: 'denim', s: 0.48 }); }), only(BONE.hips, 1), { seg: 12, cap: false });
  if (!B.far && o.guts) for (const [x, l] of [[0.02, 0.17], [0.045, 0.23], [-0.01, 0.12]]) B.tube([[x, 0.12, -0.08, 0.014], [x + 0.01, 0.06, -0.125, 0.016], [x, -0.02, -0.13, 0.014], [x + 0.012, -0.02 - l * 0.5, -0.12, 0.013], [x, -l, -0.115, 0.006]], S.gore, BONE.hips, { n: 5 });
  if (o.skirt) { const Q = new Loft(shift([[0.12, 0.146, 0.108], [0.02, 0.17, 0.134], [-0.14, 0.2, 0.17], [-0.34, 0.215, 0.19], [-0.52, 0.23, 0.205]], 0, hy)); B.loft(Q, A.paint(key + 'skirt', 96, 56, (x, y, u, v) => { const p = Q.at(u, v), n = fbm(p, 26, 4), c = cloth(p, x, y, { s: o.cs, blood: spill(0.07, hy - 0.16, 0.09) }); return [c[0], c[1], c[2], c[3], c[4], c[5], hy - p[1] > o.skirt - n * 0.2 - (hash(x >> 2, 2, 2) > 0.7 ? 0.1 : 0) || n > 0.86]; }), p => { const w = sstep(0.05, -0.15, p[1] - hy); return [BONE.hips, p[0] < 0 ? BONE.thL : BONE.thR, w * 0.98 * sstep(-0.03, 0.04, Math.abs(p[0]))]; }, { seg: 16, rows: 7, cap: false }); }
  if (o.sacs) for (const [bone, x, y, z, r] of o.sacs) pod(B, S, bone, [x, y, z], r);
  if (o.boils) for (const [u, v, r] of o.boils) { const p = T.at(u, v), b = p[1] > J[1][1] ? BONE.chest : BONE.hips; pod(B, S, b, p.map((q, k) => q - J[b][k]), r); }
  if (o.spikes && !B.far) for (let i = 0; i < 7; i++) { const y = 0.33 - i * 0.055, p = T.at(0.002, 0.18 + i * 0.09); B.tube([[0, y, p[2] - 0.02, 0.016], [0, y + 0.03, p[2] + 0.045, 0.011], [0, y + 0.02, p[2] + 0.09, 0.001]], S.bone, BONE.chest, { n: 4 }); } // spine breaking out of the back
  addHead(B, S, key, { pal: o.pal, ...o.head }); if (o.hair) addHair(B, key, o.hair);
}
const glowVein = (p, x, y, k) => { const a = Math.abs(noise(p[0] * 13 + 7, p[1] * 11, p[2] * 13) - 0.5), n = noise(p[0] * 5 + 3, p[1] * 5, p[2] * 5 + 1); if (n < 1 - k) return null; if (a < 0.016) return [150, 255, 110, 0, 0.46, 0]; if (a < 0.05) return [...tone(GROW, 0.3, x, y), 0, 0.1, 0]; return a < 0.12 ? [...tone(STONE, 0.4 + noise(p[0] * 60, p[1] * 60, 2) * 0.5, x, y), 0, 0, 0] : null; };

// ---- mutations: glowing growths that burst out of a body ------------------------------------------
const pod = (B, S, bone, c, r, reg = S.pod) => B.loft(new Loft([[c[1] + r, r * 0.25, r * 0.25, c[0], c[2]], [c[1] + r * 0.72, r * 0.72, r * 0.7, c[0], c[2]], [c[1] + r * 0.1, r, r, c[0], c[2]], [c[1] - r * 0.55, r * 0.8, r * 0.8, c[0], c[2]], [c[1] - r, r * 0.35, r * 0.35, c[0], c[2]]]), reg, only(bone), { seg: 9, local: true });
const shard = (B, S, bone, a, d, l, r) => { const n = Math.hypot(...d), q = d.map(v => v / n), e = [0, 1, 2].map(k => a[k] + q[k] * l), m = [0, 1, 2].map(k => a[k] + q[k] * l * 0.45 + (k === 1 ? 0.01 : 0)); B.tube([[...a, r], [...m, r * 0.8], [...e, 0.001]], S.shard, bone, { n: 5 }); };
const shelf = (B, S, bone, c, r) => { B.loft(new Loft([[c[1] + r * 0.16, r * 0.5, r * 0.5, c[0], c[2]], [c[1] + r * 0.06, r, r * 0.9, c[0], c[2]], [c[1] - r * 0.1, r * 0.92, r * 0.8, c[0], c[2]], [c[1] - r * 0.24, r * 0.3, r * 0.3, c[0], c[2]]]), S.bark, only(bone), { seg: 9, local: true }); };
function mutant(B, S, key, o) {
  dead(B, S, key, { ...o, veins: 0.66, head: { ...(o.head || {}), blind: 1 } }); const h = BONE.head, c = BONE.chest, k = o.big || 1;
  for (const [x, y, z, r] of [[0.06, 0.21, -0.035, 0.05], [0.07, 0.165, -0.05, 0.036], [0.075, 0.25, 0.0, 0.056], [0.035, 0.29, -0.02, 0.05], [0.072, 0.2, 0.05, 0.05]]) shelf(B, S, h, [x, y, z], r); for (const [a, d, l] of [[[0.05, 0.25, -0.01], [0.5, 1, -0.15], 0.17], [[0.02, 0.27, 0.02], [0.12, 1, 0.1], 0.21], [[0.06, 0.22, 0.03], [1, 0.75, 0.2], 0.15], [[0.05, 0.23, -0.05], [0.7, 0.5, -0.7], 0.11], [[-0.02, 0.27, 0.05], [-0.25, 0.9, 0.6], 0.13]]) shard(B, S, h, a, d, l, 0.021); pod(B, S, h, [0.066, 0.18, -0.066], 0.02);
  const sx = B.J[5][0]; for (const [x, y, z, r] of [[sx - 0.03, 0.4, 0.03, 0.062], [sx + 0.02, 0.36, -0.03, 0.05], [sx - 0.09, 0.42, 0.05, 0.05], [sx - 0.02, 0.33, 0.07, 0.056], [-0.05, 0.28, 0.12, 0.05], [0.04, 0.2, 0.115, 0.042]]) pod(B, S, c, [x, y, z].map((v, i) => (i === 1 ? v : v * k)), r * k); for (const [a, d, l] of [[[sx - 0.02, 0.4, 0.02], [0.5, 1, 0.1], 0.24], [[sx - 0.07, 0.42, 0.05], [0.1, 1, 0.45], 0.27], [[sx + 0.02, 0.36, 0.05], [1, 0.8, 0.5], 0.2], [[0.02, 0.36, 0.09], [0, 0.7, 1], 0.2], [[-0.05, 0.26, 0.1], [-0.2, 0.5, 1], 0.17], [[0.05, 0.16, 0.09], [0.2, 0.3, 1], 0.13]]) shard(B, S, c, a, d, l * k, 0.03 * k);
  const f = BONE.faR; for (let i = 0; i < 5; i++) shelf(B, S, f, [Math.cos(i * 2.2) * 0.03, -0.05 - i * 0.05, Math.sin(i * 2.2) * 0.03], 0.05 - i * 0.003); for (let i = 0; i < 6; i++) shard(B, S, f, [0, -0.08 - i * 0.035, 0], [Math.cos(i * 2.4), -0.5, Math.sin(i * 2.4) - 0.3], 0.12 + (i % 3) * 0.03, 0.018); for (const [x, y] of [[-0.05, 0.1], [0.03, 0.02], [0.07, 0.13]]) pod(B, S, BONE.hips, [x * k, y, -0.09 * (o.td || 1)], 0.03 * k);
}

// ---- who looks like what --------------------------------------------------------------------------
// One entry per body: [strain, bone lengths, clothes and wounds]. Walkers have three bodies, every other strain has
// one, and each of those also gets a mutated version. Tint recolors [shirt, pants] when the strain has its own.
const h = BONE.head, c = BONE.chest;
const BODIES = [
  ['Walker', {}, { shirt: 'plain', cs: 0.66, wounds: [[0.07, 0.17, -0.09, 0.085, ''], [-0.08, 0.36, -0.1, 0.06, 'ribs']], blood: spill(0.02, 0.42, 0.16), guts: true, sleeve: [0.17, 0.12], hair: { len: 0 }, boneArm: 0, head: { wounds: [[0.06, 0.12, -0.06, 0.036, 'bone']] } }],
  ['Walker', { w: 0.178 }, { shirt: 'plaid', open: true, cs: 0.6, wounds: [[-0.02, 0.28, -0.11, 0.12, 'ribs']], sleeve: [0.3, 0.2], hair: { len: 0.17, side: -1, col: LEATHER }, bare: 1, boneArm: 1, head: { wounds: [[-0.05, 0.22, -0.07, 0.03, 'bone']] } }],
  ['Walker', { hip: 0.89 }, { shirt: 'pin', tie: true, cs: 0.82, hem: -0.11, wounds: [[-0.09, 0.2, -0.07, 0.07, 'ribs']], blood: spill(-0.03, 0.44, 0.2), sleeve: [0.31, 0.33], head: { wounds: [[0.0, 0.27, -0.04, 0.05, 'bone']] } }],
  // long and starved, in what is left of its running clothes
  ['Runner', { w: 0.165, hip: 0.95, spine: 0.54, ua: 0.29, fa: 0.27, th: 0.45, sh: 0.42, hw: 0.085 }, { tw: 0.86, td: 0.84, aw: 0.8, lw: 0.8, shirt: 'stripe', cs: 0.75, hem: 0.1, sleeve: [0, 0], wounds: [[0.06, 0.14, -0.08, 0.08, 'ribs']], blood: spill(0, 0.45, 0.17), shorts: 0.24, bare: 0, claw: 1.25, head: { deep: 1.3, wounds: [[0.05, 0.12, -0.06, 0.04, 'bone']] } }],
  ['Brute', { w: 0.31, hip: 0.86, spine: 0.6, ua: 0.31, fa: 0.3, th: 0.4, sh: 0.375, hw: 0.13 }, { big: 1.65, tw: 1.72, td: 1.85, aw: 1.75, lw: 1.42, wounds: [[0.12, 0.3, -0.19, 0.12, 'ribs'], [-0.14, 0.12, -0.16, 0.1, '']], shirt: 'plain', cs: 0.5, hem: 0.12, sleeve: [0.1, 0.06], blood: spill(0, 0.42, 0.2), head: { neck: 1.9, jaw: 1.15 }, claw: 1.2 }],
  // throat swollen with acid, jaw hanging, chest burned where it drips
  ['Spitter', { w: 0.18, spine: 0.58 }, { tw: 0.98, td: 1.05, aw: 0.88, drip: true, wounds: [], cuff: [0.5, 0.7], bare: 1, sacs: [[c, 0, 0.36, -0.085, 0.082], [c, 0.075, 0.345, -0.06, 0.055], [c, -0.075, 0.35, -0.055, 0.06], [h, 0.05, 0.015, -0.03, 0.045], [h, -0.05, 0.02, -0.03, 0.042]], head: { neck: 1.35, jaw: 1.25, deep: 1.2 } }],
  // a gut stretched until it glows
  ['Bomber', { w: 0.2, hw: 0.11, spine: 0.54 }, { belly: 1, tw: 1.18, td: 1.2, aw: 1.12, lw: 1.18, wounds: [], shirt: 'plain', cs: 0.6, hem: 0.29, sleeve: [0.16, 0.2], blood: spill(0, 0.44, 0.12), boils: [[0.43, 0.5, 0.034], [0.57, 0.42, 0.04], [0.52, 0.6, 0.046], [0.39, 0.63, 0.03], [0.63, 0.58, 0.036], [0.47, 0.37, 0.026], [0.33, 0.5, 0.032]], head: { neck: 1.3, deep: 0.6 }, hair: { len: 0 } }],
  // skinned, with arms down to its shins and its spine breaking through
  ['Stalker', { w: 0.17, hip: 0.86, spine: 0.55, ua: 0.33, fa: 0.34, th: 0.42, sh: 0.4, hw: 0.09 }, { pal: RAW, tw: 0.84, td: 0.84, aw: 0.82, lw: 0.82, wounds: [], shorts: 0.13, claw: 2.1, spikes: true, bare: 0, head: { deep: 1.7, jaw: 1.05, neck: 0.85 } }],
  // tall, thin, long black hair and a torn hospital gown
  ['Screamer', { w: 0.155, hip: 0.99, spine: 0.6, ua: 0.31, fa: 0.3, th: 0.46, sh: 0.44, hw: 0.085 }, { tw: 0.82, td: 0.84, aw: 0.68, lw: 0.72, shirt: 'plain', cs: 0.86, sleeve: [0.12, 0.14], wounds: [], blood: spill(0, 0.47, 0.26), skirt: 0.52, shorts: 0.05, bare: 1, claw: 1.6, hair: { len: 0.3, side: 1 }, sacs: [[h, 0, 0.062, -0.035, 0.034]], head: { deep: 1.5, jaw: 0.96, neck: 0.8 } }, [0xe6eee9, 0x9aa4a0]],
];
const first = name => BODIES.findIndex(b => b[0] === name), WALKERS = BODIES.filter(b => b[0] === 'Walker').length;
// Which body a zombie wears, from its strain, its number and whether it mutated.
export const lookOf = o => { const n = first(ZTYPES[o.type].name); return n < WALKERS ? o.id % WALKERS : o.evo ? n + BODIES.length - WALKERS : n; };

export function buildLooks() { // a mutant shares its paint with the plain body, apart from the veins
  const A = new Atlas(), S = swatches(A), make = ([, bones, o, tint], evo) => { const J = joints(bones), go = far => { const B = new Body(A, J, far); (evo ? mutant : dead)(B, S, `${BODIES.findIndex(b => b[2] === o)}`, o); return B.done(); }; return { J, near: go(false), far: go(true), tint: tint && tint.map(q => new THREE.Color(q)) }; };
  return { looks: [...BODIES.map(b => make(b, false)), ...BODIES.slice(WALKERS).map(b => make(b, true))], art: A.textures(), use: [A.y + A.row, A.h] };
}
