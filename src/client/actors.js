// The horde and the squad: every body part is one instanced mesh, posed on the CPU each frame.
// Smooth, human proportions; the pixel look comes from an object-space texel grid in the shader.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three';
import { ZTYPES, ZSTATE, clamp } from '../shared/config.js';
import { FLAG } from '../shared/protocol.js';
import { patch } from './gfx.js';
import { cbox } from './city.js';
import { Horde, BONE } from './horde.js';
import { buildLooks, lookOf } from './zombies.js';

const M = THREE.Matrix4, root = new M(), body = new M(), limb = new M(), low = new M(), chest = new M(), tmp = new M(), S = new M(), aim = new M();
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
const W = 0xffffff;

// Origins sit at the joint; limbs hang along -y. White vertices take the instance tint.
const hand = (hex, claw) => { if (LOD < 1) return [loft([[0, 0.028, 0.02], [-0.085, 0.045, 0.02], [-0.17, 0.02, 0.01]], hex, 8)]; const P = [loft([[0, 0.028, 0.02], [-0.03, 0.043, 0.022], [-0.085, 0.045, 0.02], [-0.1, 0.03, 0.015]], hex, 8)]; for (let i = 0; i < 4; i++) P.push(rot(loft([[0, 0.011, 0.011], [-0.045, 0.01, 0.01], [-0.085 - (i % 3) * 0.008, 0.005, 0.006]], claw && i % 2 ? 0x3a3a2a : hex, 5), 0.25, 0, (i - 1.5) * 0.09, (i - 1.5) * 0.022, -0.092, -0.004)); P.push(rot(loft([[0, 0.013, 0.013], [-0.06, 0.008, 0.008]], hex, 5), 0.4, 0, 0.7, 0.04, -0.03, -0.01)); return P; };
const head = (skin, zombie) => [
  loft([[-0.06, 0.062, 0.06, 0, 0.015], [0.02, 0.055, 0.056, 0, 0.012], [0.055, 0.06, 0.07, 0, -0.012]], skin, 10), // neck
  loft([[0.035, 0.03, 0.03, 0, -0.07], [0.055, 0.052, 0.062, 0, -0.045], [0.09, 0.066, 0.085, 0, -0.024], [0.13, 0.076, 0.098, 0, -0.008], [0.17, 0.081, 0.104, 0, 0.002], [0.21, 0.082, 0.106, 0, 0.006], [0.25, 0.075, 0.097, 0, 0.01], [0.28, 0.055, 0.072, 0, 0.012], [0.297, 0.022, 0.03, 0, 0.014]], skin, 14),
  rot(loft([[0, 0.012, 0.012], [0.05, 0.007, 0.008]], skin, 6), -0.35, 0, 0, 0, 0.115, -0.11), // nose
  ...[-1, 1].map(s => cbox(0.034, 0.017, 0.02, zombie ? 0x100c08 : 0x2a1c14, s * 0.034, 0.171, -0.093)), // sockets
  ...[-1, 1].map(s => rot(loft([[-0.03, 0.008, 0.016], [0.03, 0.01, 0.022]], skin, 6), 0, 0, 0, s * 0.084, 0.15, 0.012)),
];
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

const bodyMat = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.02 }), {
  vPars: 'attribute vec2 aFx; varying vec2 vFx; varying vec3 vO;', vMain: 'vFx = aFx; vO = position;',
  fPars: 'varying vec2 vFx; varying vec3 vO; float px1, px2;',
  // 1.8 cm texels locked to the limb, two octaves of cloth variation, then camo
  color: `vec3 po = floor(vO * 55.0 + 0.37) / 55.0; vec2 puv = vec2(po.x * 0.9 + po.z * 1.3, po.y * 1.1);
    px1 = texture2D(uNoise, puv * 3.6 + 0.11).b; px2 = texture2D(uNoise, puv * 0.62 + vec2(0.3, 0.7)).r; float bl = texture2D(uNoise, puv * 0.85 + 0.5).g;
    diffuseColor.rgb *= 0.78 + 0.42 * px1; diffuseColor.rgb *= mix(1.0, 0.6, step(0.53, px2 + (px1 - 0.5) * 0.05)) * mix(1.0, 1.28, step(0.56, bl));`,
  emissive: `totalEmissiveRadiance += vec3(uHeat) * 1.6;
    float rim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 3.0);
    totalEmissiveRadiance += diffuseColor.rgb * rim * vec3(0.7, 1.3, 2.2) * 0.9; totalEmissiveRadiance += diffuseColor.rgb * 0.22 * vec3(0.7, 0.85, 1.25);`,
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
const TONES = C([0xffffff, 0xd8e6d0, 0xf4dcc4, 0xc9d4e2, 0xb09078, 0x86705f]), SHIRT = C([0x5f7fa8, 0xa84c3e, 0xd0ccc0, 0x5c8068, 0x8c3f55, 0x46609c, 0xe0d8c0, 0x8a7a4a]), PANTS = C([0x5a78a4, 0x8a7a64, 0x70767e, 0x3e4650, 0x9a8a70]);
const CLSC = C([0x3a4a60, 0x4a4438, 0x33504e, 0x443f5c]);
export const PLAYER_COLORS = [0x37b6ff, 0xffb52e, 0xc58bff, 0xff7ab0, 0xfff07a, 0xffffff];

export class Actors {
  constructor(scene, gunGeos) {
    const Z = buildLooks(); this.looks = Z.looks; this.z = new Horde(scene, Z.looks, Z.art, 260); this.s = new Crowd(scene, sGeo(), bodyMat(), 34);
    this.guns = gunGeos.map(g => { const m = new THREE.InstancedMesh(g, patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.6 })), 16); m.frustumCulled = false; m.castShadow = true; scene.add(m); return m; });
    this.time = 0;
  }
  begin(dt) { this.time += dt; this.z.begin(); this.s.n = 0; for (const g of this.guns) g.count = 0; }
  body(o, far, glow, flash, char, shadow) { const id = o.id, l = lookOf(o), t = this.looks[l].tint; return this.z.add(l, far, TONES[id * 7 % 6], t ? t[0] : SHIRT[id * 5 % 8], t ? t[1] : PANTS[id * 3 % 5], glow, flash, (id * 0.137) % 1, char, shadow); }

  // o: { x, y, z, yaw, type, evo, state, id, speed, phase, stT, flash, morph }
  zombie(o, far = false) {
    const H = this.z, r = this.body(o, far, o.evo ? 1 : 0, o.flash || 0, o.burn ? 0.7 : 0); if (r < 0) return -1;
    const J = this.looks[lookOf(o)].J, s = ZTYPES[o.type].scale / (o.type === 2 ? 1.12 : 1) * (o.evo ? 1.06 : 1) * (1 + (o.morph || 0) * 0.25), t = this.time, id = o.id, brute = o.type === 2, stalk = o.type === 5, runner = o.type === 1 || stalk, h1 = (id * 0.618) % 1, h2 = (id * 0.377) % 1;
    const w = Math.sin(o.phase), w2 = Math.cos(o.phase), amp = clamp(o.speed / 3, 0, 1.25), mo = o.morph || 0, side = id % 2 ? 1 : -1, limp = !runner && !brute ? 0.35 + h1 * 0.5 : 0; // every walker drags one leg a little differently
    let y = o.y; const rise = o.state === ZSTATE.RISE ? 1 - clamp(o.stT / 1.3, 0, 1) : 0, leap = o.state === ZSTATE.LEAP ? 1 : 0; if (rise) y -= 1.8 * s * rise ** 1.4;
    root.makeRotationY(o.yaw + mo * Math.sin(t * 40) * 0.3); root.setPosition(o.x, y, o.z); root.multiply(S.makeScale(s, s, s));
    const attack = o.state === ZSTATE.ATTACK ? Math.sin(clamp(o.stT / 0.75, 0, 1) * Math.PI) : 0, spit = o.state === ZSTATE.SPIT ? Math.sin(clamp(o.stT / 1.2, 0, 1) * Math.PI) : 0, scream = o.state === ZSTATE.SCREAM ? 1 : 0, stun = o.state === ZSTATE.STUN ? 1 : 0; // stunned: head rolling, arms up over the face
    const crouch = stalk ? 0.26 : 0.05 + h2 * 0.06, bob = Math.abs(w) * 0.045 * amp - 0.015, lurch = w * side * 0.1 * amp * (0.4 + limp), hunch = (runner ? 0.5 : 0.36) + h1 * 0.2 + leap * 0.4 + (stalk ? 0.55 : 0) - scream * 0.5, lean = (runner ? 0.22 * amp : 0.04) + (stalk ? 0.35 : 0);
    const hipY = J[0][1] - crouch * 0.8 + bob; joint(body, root, lurch * 0.3, hipY, 0, -lean, lurch * 0.7, w * 0.16 * amp); H.bone(r, BONE.hips, body);
    joint(limb, body, 0, J[1][1] - J[0][1], 0, -hunch + attack * 0.1 - spit * 0.25, side * (0.1 + h2 * 0.12) - lurch * 0.6 + stun * Math.sin(t * 2.6 + id) * 0.2, -w * 0.3 * amp + side * 0.12 - attack * side * 0.35); chest.copy(limb); H.bone(r, BONE.chest, chest);
    const tw = Math.sin(t * 9 + id * 3) > 0.97 ? Math.sin(t * 60) * 0.25 : 0; joint(limb, chest, 0, J[2][1] - J[1][1], J[2][2], lean + hunch * 0.72 + Math.sin(t * 1.3 + id) * 0.08 + spit * 0.55 + scream * (0.75 + Math.sin(t * 50) * 0.07) - attack * 0.2, -side * (0.18 + h1 * 0.3) + Math.sin(t * 1.1 + id * 1.7) * 0.1 + tw, Math.sin(t * 0.8 + id) * 0.25 + tw + stun * Math.sin(t * 5 + id) * 0.4); H.bone(r, BONE.head, limb);
    joint(low, limb, 0, J[3][1] - J[2][1], 0, -(0.16 + h2 * 0.2 + (o.type === 3 ? 0.35 : o.type === 6 ? 0.45 : 0) + Math.abs(Math.sin(t * 2.1 + id)) * 0.12 + attack * 0.45 + spit * 0.5 + scream * 0.75), side * 0.05); H.bone(r, BONE.jaw, low);
    for (const k of [0, 1]) {
      const sd = k ? 1 : -1, ph = k ? w : -w, lead = sd === side, sw = Math.sin(t * 2.1 + id + k * 2) * 0.12; // one arm reaches, the other hangs
      const reach = runner ? 0.35 + hunch * 0.6 - ph * 0.95 * amp : brute ? 0.55 - ph * 0.35 * amp + sw : lead ? 1.15 + h1 * 0.4 + sw : 0.35 + h2 * 0.5 - ph * 0.25 * amp + sw * 1.5;
      const chop = attack ? Math.sin(clamp(o.stT / 0.75 * 1.6 - 0.6, 0, 1) * Math.PI) * 1.2 : 0, up = reach * (1 - scream) + hunch * 0.5 + attack * (lead ? 1.5 : 1.3) - chop + rise * 1.4 + leap * 1.5 - scream * 0.5 + stun * (1.5 - reach), i = BONE.uaL + k;
      joint(limb, chest, J[4 + k][0], J[4 + k][1] - J[1][1], J[4 + k][2], up, sd * (0.1 + attack * 0.2 + scream * 0.8 + (brute ? 0.22 : 0)), sd * -0.15); H.bone(r, i, limb);
      joint(low, limb, 0, J[6 + k][1] - J[4 + k][1], 0, 0.28 + (lead ? 0.15 : 0.35) * h1 + (runner ? 0.7 : 0) + (stalk ? 0.3 : 0) - attack * 0.2 + stun * 1.5, sd * -0.1); H.bone(r, BONE.faL + k, low);
      joint(limb, low, 0, J[8 + k][1] - J[6 + k][1], 0, lead ? -0.35 : 0.25 + h2 * 0.4, sd * (h1 - 0.5) * 0.7); H.bone(r, BONE.haL + k, limb);
      const drag = lead ? 1 - limp : 1, st = ph * 0.6 * amp * drag + crouch * 2.6 - leap * (k ? 0.9 : 0.2), kn = -Math.max(0, k ? w2 : -w2) * 0.95 * amp * (runner ? 1.35 : drag) - 0.08 - crouch * 4.2 - leap * 0.5;
      joint(limb, root, lurch * 0.3 + J[10 + k][0], hipY, 0, st, sd * (0.04 + (lead ? limp * 0.12 : 0)), -sd * (lead ? limp * 0.5 : 0.08)); H.bone(r, BONE.thL + k, limb);
      joint(low, limb, 0, J[12 + k][1] - J[10 + k][1], 0, kn); H.bone(r, BONE.shL + k, low);
      joint(limb, low, 0, J[14 + k][1] - J[12 + k][1], 0, clamp(-(st + kn), -0.5, 0.7) * 0.85); H.bone(r, BONE.ftL + k, limb);
    }
    return r;
  }

  // Reads joint positions back out of a body so the ragdoll starts from the exact same pose.
  capture(slot, soldier) {
    const out = new Float32Array(39), at = (n, m, x, y, z) => { v3.set(x, y, z).applyMatrix4(m); out[n * 3] = v3.x; out[n * 3 + 1] = v3.y; out[n * 3 + 2] = v3.z; };
    if (soldier) { const put = (n, k, idx, x, y, z) => { this.s.m[k].getMatrixAt(idx, tmp); at(n, tmp, x, y, z); }; for (const k of [0, 1]) { put(k, 'uarm', slot * 2 + k, 0, 0, 0); put(2 + k, 'thigh', slot * 2 + k, 0, 0, 0); put(5 + k, 'farm', slot * 2 + k, 0, 0, 0); put(7 + k, 'farm', slot * 2 + k, 0, -0.3, 0); put(9 + k, 'shin', slot * 2 + k, 0, 0, 0); put(11 + k, 'shin', slot * 2 + k, 0, -0.42, 0); } put(4, 'head', slot, 0, 0.15, 0); return out; }
    const H = this.z, put = (n, b, y) => at(n, H.read(slot, b, tmp), 0, y, 0); for (const k of [0, 1]) { put(k, BONE.uaL + k, 0); put(2 + k, BONE.thL + k, 0); put(5 + k, BONE.faL + k, 0); put(7 + k, BONE.haL + k, -0.03); put(9 + k, BONE.shL + k, 0); put(11 + k, BONE.ftL + k, -0.02); } put(4, BONE.head, 0.15); return out;
  }

  ragdoll(r, shadow) {
    const o = r.info, zombie = o.kind === 'z', s = r.s, sink = r.leaving ? r.leaving * 0.5 : 0, fix = m => { m.elements[13] -= sink; return m; }, size = (m, k = s) => m.multiply(S.makeScale(k, k, k));
    const headAt = (from, J) => { v3.set(0, J, 0).applyMatrix4(from); const p = r.p, dx = p[12] - v3.x, dy = p[13] - sink - v3.y, dz = p[14] - v3.z, l = Math.hypot(dx, dy, dz) || 1, e = from.elements, ux = new THREE.Vector3(dx / l, dy / l, dz / l), zx = new THREE.Vector3(e[8], e[9], e[10]).normalize(); zx.addScaledVector(ux, -zx.dot(ux)).normalize(); const xx = new THREE.Vector3().crossVectors(ux, zx); return size(limb.makeBasis(xx, ux, zx).setPosition(v3)); };
    if (!zombie) {
      const c = this.s, i = c.n; if (i >= c.max) return; c.n++; const col = CLSC[o.cls]; size(fix(r.torso(body))); c.set('torso', i, body, col, 0, -1); c.set('head', i, headAt(body, 0.55), col, 0, -1);
      for (const k of [0, 1]) for (const [part, a, b] of [['uarm', 0, 5], ['farm', 5, 7], ['thigh', 2, 9], ['shin', 9, 11]]) { r.bone(limb, a + k, b + k); c.set(part, i * 2 + k, size(fix(limb)), col, 0, -1); } return;
    }
    const H = this.z, n = this.body(o, false, o.evo ? Math.max(0, 1 - r.age * 0.35) : 0, -1, o.char || 0, shadow); if (n < 0) return; const J = this.looks[lookOf(o)].J;
    size(fix(r.torso(body))); H.bone(n, BONE.hips, body); joint(chest, body, 0, J[1][1] - J[0][1], 0, 0); H.bone(n, BONE.chest, chest); const hd = headAt(chest, J[2][1] - J[1][1]); if (o.headless) hd.multiply(HIDE); H.bone(n, BONE.head, hd); joint(low, hd, 0, J[3][1] - J[2][1], 0, -0.45); H.bone(n, BONE.jaw, low);
    for (const k of [0, 1]) { for (const [b, a, z] of [[BONE.uaL, 0, 5], [BONE.faL, 5, 7], [BONE.thL, 2, 9], [BONE.shL, 9, 11]]) { r.bone(limb, a + k, z + k); size(fix(limb)); H.bone(n, b + k, limb); if (b === BONE.faL) { joint(low, limb, 0, J[8 + k][1] - J[6 + k][1], 0, 0.3); H.bone(n, BONE.haL + k, low); } if (b === BONE.shL) { joint(low, limb, 0, J[14 + k][1] - J[12 + k][1], 0, -0.25); H.bone(n, BONE.ftL + k, low); } } }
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
  end() { this.z.flush(); this.s.flush(); for (const g of this.guns) g.visible = g.count > 0; }
}
