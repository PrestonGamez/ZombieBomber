// Turns the shared layout into a handful of merged, culled meshes.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three';
import { mulberry32 } from '../shared/config.js';
import { COLS, ROWS, PX, PZ, HX, HZ, CURB, colX, rowZ, EDGE_X, EDGE_Z, BOUND_X, BOUND_Z } from '../shared/layout.js';
import { patch, U, HELD } from './gfx.js';
import * as tx from './textures.js';

const col = new THREE.Color(), X90 = Math.PI / 2;
function paint(geo, hex, k = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, a = new Float32Array(n * 3);
  col.set(hex).multiplyScalar(k); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g;
}
export const cbox = (w, h, d, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x, y, z); return paint(g, hex); };
export const ccyl = (rt, rb, h, seg, hex, x = 0, y = 0, z = 0, rx = 0, rz = 0) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(x, y, z); return paint(g, hex); };
export { paint };

function lumpy(r, s) { const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.17 * Math.sin(p.getX(i) * 5 + s) * Math.sin(p.getY(i) * 6 + s * 2) + 0.12 * Math.sin(p.getZ(i) * 9 + s); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } const m = mergeVertices(g.deleteAttribute('normal').deleteAttribute('uv')); m.computeVertexNormals(); return m; }

function carGeometry(kind) {
  // Faces +x, white panels take the instance colour.
  const P = [], W = 0xffffff, G = 0x0c1116, K = 0x101010;
  const prof = (pts, w, hex) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }); g.translate(0, 0, -w / 2); P.push(paint(g, hex)); };
  const wheel = (x, r, w) => { for (const s of [-1, 1]) { P.push(ccyl(r, r, 0.24, 14, K, x, r, s * w, Math.PI / 2)); P.push(ccyl(r * 0.55, r * 0.55, 0.26, 8, 0x9a9a9a, x, r, s * w, Math.PI / 2)); } };
  if (kind === 'car') {
    prof([[-2.15, 0.35], [2.12, 0.35], [2.18, 0.62], [1.95, 0.82], [0.95, 0.93], [-1.55, 0.95], [-2.15, 0.88]], 1.74, W);
    prof([[-1.62, 0.93], [0.95, 0.92], [0.32, 1.36], [-1.1, 1.38]], 1.42, G); prof([[-1.12, 1.36], [0.36, 1.35], [0.28, 1.42], [-1.05, 1.43]], 1.38, W);
    wheel(1.35, 0.34, 0.86); wheel(-1.35, 0.34, 0.86);
    P.push(cbox(0.06, 0.13, 0.36, 0xfff2d0, 2.2, 0.68, 0.6), cbox(0.06, 0.13, 0.36, 0xfff2d0, 2.2, 0.68, -0.6), cbox(0.06, 0.13, 0.4, 0x80100a, -2.2, 0.76, 0.6), cbox(0.06, 0.13, 0.4, 0x80100a, -2.2, 0.76, -0.6), cbox(0.1, 0.16, 1.75, K, 2.2, 0.42, 0), cbox(0.1, 0.16, 1.75, K, -2.2, 0.42, 0));
  } else if (kind === 'bus') {
    prof([[-5.2, 0.4], [5.2, 0.4], [5.25, 1.6], [5.0, 2.95], [-5.2, 2.95]], 2.4, W);
    for (let i = 0; i < 6; i++) P.push(cbox(1.35, 0.95, 2.56, G, -4.2 + i * 1.6, 2.0, 0)); P.push(cbox(0.1, 1.3, 2.1, G, 5.24, 2.0, 0), cbox(10.3, 0.16, 2.55, 0x333333, 0, 1.1, 0));
    wheel(3.4, 0.5, 1.12); wheel(-3.2, 0.5, 1.12);
  } else {
    prof([[1.5, 0.45], [3.4, 0.45], [3.45, 1.35], [2.95, 2.25], [1.5, 2.3]], 2.2, W); P.push(cbox(0.9, 0.7, 2.34, G, 2.45, 1.8, 0), cbox(0.08, 0.75, 1.9, G, 3.22, 1.75, 0, 0, 0, 0.52));
    P.push(cbox(4.8, 2.3, 2.3, W, -1.0, 1.72, 0), cbox(4.9, 0.12, 2.36, 0x444444, -1, 0.62, 0), cbox(4.9, 0.12, 2.36, 0x444444, -1, 2.84, 0)); wheel(2.4, 0.46, 1.05); wheel(-2.2, 0.46, 1.05);
  }
  return mergeGeometries(P.map(g => { const h = g.index ? g.toNonIndexed() : g; h.computeVertexNormals(); return h; }));
}

function heli(p) {
  const c = p.c, P = [];
  const s = new THREE.SphereGeometry(1.35, 12, 8); s.scale(1, 0.95, 1.75); s.translate(0, 1.75, -0.6); P.push(paint(s, c));
  const w = new THREE.SphereGeometry(1.2, 10, 8); w.scale(0.98, 0.85, 1.3); w.translate(0, 1.95, -1.55); P.push(paint(w, 0x0c1116));
  P.push(ccyl(0.22, 0.6, 5, 8, c, 0, 2.1, 3.6, Math.PI / 2), cbox(0.14, 1.5, 0.8, c, 0, 2.8, 6), cbox(1.8, 0.1, 0.5, c, 0, 2.2, 5.4), ccyl(0.12, 0.16, 0.7, 8, 0x222222, 0, 3.3, -0.3), cbox(9.6, 0.05, 0.3, 0x1a1a1a, 0, 3.62, -0.3, 0, 0.5), cbox(9.6, 0.05, 0.3, 0x1a1a1a, 0, 3.62, -0.3, 0, 2.07));
  for (const a of [-1, 1]) P.push(cbox(0.12, 0.12, 4, 0x222222, a * 1.15, 0.1, -0.4), cbox(0.1, 0.7, 0.1, 0x222222, a * 1.05, 0.45, 0.6), cbox(0.1, 0.7, 0.1, 0x222222, a * 1.05, 0.45, -1.4));
  P.forEach(g => g.translate(p.x, p.y, p.z)); return P;
}

export function buildCity(L, gfx) {
  const g0 = new THREE.Group(), rnd = mulberry32(77);
  const NX = 4, NZ = 3, CH = NX * NZ, cell = (v, half, n) => Math.max(0, Math.min(n - 1, Math.floor((v + half) / (half * 2) * n))), chunk = (x, z) => cell(z, BOUND_Z, NZ) * NX + cell(x, BOUND_X, NX);
  const add = (geo, mat, cast = true, recv = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; m.matrixAutoUpdate = false; g0.add(m); return m; };

  // ---- facades: window rows always fit the wall, lit windows are picked per window in the shader ----
  const fPars = 'varying vec2 vUvF; varying float vSeed; float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }';
  const facadeMat = (t, bays) => patch(new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.orm, metalnessMap: t.orm, metalness: 1, roughness: 1, vertexColors: true, envMapIntensity: 1.2 }), {
    infect: true, fPars, vPars: 'attribute float seed; varying float vSeed; varying vec2 vUvF;', vMain: 'vSeed = seed; vUvF = uv;',
    color: 'diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.0, 5.0, vW.y)) * (0.86 + 0.28 * texture2D(uNoise, vec2(pw.x + pw.z, pw.y) * 0.03).r);',
    emissive: `{ vec4 om = texture2D(roughnessMap, vRoughnessMapUv); vec2 id = floor(vUvF * vec2(4.0, ${bays}.0)); float hh = h21(id + floor(vSeed + 0.5));
      float power = smoothstep(-4.0, 14.0, held(vW.xz) + (h21(vec2(floor(vSeed + 0.5), 3.0)) - 0.5) * 26.0); float on = step(0.74, hh) * power;
      vec3 wc = hh > 0.93 ? vec3(0.55, 0.8, 1.0) : mix(vec3(1.0, 0.55, 0.22), vec3(1.0, 0.75, 0.42), fract(hh * 37.0));
      totalEmissiveRadiance += om.r * on * wc * uWin * (0.55 + fract(hh * 91.0) * 1.1); }`,
  });
  const styles = [0, 1, 2, 3, 4].map(tx.facade), mats = styles.map(t => facadeMat(t, 4)), shopMat = facadeMat(tx.shops(), 1);
  const bins = {}; const bin = (k, mk) => bins[k] || (bins[k] = mk());
  const quadBin = () => ({ p: [], n: [], u: [], c: [], s: [], i: [] });
  const wall = (b, ax, az, bx, bz, y0, y1, u1, v1, tint, seed) => {
    const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len, o = b.p.length / 3;
    b.p.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az); for (let k = 0; k < 4; k++) { b.n.push(nx, 0, nz); b.c.push(tint, tint, tint); b.s.push(seed); }
    b.u.push(0, 0, u1, 0, u1, v1, 0, v1); b.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const props = Array.from({ length: CH }, () => []), glow = [];
  const facadeBuilding = (b, far) => {
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, ch = chunk(b.x, b.z), sh = 4.2, W = [[x0, z1, x1, z1], [x1, z1, x1, z0], [x1, z0, x0, z0], [x0, z0, x0, z1]];
    W.forEach(([ax, az, bx, bz], k) => {
      const len = Math.hypot(bx - ax, bz - az), rows = Math.max(1, Math.round((b.h - sh) / 3.3)), off = (b.seed + k * 7) % 4;
      const Bs = bin(`s${ch}`, quadBin), n0 = Bs.u.length; wall(Bs, ax, az, bx, bz, 0, sh, Math.max(1, Math.round(len / 4.6)) / 4, 1, b.tint, b.seed + k); for (let q = n0; q < Bs.u.length; q += 2) Bs.u[q] += off / 4;
      wall(bin(`${b.style},${ch}`, quadBin), ax, az, bx, bz, sh, b.h, Math.max(1, Math.round(len / 3)) / 4, rows / 4, b.tint, b.seed + k);
    });
    const P = props[ch], cc = [0x6d5a50, 0x9a9284, 0xa8a6a0, 0x3c444c, 0xb5a584][b.style];
    P.push(cbox(b.w + 0.5, 0.35, b.d + 0.5, cc, b.x, sh, b.z)); // cornice between shop and floors
    P.push(cbox(b.w, 0.1, b.d, 0x48464a, b.x, b.h - 0.04, b.z)); // roof
    if (!far) { const t = 0.4, ph = b.post ? 0.95 : 0.8; P.push(cbox(b.w + 0.3, ph, t + 0.15, cc, b.x, b.h + ph / 2, z0 + 0.12), cbox(b.w + 0.3, ph, t + 0.15, cc, b.x, b.h + ph / 2, z1 - 0.12), cbox(t + 0.15, ph, b.d, cc, x0 + 0.12, b.h + ph / 2, b.z), cbox(t + 0.15, ph, b.d, cc, x1 - 0.12, b.h + ph / 2, b.z)); }
    if (!far && b.h > 12) { // balconies, AC units, awnings, fire escapes
      for (let k = 0; k < 7; k++) {
        const [ax, az, bx, bz] = W[(rnd() * 4) | 0], t = 0.12 + rnd() * 0.76, fl = 1 + (rnd() * Math.min(5, (b.h - 6) / 3.3) | 0), x = ax + (bx - ax) * t, z = az + (bz - az) * t, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, y = sh + fl * 3.3 - 2.5, al = Math.abs(dx) > 0.1;
        if (rnd() < 0.6) P.push(cbox(al ? 0.95 : 0.55, 0.55, al ? 0.55 : 0.95, 0xa0a4a6, x + nx * 0.28, y, z + nz * 0.28), cbox(al ? 0.7 : 0.05, 0.4, al ? 0.05 : 0.7, 0x2a2c2e, x + nx * 0.57, y, z + nz * 0.57));
        else { P.push(cbox(al ? 2.6 : 1.1, 0.12, al ? 1.1 : 2.6, 0x3a3c40, x + nx * 0.55, y - 0.4, z + nz * 0.55)); for (let r = 0; r < 2; r++) P.push(cbox(al ? 2.6 : 0.06, 0.06, al ? 0.06 : 2.6, 0x26282b, x + nx * 1.08, y + 0.1 + r * 0.45, z + nz * 1.08)); }
      }
      for (let k = 0; k < 2; k++) { const [ax, az, bx, bz] = W[(rnd() * 4) | 0], t = 0.2 + rnd() * 0.6, x = ax + (bx - ax) * t, z = az + (bz - az) * t, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, al = Math.abs(dx) > 0.1, c = [0x9c2f28, 0x2a5a72, 0x3c6a48, 0xb58a34][(rnd() * 4) | 0]; P.push(cbox(al ? 4 : 1.7, 0.08, al ? 1.7 : 4, c, x + nx * 0.8, 3.25, z + nz * 0.8, al ? nz * 0.32 : 0, 0, al ? 0 : -nx * 0.32)); }
      if (rnd() < 0.55) { const [ax, az, bx, bz] = W[(rnd() * 4) | 0], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, t = 0.15 + rnd() * 0.7, x = ax + dx * t, z = az + dz * t, c = [0xff3a6a, 0x3ad0ff, 0xffa030, 0x7affa0][(rnd() * 4) | 0], h = 3 + rnd() * 3; P.push(cbox(0.3 + Math.abs(nx), h, 0.3 + Math.abs(nz), 0x202226, x + nx * 0.7, 8, z + nz * 0.7)); for (let q = 0; q < 4; q++) glow.push([cbox(0.34 + Math.abs(nx) * 0.6, h / 6, 0.34 + Math.abs(nz) * 0.6, c, x + nx * 0.7, 8 - h / 2 + h * (q + 0.5) / 4, z + nz * 0.7), 3, 1]); }
    }
  };
  L.buildings.forEach(b => facadeBuilding(b));
  // Skyline beyond the playable streets
  const far = (x, z, w, d, h, style, tint) => facadeBuilding({ x, z, w, d, h, style, tint, seed: rnd() * 999 | 0 }, true), OX = BOUND_X + 9, OZ = BOUND_Z + 9;
  for (const s of [-1, 1]) for (let z = -OZ - 9; z < OZ + 9;) { const d = 16 + rnd() * 16; far(s * OX, z + d / 2, 18, d, 14 + rnd() * 22, rnd() * 5 | 0, 0.75 + rnd() * 0.25); if (rnd() < 0.55) far(s * (OX + 34 + rnd() * 70), z + d / 2, 24, 22, 45 + rnd() * 70, [2, 3, 3, 1][rnd() * 4 | 0], 0.8); z += d + 0.5; }
  for (const s of [-1, 1]) for (let x = -BOUND_X; x < BOUND_X;) { const w = 18 + rnd() * 16; far(x + w / 2, s * OZ, w, 18, 14 + rnd() * 24, rnd() * 5 | 0, 0.8); if (rnd() < 0.6) far(x + w / 2 + 5, s * (OZ + 38 + rnd() * 50), 24, 24, 50 + rnd() * 80, 3 - (rnd() * 2 | 0), 0.8); x += w + 0.5; }
  for (const k in bins) {
    const b = bins[k], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setAttribute('seed', new THREE.Float32BufferAttribute(b.s, 1)); g.setIndex(b.i);
    add(g, k[0] === 's' ? shopMat : mats[+k[0]]);
  }

  // ---- ground ----
  const SX = BOUND_X + 3, SZ = BOUND_Z + 3, SU = `(pw.xz + vec2(${SX.toFixed(1)}, ${SZ.toFixed(1)})) / vec2(${(SX * 2).toFixed(1)}, ${(SZ * 2).toFixed(1)})`, shade = tx.shadeMap(L.colliders, SX, SZ), shU = { uShade: { value: shade } }, wet = `
      vec2 su = ${SU}; float shd = texture2D(uShade, su).r; diffuseColor.rgb *= mix(0.22, 1.0, shd) * (0.7 + 0.6 * texture2D(uNoise, pw.xz * 0.011).g);
      pud = smoothstep(0.55, 0.66, texture2D(uNoise, pw.xz * 0.027).r) * WET; diffuseColor.rgb *= 1.0 - pud * 0.5;`;
  const groundMat = (t, wetK) => patch(new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughness: 0.92, metalness: 0 }), {
    infect: true, uniforms: shU, fPars: 'uniform sampler2D uShade; float pud;', color: wet.replace('WET', wetK), rough: 'roughnessFactor = mix(roughnessFactor, 0.07, pud);',
    normal: 'normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), pud * 0.93));', emissive: '',
  });
  const uvWorld = (g, s) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / s, p.getZ(i) / s); return g; };
  const road = new THREE.PlaneGeometry(BOUND_X * 2 + 60, BOUND_Z * 2 + 60, 4, 4); road.rotateX(-Math.PI / 2); add(uvWorld(road, 7), groundMat(tx.asphalt(), '0.95'), false);
  const slabs = [], curbs = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const s = new THREE.PlaneGeometry(HX * 2, HZ * 2); s.rotateX(-Math.PI / 2); s.translate(colX(c), CURB, rowZ(r)); slabs.push(uvWorld(s, 3.2));
    for (const [w, d, x, z] of [[HX * 2 + 0.3, 0.3, 0, HZ], [HX * 2 + 0.3, 0.3, 0, -HZ], [0.3, HZ * 2, HX, 0], [0.3, HZ * 2, -HX, 0]]) curbs.push(cbox(w, CURB + 0.02, d, 0x9a968e, colX(c) + x, CURB / 2, rowZ(r) + z));
  }
  add(mergeGeometries(slabs), groundMat(tx.paving(), '0.5'), false);

  // ---- road paint ----
  const lines = [], ln = (x, z, w, d, c = 0xb8b4a8) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x, 0.015, z); lines.push(paint(g, c)); };
  for (let c = 0; c <= COLS; c++) for (let r = 0; r < ROWS; r++) {
    const x = c * PX - EDGE_X, z = rowZ(r); for (let k = -4; k <= 4; k++) ln(x, z + k * 3, 0.16, 1.7, 0xc09a3a);
    for (const s of [-1, 1]) { for (let k = -5; k <= 5; k++) ln(x + k * 1.12, z + s * (HZ - 1.4), 0.55, 2.4); ln(x + s * 6.4, z, 0.12, HZ * 2 - 7); }
  }
  for (let r = 0; r <= ROWS; r++) for (let c = 0; c < COLS; c++) { const z = r * PZ - EDGE_Z, x = colX(c); for (let k = -4; k <= 4; k++) ln(x + k * 3.2, z, 1.7, 0.16, 0xc09a3a); for (const s of [-1, 1]) for (let k = -5; k <= 5; k++) ln(x + s * (HX - 1.4), z + k * 1.12, 2.4, 0.55); }
  const paintMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { infect: true, uniforms: shU, fPars: 'uniform sampler2D uShade;', color: `diffuseColor.rgb *= mix(0.25, 1.0, texture2D(uShade, ${SU}).r); diffuseColor.a = smoothstep(0.36, 0.56, texture2D(uNoise, pw.xz * 0.19).g + 0.08) * 0.85;` });
  add(mergeGeometries(lines), paintMat, false);

  // ---- props ----
  const q = p => props[chunk(p.x, p.z)];
  for (const p of L.props) {
    if (p.k === 'b') { const g = cbox(p.w, p.h, p.d, p.c, 0, 0, 0, p.rx || 0, p.ry || 0, p.rz || 0); g.translate(p.x, p.y + p.h / 2, p.z); if (p.m === 'e') glow.push([g, p.i || 2, 0]); else q(p).push(g); }
    else if (p.k === 'c') { const g = p.lx ? ccyl(p.r, p.r, p.h, p.seg || 14, p.c, p.x, p.y + p.r, p.z, Math.PI / 2) : ccyl(p.rt ?? p.r, p.r, p.h, p.seg || 10, p.c, p.x, p.y + p.h / 2, p.z); if (p.m === 'e') glow.push([g, p.i || 2, 0]); else q(p).push(g); }
    else if (p.k === 's') { const L = p.w > p.d, g = new THREE.CapsuleGeometry(0.155, 0.46, 3, 8); g.rotateZ(X90); g.scale(1, 1, 1.5); if (!L) g.rotateY(X90); g.rotateY((rnd() - 0.5) * 0.22); g.translate(p.x, p.y + 0.15, p.z); q(p).push(paint(g, p.c)); }
    else if (p.k === 'egg') { const g = new THREE.IcosahedronGeometry(p.r, 2), v = g.attributes.position; for (let i = 0; i < v.count; i++) { const n = Math.sin(v.getX(i) * 4) * Math.cos(v.getY(i) * 3.3) * Math.sin(v.getZ(i) * 4.4); v.setXYZ(i, v.getX(i) * (1 + n * 0.16), Math.max(-0.2, v.getY(i) * 1.35 * (1 + n * 0.1)), v.getZ(i) * (1 + n * 0.16)); } g.computeVertexNormals(); g.translate(p.x, 0.2, p.z); q(p).push(paint(g, p.c)); for (let k = 0; k < 7; k++) { const a = k * 0.9, e = new THREE.IcosahedronGeometry(p.r * 0.13, 1); e.translate(p.x + Math.cos(a) * p.r * 0.85, 0.5 + (k % 3) * p.r * 0.36, p.z + Math.sin(a) * p.r * 0.85); glow.push([paint(e, 0x40ff20), 3.2, 0]); } }
    else if (p.k === 'dome') { const g = new THREE.SphereGeometry(p.r, 20, 10, 0, 6.2832, 0, Math.PI / 2); g.translate(p.x, p.y, p.z); q(p).push(paint(g, p.c)); }
    else if (p.k === 'heli') q(p).push(...heli(p));
    else if (p.k === 'lattice') {
      const n = 9, at = t => p.w / 2 * (1 - t * 0.86);
      const beam = (a, b, t) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.BoxGeometry(t, d.length(), t); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return g; };
      for (let i = 0; i < n; i++) { const a = at(i / n), b = at((i + 1) / n), y0 = p.y + p.h * i / n, y1 = p.y + p.h * (i + 1) / n, c = i % 2 ? 0xd8d4cc : p.c, K = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; K.forEach(([u, v], k) => { const [s, t] = K[(k + 1) % 4]; q(p).push(paint(beam([p.x + u * a, y0, p.z + v * a], [p.x + u * b, y1, p.z + v * b], 0.26), c), paint(beam([p.x + u * a, y0, p.z + v * a], [p.x + s * b, y1, p.z + t * b], 0.12), c), paint(beam([p.x + u * b, y1, p.z + v * b], [p.x + s * b, y1, p.z + t * b], 0.12), c)); }); }
    }
  }
  for (const t of L.trees) { const s = t.s; q(t).push(ccyl(0.12 * s, 0.2 * s, 2.6 * s, 6, 0x4a3626, t.x, 1.9 * s, t.z)); for (let k = 0; k < 9; k++) { const g = lumpy((0.75 + rnd() * 0.6) * s, rnd() * 9); g.translate(t.x + (rnd() - 0.5) * 1.9 * s, (3.4 + rnd() * 1.5) * s, t.z + (rnd() - 0.5) * 1.9 * s); q(t).push(paint(g, [0x3c5a34, 0x2f4a30, 0x4a6438][k % 3])); } }
  const propMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.08 }), { infect: true, color: 'diffuseColor.rgb *= (0.66 + 0.62 * texture2D(uNoise, vec2(pw.x + pw.y * 0.7, pw.z - pw.y * 0.6) * 0.17).r) * mix(0.62, 1.0, smoothstep(0.0, 1.3, vW.y));' });
  curbs.forEach(c => { c.computeBoundingBox(); props[chunk((c.boundingBox.min.x + c.boundingBox.max.x) / 2, (c.boundingBox.min.z + c.boundingBox.max.z) / 2)].push(c); });
  props.forEach(P => { if (P.length) add(mergeGeometries(P.map(g => { const h = g.index ? g.toNonIndexed() : g; if (h.attributes.uv) h.deleteAttribute('uv'); return h; })), propMat); });

  // ---- glowing bits: vertex colour x intensity, neon dies with the power ----
  for (const c of L.cars) if (c.lights) { const h = c.kind === 'car' ? 1.5 : 2.95, dx = c.ax ? 0 : 0.42, dz = c.ax ? 0.42 : 0; glow.push([cbox(0.32 + dx, 0.16, 0.32 + dz, 0xff2018, c.x - dx, h, c.z - dz), 6, 2], [cbox(0.32 + dx, 0.16, 0.32 + dz, 0x2060ff, c.x + dx, h, c.z + dz), 7, 3]); }
  const GL = glow.map(([g, k, mode]) => { const h = g.index ? g.toNonIndexed() : g, n = h.attributes.position.count, c = h.attributes.color; if (h.attributes.uv) h.deleteAttribute('uv'); for (let i = 0; i < n; i++) c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); h.setAttribute('mode', new THREE.BufferAttribute(new Float32Array(n).fill(mode), 1)); return h; });
  const lamps = L.lamps, lampParts = [];
  for (const l of lamps) { const P = props[0]; void P; lampParts.push(ccyl(0.06, 0.1, 6, 6, 0x2c3034, l.x, 3, l.z), cbox(1.7, 0.08, 0.1, 0x2c3034, l.x - l.dir * 0.8, 6, l.z), cbox(0.7, 0.12, 0.28, 0x2c3034, l.x - l.dir * 1.6, 5.98, l.z)); if (l.on) { const g = cbox(0.55, 0.05, 0.22, 0xffc080, l.x - l.dir * 1.6, 5.9, l.z), c = g.attributes.color; for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * 9, c.getY(i) * 9, c.getZ(i) * 9); g.setAttribute('mode', new THREE.BufferAttribute(new Float32Array(c.count).fill(1), 1)); GL.push(g); } }
  add(mergeGeometries(lampParts), propMat);
  const glowMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), { vPars: 'attribute float mode; varying float vMode;', vMain: 'vMode = mode;', fPars: 'varying float vMode;', color: 'vec3 gc = diffuseColor.rgb; diffuseColor.rgb = vec3(0.02);', emissive: 'float gk = 1.0; if (vMode > 2.5) gk = step(0.5, fract(uTime * 1.7 + 0.5)); else if (vMode > 1.5) gk = step(0.5, fract(uTime * 1.7)); else if (vMode > 0.5) gk = smoothstep(-4.0, 10.0, held(vW.xz)) * (0.9 + 0.1 * sin(uTime * 31.0 + vW.x)); totalEmissiveRadiance += gc * gk;' });
  add(mergeGeometries(GL), glowMat, false, false);

  // Light pools under the lamps
  const lit = lamps.filter(l => l.on), pool = new THREE.PlaneGeometry(13, 13); pool.rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(pool, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: HELD + 'varying vec2 vUv; varying float vP; void main(){ vUv = uv - 0.5; vec4 w = instanceMatrix * vec4(position,1.0); vP = smoothstep(-4.0, 10.0, held(w.xz)); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying vec2 vUv; varying float vP; void main(){ float d = max(0.0, 1.0 - length(vUv) * 2.0); gl_FragColor = vec4(vec3(1.0, 0.56, 0.24) * d * d * 0.42 * vP, 1.0); }' }), lit.length);
  const M = new THREE.Matrix4(); lit.forEach((l, i) => pools.setMatrixAt(i, M.makeTranslation(l.x - l.dir * 1.6, 0.17, l.z))); pools.frustumCulled = false; g0.add(pools);

  // ---- cars ----
  const carMat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.35, flatShading: false, envMapIntensity: 1.3 }), { infect: true, color: 'float grime = texture2D(uNoise, vec2(pw.x + pw.y, pw.z) * 0.21).r; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.085, 0.07), smoothstep(0.42, 0.75, grime + (0.6 - vW.y) * 0.3) * 0.8);', rough: 'roughnessFactor = mix(roughnessFactor, 0.95, smoothstep(0.42, 0.75, texture2D(uNoise, vec2(pw.x + pw.y, pw.z) * 0.21).r));' });
  for (const kind of ['car', 'bus', 'truck']) {
    const list = L.cars.filter(c => c.kind === kind); if (!list.length) continue;
    const m = new THREE.InstancedMesh(carGeometry(kind), carMat, list.length); m.castShadow = m.receiveShadow = true;
    list.forEach((c, i) => { m.setMatrixAt(i, M.makeRotationY((c.ax ? 0 : Math.PI / 2) + (c.flip ? Math.PI : 0)).setPosition(c.x, 0, c.z)); m.setColorAt(i, col.set(c.burnt ? 0x17130f : c.c)); }); m.computeBoundingSphere(); g0.add(m);
  }
  gfx.scene.add(g0); return g0;
}
