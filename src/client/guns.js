// Puts guns together from gunmodels.js plus attachments. The same mesh is the first person view, the squad's gun and the armory preview.
import * as THREE from 'three';
import { mergeGeometries } from 'three';
import { cbox, ccyl } from './city.js';
import { patch } from './gfx.js';
import { WEAPON_IDS } from '../shared/config.js';
import { MODELS, magParts, extr, STEEL, BLACK, POLY } from './gunmodels.js';

const RED = [9, 0.35, 0.2], BLUE = [0.6, 3.2, 8], DRK = BLACK, MET = STEEL, X = Math.PI / 2;

export function buildGun(id, att = {}) {
  const m = MODELS[id](att.spent), P = [...m.p, ...magParts(m.mag, att.mag)], glow = [];
  const [rz, ry] = m.rail; let sight = ry + 0.024, scoped = false;
  const optic = att.optic || 'iron';
  if (optic === 'iron' && m.iron) { // each gun's own sights
    const [f, top, r] = m.iron; sight = top; if (m.bead) glow.push([0, top - 0.002, -f, 0.0022]);
    else { const base = m.muzzle < 0.3 ? ry : ry + 0.004, small = m.muzzle < 0.3, w = small ? 0.0042 : 0.0045, ear = small ? base : top - 0.011; if (!m.ring) P.push(cbox(0.0028, 0.014, 0.004, DRK, 0, top - 0.007, -f)); P.push(...[-1, 1].map(q => cbox(w, top - ear + 0.001, 0.007, DRK, q * (w / 2 + 0.0035), (top + ear) / 2, -r))); if (!small) P.push(cbox(0.016, ear - base + 0.001, 0.006, DRK, 0, (ear + base) / 2, -r), cbox(0.022, 0.006, 0.022, DRK, 0, base - 0.001, -r)); glow.push([0, top - 0.002, -f + 0.003, m.muzzle < 0.3 ? 0.0014 : 0.0022]); }
  } else if (optic === 'iron' && m.hip) sight = ry + 0.03; else if (optic === 'iron') { sight = ry + 0.024; const f = m.muzzle - 0.05; P.push(cbox(0.003, sight - m.my, 0.005, DRK, 0, (sight + m.my) / 2, -f), ...[-1, 1].map(q => cbox(0.006, 0.024, 0.008, DRK, q * 0.007, ry + 0.012, -rz + 0.03))); glow.push([0, sight - 0.002, -f + 0.004, 0.0022]); }
  else if (optic === 'dot') { sight = ry + 0.034; P.push(cbox(0.03, 0.014, 0.05, DRK, 0, ry + 0.007, -rz), ...[-1, 1].map(s => cbox(0.004, 0.042, 0.013, MET, s * 0.021, ry + 0.034, -rz)), cbox(0.046, 0.004, 0.02, MET, 0, ry + 0.056, -rz)); glow.push([0, sight, -rz, 0.0022, RED]); }
  else if (optic === 'holo') { sight = ry + 0.034; P.push(cbox(0.04, 0.018, 0.085, POLY, 0, ry + 0.008, -rz), ...[-1, 1].map(s => cbox(0.005, 0.05, 0.05, POLY, s * 0.028, ry + 0.036, -rz - 0.012)), cbox(0.061, 0.006, 0.05, POLY, 0, ry + 0.062, -rz - 0.012)); glow.push([0, sight, -rz - 0.02, 0.0018, RED], ['ring', sight, -rz - 0.02, 0.013, RED]); }
  else { scoped = true; sight = ry + 0.042; P.push(ccyl(0.017, 0.017, 0.17, 14, DRK, 0, sight, -rz, X), ccyl(0.027, 0.02, 0.06, 16, DRK, 0, sight, -rz - 0.11, X), ccyl(0.021, 0.023, 0.05, 16, DRK, 0, sight, -rz + 0.1, X), cbox(0.024, 0.03, 0.02, MET, 0, ry + 0.012, -rz - 0.045), cbox(0.024, 0.03, 0.02, MET, 0, ry + 0.012, -rz + 0.045), ccyl(0.01, 0.01, 0.02, 10, MET, 0, sight + 0.022, -rz), ccyl(0.01, 0.01, 0.02, 10, MET, 0.022, sight, -rz, 0, X)); glow.push(['lens', sight, -rz - 0.141, 0.022]); }
  let mz = m.muzzle; const wide = m.hip ? 3 : 1, round = (r, z0, z1, c, n = 16) => ccyl(r * wide, r * wide, z1 - z0, n, c, 0, m.my, -(z0 + z1) / 2, X); // the minigun's go around all six barrels
  if (att.muzzle === 'silencer') { P.push(round(0.0175, mz - 0.01, mz + 0.165, DRK), round(0.0185, mz - 0.015, mz + 0.012, MET), round(0.0181, mz + 0.15, mz + 0.158, MET)); mz += 0.165; }
  if (att.muzzle === 'comp') { P.push(round(0.0155, mz - 0.01, mz + 0.06, MET), ...[0, 1, 2].map(i => cbox(0.0325 * wide, 0.012, 0.009, 0x050506, 0, m.my + 0.003, -mz - 0.012 - i * 0.017))); mz += 0.06; }
  if (att.muzzle === 'heavy') { const L = Math.min(0.24, m.muzzle * 0.36); P.push(round(0.0158, mz - L, mz, MET), round(0.0185, mz - 0.03, mz + 0.012, DRK)); mz += 0.012; }
  const [uz, uy] = m.under;
  if (att.grip === 'vert') P.push(ccyl(0.016, 0.013, 0.085, 10, POLY, 0, uy - 0.045, -uz), cbox(0.032, 0.012, 0.05, DRK, 0, uy - 0.004, -uz));
  if (att.grip === 'angled') P.push(extr([[uz - 0.06, uy], [uz + 0.05, uy], [uz + 0.04, uy - 0.014], [uz - 0.03, uy - 0.05], [uz - 0.06, uy - 0.04]], 0.03, POLY, 0.006));
  if (att.grip === 'laser') { P.push(cbox(0.026, 0.024, 0.07, DRK, 0, uy - 0.014, -uz)); glow.push([0, uy - 0.014, -uz - 0.037, 0.006]); }
  const flat = P.map(g => { const h = g.index ? g.toNonIndexed() : g; if (h.attributes.uv) h.deleteAttribute('uv'); return h; });
  const lights = glow.map(([k, y, z, r, c = BLUE]) => { const g = k === 'ring' ? new THREE.RingGeometry(r * 0.86, r, 28) : k === 'lens' ? new THREE.CircleGeometry(r, 18).rotateY(Math.PI) : new THREE.BoxGeometry(r * 2, r * 2, 0.0015); const n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g.translate(k === 'ring' || k === 'lens' ? 0 : k, y, z); });
  return { body: mergeGeometries(flat), glow: lights.length ? mergeGeometries(lights.map(g => { const h = g.toNonIndexed(); return h; })) : null, muzzle: new THREE.Vector3(0, m.my, -mz), sight, scoped, glass: optic === 'dot' || optic === 'holo', under: m.hold || m.under, hip: !!m.hip, len: m.muzzle, pose: m.pose };
}
export const worldGuns = () => WEAPON_IDS.map(id => buildGun(id).body);

export const gunMaterial = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.42 }), {
  vPars: 'varying vec3 vO;', vMain: 'vO = position;', fPars: 'varying vec3 vO; float gp;',
  // Pixel grain on metal and polymer, long streaks on wood, bare steel specks where the finish has worn
  color: `vec3 po = floor(vO * 260.0 + 0.21) / 260.0; gp = texture2D(uNoise, vec2(po.x * 5.0 + po.z * 7.0, po.y * 9.0)).b; float gw = texture2D(uNoise, vec2(po.z * 0.9 + po.x, po.y * 11.0)).r, wd = step(diffuseColor.b * 2.2, diffuseColor.r);
    diffuseColor.rgb *= mix(0.8 + 0.4 * gp, 0.55 + 0.95 * gw, wd); diffuseColor.rgb += (1.0 - wd) * step(0.86, gp) * 0.035;`,
  rough: 'roughnessFactor = clamp(roughnessFactor + (gp - 0.5) * 0.3, 0.12, 1.0);',
  emissive: 'if (diffuseColor.b > diffuseColor.r * 3.0 && diffuseColor.b > 0.25) totalEmissiveRadiance += vec3(0.05, 0.45, 1.3) * 0.8;',
});

export class ViewModel {
  constructor(gfx) {
    this.gfx = gfx; this.root = new THREE.Group(); gfx.vm.add(this.root); this.mat = gunMaterial(); this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.gun = new THREE.Group(); this.root.add(this.gun); this.body = new THREE.Mesh(undefined, this.mat); this.glow = new THREE.Mesh(undefined, this.glowMat); this.gun.add(this.body, this.glow);
    const sl = 0x3a4656, gl = 0x171b20, arm = s => { const g = new THREE.Group(), P = [ccyl(0.036, 0.058, 0.55, 14, sl, 0, 0, 0.335, X), ccyl(0.0385, 0.0385, 0.012, 12, 0x2f9dff, 0, 0, 0.07, X), ccyl(0.03, 0.034, 0.05, 10, gl, 0, 0, 0.04, X), cbox(0.066, 0.036, 0.075, gl, 0, 0, -0.012), ...[0, 1, 2, 3].map(i => cbox(0.015, 0.02, 0.055, gl, -0.025 + i * 0.0166, -0.017, -0.055, 0.9)), cbox(0.018, 0.02, 0.055, gl, s * -0.04, 0.008, -0.03, 0.2, s * 0.5)]; g.add(new THREE.Mesh(mergeGeometries(P.map(q => { const h = q.index ? q.toNonIndexed() : q; if (h.attributes.uv) h.deleteAttribute('uv'); return h; })), this.mat)); this.gun.add(g); return g; };
    this.rh = arm(1); this.lh = arm(-1);
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: flashTex() })); this.flash.visible = false; this.gun.add(this.flash);
    this.kick = 0; this.kickRot = 0; this.sway = new THREE.Vector2(); this.bob = 0; this.ads = 0; this.eq = 0; this.flashT = 0; this.side = 0;
  }
  equip(def, model) { this.def = def; this.m = model; this.body.geometry = model.body; if (model.glow) { this.glow.geometry = model.glow; this.glow.visible = true; } else this.glow.visible = false; this.eq = 1; this.rh.position.set(0.004, -0.055, 0.03); this.rh.rotation.set(0.42, 0.2, 0); const [uz, uy] = model.under, short = model.len < 0.3; this.lh.position.set(-0.006, short ? -0.075 : uy - 0.035, short ? 0.0 : -uz + 0.03); this.lh.rotation.set(short ? 0.5 : 0.52, short ? -0.5 : -0.42, 0.15); }
  show(model) { this.m = model; this.body.geometry = model.body; } // same gun, other mesh: the RPG with and without its warhead
  fire(k) { this.kick = Math.min(1.6, this.kick + 0.6 + k * 12); this.kickRot = Math.min(0.2, this.kickRot + k * 2.2); this.side = (Math.random() - 0.5) * k * 1.2; this.flashT = this.def.quiet ? 0.02 : 0.045; this.flash.rotation.z = Math.random() * 6.28; this.flash.scale.setScalar((this.def.quiet ? 0.35 : 0.8 + Math.random() * 0.5) * (this.def.pellets > 1 || this.def.dmg > 100 ? 1.5 : 1)); }
  // st: { dt, ads 0..1, speed, grounded, slide, lookX, lookY, reload 0..1 or -1, time }
  update(st) {
    const { dt } = st, m = this.m; if (!m) return;
    this.eq = Math.max(0, this.eq - dt / (this.def.swap || 0.38)); this.kick *= Math.exp(-dt * 15); this.kickRot *= Math.exp(-dt * 12); this.flashT -= dt;
    this.sway.x += (THREE.MathUtils.clamp(-st.lookX * 0.0011, -0.035, 0.035) - this.sway.x) * Math.min(1, dt * 12); this.sway.y += (THREE.MathUtils.clamp(st.lookY * 0.0011, -0.03, 0.03) - this.sway.y) * Math.min(1, dt * 12);
    const mv = st.grounded ? Math.min(1, st.speed / 7) : 0; this.bob += dt * (6 + st.speed * 0.95); const a = st.ads, h = 1 - a * 0.92;
    const bx = Math.cos(this.bob) * 0.011 * mv * h, by = -Math.abs(Math.sin(this.bob)) * 0.013 * mv * h + Math.sin(st.time * 1.6) * 0.0018 * h;
    const hip = m.pose ? m.pose : m.hip ? [0.19, -0.25, -0.5] : m.len < 0.3 ? [0.13, -0.13, -0.46] : [0.165, -0.175, -0.44], aimZ = m.len < 0.3 ? -0.42 : m.scoped ? -0.3 : m.glass ? -0.17 : -0.34; // reflex and holo sights come right up to your eye
    const g = this.gun, r = st.reload >= 0 ? Math.sin(Math.min(1, st.reload * 1.02) * Math.PI) : 0, eq = this.eq * this.eq;
    g.position.set(hip[0] * (1 - a) + bx + this.sway.x * h, (hip[1] * (1 - a) - m.sight * a) + by + this.sway.y * h - eq * 0.25 - r * 0.05, (hip[2] * (1 - a) + aimZ * a) + this.kick * 0.035);
    g.rotation.set(this.kickRot * (1 - a * 0.7) + this.sway.y * 1.2 * h - eq * 0.9 + r * 0.42, this.sway.x * 1.6 * h + (1 - a) * 0.035 + this.side * h, (st.slide ? 0.3 : 0) * h - this.sway.x * 1.5 * h + r * -0.55 + bx * 1.2);
    const l = st.reload; this.lh.visible = true; if (l >= 0) { const q = Math.sin(Math.min(1, l * 1.4) * Math.PI); this.lh.position.y = (m.len < 0.3 ? -0.075 : m.under[1] - 0.035) - q * 0.16; } 
    this.flash.visible = this.flashT > 0; this.flash.position.copy(m.muzzle).add(new THREE.Vector3(0, 0, -0.05));
    this.gfx.vmFlash.intensity = this.flashT > 0 ? (this.def.quiet ? 0.3 : 2.2) : 0; this.gfx.vmFlash.position.copy(g.position).add(new THREE.Vector3(0, 0.05, -m.len));
    this.root.visible = !(m.scoped && a > 0.85);
  }
}
function flashTex() { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.translate(16, 16); const r = g.createRadialGradient(0, 0, 0, 0, 0, 9); r.addColorStop(0, '#fff'); r.addColorStop(0.5, '#ffd890'); r.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = r; g.fillRect(-16, -16, 32, 32); g.fillStyle = '#ffdc9a'; for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(-2, 0); g.lineTo(0, i % 2 ? 15 : 10); g.lineTo(2, 0); g.fill(); } const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t; }
