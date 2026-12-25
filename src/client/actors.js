// The horde and the squad: every body part is one instanced mesh, posed on the CPU each frame.
// Smooth, human proportions; the pixel look comes from an object-space texel grid in the shader.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three';
import { ZTYPES, ZSTATE, clamp } from '../shared/config.js';
import { FLAG } from '../shared/protocol.js';
import { patch } from './gfx.js';
import { cbox } from './city.js';

const M = THREE.Matrix4, root = new M(), body = new M(), limb = new M(), low = new M(), tmp = new M(), S = new M(), aim = new M();
const HIDE = new M().makeScale(0, 0, 0), v3 = new THREE.Vector3();
// out = parent * T(x,y,z) * Ry * Rx * Rz
function joint(out, parent, x, y, z, rx, rz = 0, ry = 0) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz), cy = Math.cos(ry), sy = Math.sin(ry), e = tmp.elements;
  e[0] = cy * cz + sy * sx * sz; e[1] = cx * sz; e[2] = -sy * cz + cy * sx * sz; e[3] = 0;
  e[4] = -cy * sz + sy * sx * cz; e[5] = cx * cz; e[6] = sy * sz + cy * sx * cz; e[7] = 0;
  e[8] = sy * cx; e[9] = -sx; e[10] = cy * cx; e[11] = 0; e[12] = x; e[13] = y; e[14] = z; e[15] = 1;
  return out.multiplyMatrices(parent, tmp);
}

// Skin a stack of ellipses: [y, halfWidth, halfDepth, centreX, centreZ, colour?]. Gives organic limbs from few triangles.
let LOD = 1; // 1 = up close, 0.55 = far away
function loft(rings, hex, seg = 10) {
  seg = Math.max(4, Math.round(seg * LOD));
  const p = [], idx = [], c = [], col = new THREE.Color();
  rings.forEach(([y, rx, rz, cx = 0, cz = 0, h], i) => { col.set(h ?? hex); for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2; p.push(cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz); c.push(col.r, col.g, col.b); } if (i) for (let k = 0; k < seg; k++) { const a = (i - 1) * seg + k, b = (i - 1) * seg + (k + 1) % seg; idx.push(a, a + seg, b, b, a + seg, b + seg); } });
  const up = rings[rings.length - 1][0] > rings[0][0];
  for (const [i, sg] of [[0, up ? 1 : -1], [rings.length - 1, up ? -1 : 1]]) { const r = rings[i], o = p.length / 3; p.push(r[3] || 0, r[0], r[4] || 0); col.set(r[5] ?? hex); c.push(col.r, col.g, col.b); for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg; if (sg > 0) idx.push(o, a, b); else idx.push(o, b, a); } }
  if (!up) for (let i = 0; i < (rings.length - 1) * seg * 6; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const strip = g => { const h = g.index ? g : mergeVertices(g); for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'color'].includes(k)) h.deleteAttribute(k); return h; };
const merge = a => mergeGeometries(a.map(strip));
const rot = (g, rx, ry, rz, x, y, z) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
const W = 0xffffff, DK = 0x4a1414;

// Origins sit at the joint; limbs hang along -y. White vertices take the instance tint.
const hand = (hex, claw) => { if (LOD < 1) return [loft([[0, 0.028, 0.02], [-0.085, 0.045, 0.02], [-0.17, 0.02, 0.01]], hex, 8)]; const P = [loft([[0, 0.028, 0.02], [-0.03, 0.043, 0.022], [-0.085, 0.045, 0.02], [-0.1, 0.03, 0.015]], hex, 8)]; for (let i = 0; i < 4; i++) P.push(rot(loft([[0, 0.011, 0.011], [-0.045, 0.01, 0.01], [-0.085 - (i % 3) * 0.008, 0.005, 0.006]], claw && i % 2 ? 0x3a3a2a : hex, 5), 0.25, 0, (i - 1.5) * 0.09, (i - 1.5) * 0.022, -0.092, -0.004)); P.push(rot(loft([[0, 0.013, 0.013], [-0.06, 0.008, 0.008]], hex, 5), 0.4, 0, 0.7, 0.04, -0.03, -0.01)); return P; };
const head = (skin, zombie) => [
  loft([[-0.06, 0.062, 0.06, 0, 0.015], [0.02, 0.055, 0.056, 0, 0.012], [0.055, 0.06, 0.07, 0, -0.012]], skin, 10), // neck
  loft([[0.035, 0.03, 0.03, 0, -0.07], [0.055, 0.052, 0.062, 0, -0.045], [0.09, 0.066, 0.085, 0, -0.024], [0.13, 0.076, 0.098, 0, -0.008], [0.17, 0.081, 0.104, 0, 0.002], [0.21, 0.082, 0.106, 0, 0.006], [0.25, 0.075, 0.097, 0, 0.01], [0.28, 0.055, 0.072, 0, 0.012], [0.297, 0.022, 0.03, 0, 0.014]], skin, 14),
  rot(loft([[0, 0.012, 0.012], [0.05, 0.007, 0.008]], skin, 6), -0.35, 0, 0, 0, 0.115, -0.11), // nose
  ...[-1, 1].map(s => cbox(0.034, 0.017, 0.02, zombie ? 0x100c08 : 0x2a1c14, s * 0.034, 0.171, -0.093)), // sockets
  ...[-1, 1].map(s => rot(loft([[-0.03, 0.008, 0.016], [0.03, 0.01, 0.022]], skin, 6), 0, 0, 0, s * 0.084, 0.15, 0.012)),
];
const zGeo = () => ({
  torso: merge([
    loft([[-0.06, 0.13, 0.1], [0.0, 0.155, 0.112], [0.1, 0.142, 0.1], [0.2, 0.15, 0.105, 0, -0.004], [0.32, 0.178, 0.122, 0, -0.006], [0.42, 0.192, 0.12, 0, 0.004], [0.49, 0.165, 0.1, 0, 0.012], [0.535, 0.09, 0.07, 0, 0.014], [0.555, 0.06, 0.055, 0, 0.012]], W, 14),
    ...[-1, 1].map(s => loft([[0.38, 0.05, 0.055, s * 0.19], [0.46, 0.066, 0.066, s * 0.192], [0.515, 0.035, 0.04, s * 0.17]], W, 8)),
    // torn belly: ribs over a dark wound
    loft([[0.13, 0.03, 0.02, 0.055, -0.092], [0.2, 0.06, 0.026, 0.05, -0.093], [0.29, 0.05, 0.026, 0.055, -0.103], [0.33, 0.02, 0.01, 0.06, -0.11]], DK, 8),
    ...[0, 1, 2].map(i => rot(cbox(0.085, 0.012, 0.014, 0xcfc4a4), 0, 0.25, 0.16, 0.052, 0.185 + i * 0.045, -0.118 - i * 0.004)),
  ]),
  head: merge([...head(W, true), loft([[0.052, 0.02, 0.01, 0, -0.103], [0.07, 0.034, 0.014, 0, -0.105], [0.092, 0.03, 0.01, 0, -0.108]], 0x1c0606, 8), ...[-2, -1, 0, 1, 2].map(i => cbox(0.008, 0.014, 0.006, 0xd8cfae, i * 0.011, 0.085, -0.119)), loft([[0.2, 0.084, 0.108, 0, 0.018], [0.25, 0.079, 0.1, 0, 0.022], [0.285, 0.058, 0.074, 0, 0.022], [0.303, 0.02, 0.03, 0, 0.022]], 0x2a221c, 12)]),
  uarm: merge([loft([[0.03, 0.03, 0.035], [0, 0.058, 0.06], [-0.07, 0.056, 0.058], [-0.17, 0.047, 0.05], [-0.25, 0.04, 0.042], [-0.29, 0.036, 0.037]], W, 9)]),
  farm: merge([loft([[0.02, 0.03, 0.032], [-0.02, 0.042, 0.043], [-0.09, 0.044, 0.04], [-0.18, 0.032, 0.029], [-0.255, 0.025, 0.021]], W, 9), ...hand(W, true).map(g => g.translate(0, -0.25, 0))]),
  thigh: merge([loft([[0.05, 0.05, 0.06], [0, 0.085, 0.088], [-0.1, 0.086, 0.088], [-0.24, 0.072, 0.073], [-0.36, 0.06, 0.062], [-0.42, 0.055, 0.06]], W, 10)]),
  shin: merge([loft([[0.03, 0.045, 0.048], [-0.02, 0.058, 0.06], [-0.11, 0.06, 0.066, 0, 0.012], [-0.24, 0.047, 0.05, 0, 0.008], [-0.36, 0.045, 0.046], [-0.385, 0.05, 0.052]], W, 10), shoe(0x2c241e)]),
});
function shoe(hex) { const g = loft([[0.12, 0.04, 0.03], [0.08, 0.05, 0.042], [-0.02, 0.05, 0.05], [-0.12, 0.048, 0.042], [-0.17, 0.028, 0.022]], hex, 9); g.rotateX(Math.PI / 2); g.scale(1, 0.95, 1); g.rotateY(0); g.translate(0, -0.42, -0.045); return mergeGeometries([strip(g), strip(cbox(0.1, 0.022, 0.28, 0x15120f, 0, -0.462, -0.03))]); }
const sGeo = () => ({
  torso: merge([
    loft([[-0.06, 0.14, 0.11], [0.0, 0.162, 0.12], [0.1, 0.15, 0.11], [0.22, 0.16, 0.115], [0.34, 0.19, 0.13], [0.43, 0.2, 0.126], [0.5, 0.17, 0.105, 0, 0.01], [0.55, 0.07, 0.065, 0, 0.012]], W, 14),
    loft([[0.1, 0.175, 0.145], [0.13, 0.185, 0.158], [0.36, 0.198, 0.165], [0.44, 0.17, 0.15], [0.47, 0.13, 0.12]], 0x2a3138, 12), // plate carrier
    ...[-0.105, 0, 0.105].map(x => rot(loft([[0, 0.043, 0.032], [0.02, 0.046, 0.036], [0.1, 0.044, 0.034], [0.125, 0.036, 0.026]], 0x363f47, 8), 0, 0, 0, x, 0.12, -0.165)), // mag pouches
    loft([[0.1, 0.12, 0.07, 0, 0.2], [0.14, 0.145, 0.095, 0, 0.215], [0.38, 0.14, 0.09, 0, 0.21], [0.45, 0.1, 0.06, 0, 0.19]], 0x313a40, 12), // pack
    rot(loft([[-0.14, 0.05, 0.05], [-0.12, 0.062, 0.062], [0.12, 0.062, 0.062], [0.14, 0.05, 0.05]], 0x4a5358, 10), 0, 0, Math.PI / 2, 0, 0.5, 0.21),
    loft([[-0.03, 0.17, 0.127], [0.03, 0.172, 0.13]], 0x1a1e22, 14), cbox(0.012, 0.34, 0.012, 0x101214, 0.12, 0.62, 0.24), cbox(0.06, 0.09, 0.035, 0x14181c, -0.13, 0.4, -0.16), cbox(0.03, 0.012, 0.01, 0x55c8ff, -0.13, 0.43, -0.18),
  ]),
  head: merge([...head(0x9a7258, false),
    loft([[0.165, 0.098, 0.12, 0, 0.018], [0.2, 0.104, 0.128, 0, 0.014], [0.25, 0.1, 0.122, 0, 0.012], [0.295, 0.075, 0.092, 0, 0.012], [0.32, 0.03, 0.038, 0, 0.012]], W, 14), // helmet
    rot(loft([[0, 0.085, 0.02], [0.012, 0.08, 0.018]], W, 10), 0, 0, 0, 0, 0.192, -0.115), cbox(0.15, 0.045, 0.035, 0x0a1016, 0, 0.165, -0.098), cbox(0.13, 0.03, 0.01, 0x1c4a78, 0, 0.165, -0.117),
    ...[-1, 1].map(s => rot(loft([[-0.012, 0.03, 0.036], [0.012, 0.034, 0.04]], 0x181c20, 10), 0, 0, Math.PI / 2, s * 0.1, 0.15, 0.01)), loft([[0.03, 0.05, 0.05, 0, -0.045], [0.06, 0.068, 0.08, 0, -0.035], [0.12, 0.075, 0.1, 0, -0.018]], 0x20262b, 10), cbox(0.05, 0.04, 0.03, 0x20262a, 0, 0.26, -0.115)]),
  uarm: merge([loft([[0.04, 0.035, 0.04], [0, 0.068, 0.07], [-0.07, 0.066, 0.066], [-0.17, 0.056, 0.057], [-0.25, 0.047, 0.05], [-0.29, 0.042, 0.043]], W, 10), loft([[0.05, 0.04, 0.045], [0.02, 0.076, 0.08], [-0.07, 0.078, 0.08], [-0.1, 0.07, 0.072]], 0x2a3138, 9)]),
  farm: merge([loft([[0.02, 0.038, 0.04], [-0.02, 0.05, 0.05], [-0.1, 0.048, 0.046], [-0.2, 0.038, 0.035], [-0.255, 0.034, 0.03]], W, 10), ...hand(0x1a1d20, false).map(g => g.translate(0, -0.25, 0))]),
  thigh: merge([loft([[0.05, 0.06, 0.07], [0, 0.095, 0.096], [-0.1, 0.095, 0.096], [-0.24, 0.08, 0.08], [-0.36, 0.068, 0.07], [-0.42, 0.06, 0.064]], W, 11), loft([[-0.12, 0.03, 0.05, 0.09], [-0.15, 0.036, 0.058, 0.092], [-0.27, 0.032, 0.05, 0.082]], 0x2a3138, 8)]),
  shin: merge([loft([[0.03, 0.05, 0.053], [-0.02, 0.064, 0.066], [-0.11, 0.066, 0.07, 0, 0.01], [-0.24, 0.054, 0.056]], W, 10), loft([[-0.2, 0.055, 0.058], [-0.23, 0.06, 0.062], [-0.36, 0.052, 0.056], [-0.4, 0.052, 0.056]], 0x16181a, 10), loft([[0.045, 0.045, 0.02, 0, -0.05], [0, 0.055, 0.03, 0, -0.058], [-0.06, 0.045, 0.02, 0, -0.055]], 0x20262b, 8), shoe(0x16181a)]),
});
const PARTS = [['torso', 1], ['head', 1], ['uarm', 2], ['farm', 2], ['thigh', 2], ['shin', 2]];

const bodyMat = zombie => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.02 }), {
  vPars: 'attribute vec2 aFx; varying vec2 vFx; varying vec3 vO;', vMain: 'vFx = aFx; vO = position;',
  fPars: 'varying vec2 vFx; varying vec3 vO; float px1, px2;',
  // 1.8 cm texels locked to the limb, two octaves of cloth or skin variation, then blood or camo
  color: `vec3 po = floor(vO * 55.0 + 0.37) / 55.0; vec2 puv = vec2(po.x * 0.9 + po.z * 1.3, po.y * 1.1);
    px1 = texture2D(uNoise, puv * 3.6 + 0.11).b; px2 = texture2D(uNoise, puv * 0.62 + vec2(0.3, 0.7)).r; float bl = texture2D(uNoise, puv * 0.85 + 0.5).g;
    diffuseColor.rgb *= 0.78 + 0.42 * px1;
    ${zombie ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.012, 0.012), step(0.585, bl + (px1 - 0.5) * 0.09)); diffuseColor.rgb *= mix(1.0, 0.62, step(0.56, px2));' : 'diffuseColor.rgb *= mix(1.0, 0.6, step(0.53, px2 + (px1 - 0.5) * 0.05)) * mix(1.0, 1.28, step(0.56, bl));'}`,
  emissive: `totalEmissiveRadiance += vec3(uHeat) * ${zombie ? '5.0 * step(-0.5, vFx.y)' : '1.6'}; // bodies glow through the gunship's thermal camera
    float rim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 3.0);
    totalEmissiveRadiance += diffuseColor.rgb * rim * ${zombie ? 'vec3(0.5, 0.95, 1.4)' : 'vec3(0.7, 1.3, 2.2)'} * 0.9; totalEmissiveRadiance += diffuseColor.rgb * 0.22 * vec3(0.7, 0.85, 1.25);
    ${zombie ? 'float live = step(-0.5, vFx.y); totalEmissiveRadiance += vec3(0.07, 0.62, 0.06) * rim * live; float ve = 1.0 - abs(texture2D(uNoise, puv * 1.15 + 0.27).g * 2.0 - 1.0); totalEmissiveRadiance += vec3(0.16, 1.7, 0.08) * vFx.x * step(0.962, ve) * (0.7 + 0.3 * sin(uTime * 5.0 + vW.x)); totalEmissiveRadiance += diffuseColor.rgb * max(vFx.y, 0.0) * vec3(3.0, 1.1, 0.5) * (0.4 + 0.6 * step(0.5, px1));' : ''}`,
});

class Crowd {
  constructor(scene, geos, mat, max) {
    this.max = max; this.m = {}; this.n = 0; this.near = null; // only the first `near` bodies cast shadows
    for (const [k, c] of PARTS) { const im = new THREE.InstancedMesh(geos[k], mat, max * c); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.fx = new THREE.InstancedBufferAttribute(new Float32Array(max * c * 2), 2); im.fx.setUsage(THREE.DynamicDrawUsage); geos[k].setAttribute('aFx', im.fx); scene.add(im); this.m[k] = im; im.onBeforeShadow = () => { if (this.near != null) im.count = Math.min(this.n, this.near) * c; }; im.onAfterShadow = () => { im.count = this.n * c; }; }
  }
  set(k, i, m, col, glow = 0, flash = 0) { const im = this.m[k]; im.setMatrixAt(i, m); im.setColorAt(i, col); im.fx.array[i * 2] = glow; im.fx.array[i * 2 + 1] = flash; }
  flush() { for (const [k, c] of PARTS) { const im = this.m[k]; im.count = this.n * c; im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = im.fx.needsUpdate = true; im.visible = this.n > 0; } }
}

const C = a => a.map(c => new THREE.Color(c));
const SKIN = C([0x8f9c86, 0x9a9884, 0x7f938a, 0xa2927e, 0x86967a]), SHIRT = C([0x4f6076, 0x74423a, 0x8f8d84, 0x40564c, 0x663240, 0x33446a, 0xa8a496, 0x55506a]), PANTS = C([0x2c3a52, 0x3c3630, 0x484c50, 0x20242a, 0x4c463c]);
// Strain wardrobe: [skin, shirt, pants, torso width, torso depth, arm length, hunch]
const STRAIN = { 2: [...C([0x94685e, 0x7c4c46, 0x26282c]), 1.38, 1.5, 1.12, 0.22], 3: [...C([0xa2b458, 0x6c7c3a, 0x30362a]), 1.08, 1.3, 1, 0.1], 4: [...C([0x86a860, 0x5a7044, 0x2c3228]), 1.25, 1.75, 0.95, 0], 5: [...C([0x6a7484, 0x39404c, 0x23272e]), 0.88, 0.85, 1.25, 0.75], 6: [...C([0xc4c8bc, 0xa8aca4, 0x3c3c44]), 0.84, 0.8, 1.1, 0.05] };
const CLSC = C([0x3a4a60, 0x4a4438, 0x33504e, 0x443f5c]), EYE = new THREE.Color(1.1, 8, 0.7), EYE2 = new THREE.Color(4, 14, 1.2);
export const PLAYER_COLORS = [0x37b6ff, 0xffb52e, 0xc58bff, 0xff7ab0, 0xfff07a, 0xffffff];

export class Actors {
  constructor(scene, gunGeos) {
    const zm = bodyMat(true); this.z = new Crowd(scene, zGeo(), zm, 210); LOD = 0.55; this.zf = new Crowd(scene, zGeo(), zm, 130); LOD = 1; for (const k in this.zf.m) this.zf.m[k].castShadow = false; this.s = new Crowd(scene, sGeo(), bodyMat(false), 34);
    const e = [-1, 1].map(s => { const g = new THREE.BoxGeometry(0.019, 0.013, 0.012); g.translate(s * 0.034, 0.171, -0.101); return g; });
    const orbs = [[0.13, 0.2, -0.1, 0.05], [-0.1, 0.27, -0.13, 0.06], [0.02, 0.1, -0.15, 0.055], [-0.14, 0.12, -0.06, 0.045], [0.1, 0.34, -0.11, 0.04], [-0.02, 0.36, 0.13, 0.06], [0.11, 0.2, 0.12, 0.05]].map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, 1).translate(x, y, z));
    const glow = (geo, n) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), n); m.frustumCulled = false; m.setColorAt(0, EYE); scene.add(m); return m; };
    this.eyes = glow(mergeGeometries(e), 210); this.orbs = glow(mergeGeometries(orbs), 60);
    this.guns = gunGeos.map(g => { const m = new THREE.InstancedMesh(g, patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.6 })), 16); m.frustumCulled = false; m.castShadow = true; scene.add(m); return m; });
    this.time = 0; this.cap = new Float32Array(39);
  }
  begin(dt) { this.time += dt; this.z.n = this.zf.n = this.s.n = this.eyes.count = this.orbs.count = 0; for (const g of this.guns) g.count = 0; }
  look(o) { const id = o.id, K = STRAIN[o.type]; return K ? { skin: K[0], shirt: K[1], pants: K[2], tw: K[3], td: K[4], arm: K[5], hunch: K[6] } : { skin: SKIN[id % 5], shirt: SHIRT[id % 8], pants: PANTS[id % 5], tw: 1, td: 1, arm: 1, hunch: 0 }; }
  glowAt(im, m, col) { im.setMatrixAt(im.count, m); im.setColorAt(im.count, col); im.count++; }

  // o: { x, y, z, yaw, type, evo, state, id, speed, phase, stT, flash, morph }
  zombie(o, far = false) {
    const c = far ? this.zf : this.z, i = c.n; if (i >= c.max) return -1; c.n++;
    const L = this.look(o), s = ZTYPES[o.type].scale * (o.evo ? 1.06 : 1) * (1 + (o.morph || 0) * 0.25), t = this.time, id = o.id, brute = o.type === 2, stalk = o.type === 5, runner = o.type === 1 || stalk;
    const w = Math.sin(o.phase), w2 = Math.cos(o.phase), amp = clamp(o.speed / 3, 0, 1.25), fl = o.flash || 0, gl = o.evo ? 1 : o.type === 3 || o.type === 4 ? 0.55 : 0, mo = o.morph || 0;
    let y = o.y; const rise = o.state === ZSTATE.RISE ? 1 - clamp(o.stT / 1.3, 0, 1) : 0, leap = o.state === ZSTATE.LEAP ? 1 : 0;
    if (rise) y -= 1.8 * s * rise ** 1.4;
    root.makeRotationY(o.yaw + mo * Math.sin(t * 40) * 0.3); root.setPosition(o.x, y, o.z); root.multiply(S.makeScale(s, s, s));
    const crouch = stalk ? 0.2 : 0, legL = 0.88 - crouch, bob = Math.abs(w) * 0.05 * amp - 0.02;
    const pitch = (runner ? 0.3 * amp + 0.08 : 0.13) + L.hunch * 0.8 + leap * 0.5, roll = w * 0.07 * amp + Math.sin(id) * 0.07;
    joint(body, root, 0, legL + bob, 0, -pitch, roll, w * 0.12 * amp);
    low.copy(body).multiply(S.makeScale(L.tw, 1, L.td)); c.set('torso', i, low, L.shirt, gl, fl); if (o.type === 4) this.glowAt(this.orbs, low, EYE);
    const sway = Math.sin(t * 1.9 + id * 1.7) * 0.14, attack = o.state === ZSTATE.ATTACK ? Math.sin(clamp(o.stT / 0.75, 0, 1) * Math.PI) : 0, spit = o.state === ZSTATE.SPIT ? Math.sin(clamp(o.stT / 1.2, 0, 1) * Math.PI) : 0, scream = o.state === ZSTATE.SCREAM ? 1 : 0;
    joint(limb, body, 0, 0.55, brute ? -0.09 : 0, pitch * 0.75 + sway * 0.6 + spit * 0.6 + scream * (0.7 + Math.sin(t * 50) * 0.08) - attack * 0.35, sway + Math.sin(id * 5) * 0.2, Math.sin(t * 0.8 + id) * 0.25);
    if (o.type === 6) limb.multiply(S.makeScale(1, 1.28, 1)); else if (o.type === 4) limb.multiply(S.makeScale(0.92, 0.92, 0.92));
    c.set('head', i, limb, L.skin, gl, fl); this.glowAt(this.eyes, limb, o.evo ? EYE2 : EYE);
    for (const k of [0, 1]) {
      const sd = k ? 1 : -1, ph = k ? w : -w, reach = runner ? 0.55 + pitch * 0.6 - ph * 0.95 * amp : 1.12 + Math.sin(id * 7 + k * 2) * 0.35 + Math.sin(t * 2.3 + id + k) * 0.12;
      const chop = attack ? Math.sin(clamp(o.stT / 0.75 * 1.6 - 0.6, 0, 1) * Math.PI) * 1.2 : 0, up = reach * (1 - scream) + attack * (k ? 1.5 : 1.15) - chop + rise * 1.4 + leap * 1.5 - scream * 0.5, rz = sd * (0.1 + attack * 0.25 + scream * 0.9 + (o.type === 4 ? 0.3 : 0));
      joint(limb, body, sd * 0.2 * L.tw, 0.46, 0, up, rz); if (brute) limb.multiply(S.makeScale(1.75, 1.12, 1.75)); else if (L.arm !== 1) limb.multiply(S.makeScale(1, L.arm, 1));
      c.set('uarm', i * 2 + k, limb, id % 3 && !stalk ? L.shirt : L.skin, gl, fl);
      joint(low, limb, 0, -0.28, 0, 0.3 + Math.sin(id * 3 + k) * 0.25 - attack * 0.2); c.set('farm', i * 2 + k, low, L.skin, gl, fl);
      const st = ph * 0.62 * amp + crouch * 2.2 - leap * (k ? 0.9 : 0.2), limp = o.type === 0 && id % 4 === 0 && k ? 0.45 : 1;
      joint(limb, root, sd * 0.095, legL + bob, 0, st * limp, sd * 0.03); if (brute) limb.multiply(S.makeScale(1.35, 1, 1.35)); c.set('thigh', i * 2 + k, limb, L.pants, gl, fl);
      joint(low, limb, 0, -0.41, 0, -Math.max(0, k ? w2 : -w2) * 0.95 * amp * limp - 0.08 - crouch * 3.8); c.set('shin', i * 2 + k, low, L.pants, gl, fl);
    }
    return i;
  }

  // Reads joint positions back out of crowd slot i for the ragdoll to start from.
  capture(crowd, i) {
    const out = new Float32Array(39), put = (n, k, idx, x, y, z) => { crowd.m[k].getMatrixAt(idx, tmp); v3.set(x, y, z).applyMatrix4(tmp); out[n * 3] = v3.x; out[n * 3 + 1] = v3.y; out[n * 3 + 2] = v3.z; };
    for (const k of [0, 1]) { put(k, 'uarm', i * 2 + k, 0, 0, 0); put(2 + k, 'thigh', i * 2 + k, 0, 0, 0); put(5 + k, 'farm', i * 2 + k, 0, 0, 0); put(7 + k, 'farm', i * 2 + k, 0, -0.3, 0); put(9 + k, 'shin', i * 2 + k, 0, 0, 0); put(11 + k, 'shin', i * 2 + k, 0, -0.42, 0); }
    put(4, 'head', i, 0, 0.15, 0); return out;
  }

  ragdoll(r) {
    const o = r.info, zombie = o.kind === 'z', c = zombie ? this.z : this.s, i = c.n; if (i >= c.max) return; c.n++;
    const L = zombie ? this.look(o) : { skin: CLSC[o.cls], shirt: CLSC[o.cls], pants: CLSC[o.cls], tw: 1, td: 1, arm: 1 }, s = r.s, brute = zombie && o.type === 2, sink = r.leaving ? r.leaving * 0.5 : 0, gl = o.evo ? Math.max(0, 1 - r.age * 0.35) : 0;
    const fix = m => { m.elements[13] -= sink; return m; };
    r.torso(body); fix(body); const mid = body.clone();
    c.set('torso', i, low.copy(body).multiply(S.makeScale(s * L.tw, s, s * L.td)), L.shirt, gl, -1);
    if (o.headless) c.set('head', i, HIDE, L.skin); else { r.bone(limb, 4, 0, true); v3.set(0, 0.55 * s, 0).applyMatrix4(mid); // head hangs off the neck and leans toward its own point
      const p = r.p, dx = p[12] - v3.x, dy = p[13] - sink - v3.y, dz = p[14] - v3.z, l = Math.hypot(dx, dy, dz) || 1; const e = mid.elements, ux = new THREE.Vector3(dx / l, dy / l, dz / l), zx = new THREE.Vector3(e[8], e[9], e[10]).addScaledVector(ux, -(e[8] * ux.x + e[9] * ux.y + e[10] * ux.z)).normalize(), xx = new THREE.Vector3().crossVectors(ux, zx);
      limb.makeBasis(xx, ux, zx).setPosition(v3).multiply(S.makeScale(s, s, s)); c.set('head', i, limb, L.skin, gl, -1); if (zombie && r.age < 0.8 && !o.headless) this.glowAt(this.eyes, limb, EYE); }
    for (const k of [0, 1]) {
      const a = brute ? 1.75 : 1, th = brute ? 1.35 : 1;
      r.bone(limb, 0 + k, 5 + k); c.set('uarm', i * 2 + k, fix(limb).multiply(S.makeScale(s * a, s * L.arm, s * a)), zombie && o.id % 3 === 0 ? L.skin : L.shirt, gl, -1);
      r.bone(limb, 5 + k, 7 + k); c.set('farm', i * 2 + k, fix(limb).multiply(S.makeScale(s * a, s * L.arm, s * a)), L.skin, gl, -1);
      r.bone(limb, 2 + k, 9 + k); c.set('thigh', i * 2 + k, fix(limb).multiply(S.makeScale(s * th, s, s * th)), L.pants, gl, -1);
      r.bone(limb, 9 + k, 11 + k); c.set('shin', i * 2 + k, fix(limb).multiply(S.makeScale(s, s, s)), L.pants, gl, -1);
    }
  }

  // o: { x, y, z, yaw, pitch, cls, id, speed, phase, gun, flags, tint, kick }
  soldier(o) {
    const c = this.s, i = c.n; if (i >= c.max) return -1; c.n++;
    const w = Math.sin(o.phase), w2 = Math.cos(o.phase), amp = clamp(o.speed / 5, 0, 1.2), crouch = o.flags & FLAG.CROUCH ? 1 : 0, air = o.flags & FLAG.AIR ? 1 : 0;
    root.makeRotationY(o.yaw); root.setPosition(o.x, o.y, o.z);
    const hip = 0.88 - crouch * 0.34 + Math.abs(w) * 0.04 * amp, tint = CLSC[o.cls], lean = -0.12 * amp - crouch * 0.25;
    joint(body, root, 0, hip, 0, lean, 0, -0.18); c.set('torso', i, body, tint);
    joint(limb, body, 0, 0.55, 0, o.pitch * 0.7 - lean, 0, 0.18); c.set('head', i, limb, o.tint || tint);
    joint(aim, root, 0, hip + 0.44, 0, o.pitch); const rec = o.kick || 0, rl = o.flags & FLAG.RELOAD ? 1 : 0;
    const g = this.guns[o.gun]; if (g) { joint(low, aim, 0.09, 0.0 - rl * 0.08, -0.3 + rec * 0.05, rl * 0.45 + rec * 0.05, rl * 0.4); g.setMatrixAt(g.count++, low); g.instanceMatrix.needsUpdate = true; }
    joint(limb, aim, 0.21, 0.02, 0.02, 0.35, 0.12); c.set('uarm', i * 2 + 1, limb, tint); joint(low, limb, 0, -0.27, 0, 1.5, -0.45); c.set('farm', i * 2 + 1, low, tint);
    joint(limb, aim, -0.2, 0.02, -0.02, 1.05 - rl * 0.4, 0.45); c.set('uarm', i * 2, limb, tint); joint(low, limb, 0, -0.27, 0, 0.55 + rl * 0.5, 0.35); c.set('farm', i * 2, low, tint);
    for (const k of [0, 1]) {
      const sd = k ? 1 : -1, st = (k ? w : -w) * 0.72 * amp + crouch * 0.85 + air * (k ? 0.7 : 0.1) + (amp < 0.1 && !crouch ? (k ? -0.16 : 0.18) : 0);
      joint(limb, root, sd * 0.105, hip, 0, st, sd * 0.07); c.set('thigh', i * 2 + k, limb, tint);
      joint(low, limb, 0, -0.41, 0, -Math.max(0, k ? w2 : -w2) * 1.1 * amp - crouch * 1.35 - air * 0.8 - (amp < 0.1 ? 0.1 : 0)); c.set('shin', i * 2 + k, low, tint);
    }
    return i;
  }
  end() { this.z.flush(); this.zf.flush(); this.s.flush(); for (const m of [this.eyes, this.orbs]) { m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; m.visible = m.count > 0; } for (const g of this.guns) g.visible = g.count > 0; }
}
