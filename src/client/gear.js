// Your pack: grenades, launcher rounds, C4 and claymores. Also everything of the kind that is in the air or planted. The drone itself flies in powers.js.
import * as THREE from 'three';
import { WEAPONS, GRENADES, GADGETS, packOf } from '../shared/config.js';
import { groundH } from '../shared/layout.js';
import { patch } from './gfx.js';
import { gunMaterial } from './guns.js';
import { GEAR_MODELS, ROTORS } from './gearmodels.js';

// How each thing flies. g: gravity, speed: leaves at, top: rockets burn up to this, bounce: rolls until the fuse runs out, stick: stays where it lands, otherwise it goes off on contact.
export const FLY = {
  frag: { g: 19, bounce: true }, fire: { g: 19, bounce: true }, stun: { g: 19, bounce: true }, c4: { g: 19, stick: true },
  rocket: { g: 0, speed: 45, top: 115 }, shell: { g: 14, speed: 62 }, dbomb: { g: 19, mesh: 'frag' },
};
const V = (a, d = 2) => a.map(q => +q.toFixed(d)), UP = new THREE.Vector3(0, 1, 0), MOON = 1.7; // small things are drawn a little larger than life so you can see them in the dark

export class Gear {
  constructor(game) { this.g = game; this.mat = gunMaterial(); this.geo = {}; this.air = []; this.charges = new Map(); this.hudT = 0; this.v = new THREE.Vector3(); this.q = new THREE.Quaternion(); }
  model(k) { return this.geo[k] ||= GEAR_MODELS[k](); }
  mesh(k, s = 1) { const m = new THREE.Mesh(this.model(k), this.mat); m.scale.setScalar(s); m.castShadow = true; this.g.gfx.scene.add(m); return m; }
  // Lit a little by its own lamps, or you would lose it against the night.
  drone() { this.lit ||= patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 }), { emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.5, 0.62, 0.8) * 0.9;' }); this.lamp ||= new THREE.MeshBasicMaterial({ vertexColors: true }); this.lamp.color.setRGB(4, 4, 4); const m = this.mesh('drone', 1.9); m.material = this.lit; m.add(new THREE.Mesh(this.model('lamps'), this.lamp)); m.rotors = ROTORS.map(p => { const r = new THREE.Mesh(this.model('rotor'), this.lit); r.position.fromArray(p); m.add(r); return r; }); return m; }

  // ---- the pack ------------------------------------------------------------------------------
  // A full pack. It is yours, not the soldier's, so it comes along when you switch.
  deal() {
    const { gear, perks } = this.g.load, P = packOf(gear, perks), N = GRENADES[gear.nade], H = WEAPONS[gear.heavy], G = GADGETS[gear.gadget]; this.clear();
    this.nade = { ...P[N.blast], n: P[N.blast].max, t: 0, name: N.name }; this.gadget = { ...P[G.blast], n: G.max, t: 0, name: G.name }; this.heavy = { ...P[H.blast], n: H.spare, t: 0, name: H.name, loaded: H.mag };
  }
  clear() { for (const o of this.air) this.g.gfx.scene.remove(o.mesh); this.air = []; for (const id of [...this.charges.keys()]) this.gone(id); }
  wait(p) { return Math.max(1, Math.ceil(p.refill - p.t)); }
  refill(dt) {
    if (!this.nade) return; let ch = false;
    for (const p of [this.nade, this.gadget, this.heavy]) { if (p.n + (p.loaded || 0) >= p.max || (p === this.gadget && this.g.powers.active?.k === 'drone')) { p.t = 0; continue; } p.t += dt; if (p.t >= p.refill) { p.t = 0; p.n++; ch = true; } }
    this.hudT -= dt; if (ch || this.hudT <= 0) { this.hudT = 0.5; this.g.hudPack(); }
  }
  get wired() { let n = 0; for (const c of this.charges.values()) if (c.own && c.k === 'c4') n++; return n; }

  // ---- using it ------------------------------------------------------------------------------
  toss(k, a, v, own = true, A = null) { const F = FLY[k]; if (!F || this.air.length > 60) return; this.air.push({ k, F, p: a.slice(0, 3), v: v.slice(0, 3), t: GRENADES[k]?.fuse ?? 6, own, A, mesh: this.mesh(F.mesh || k, k === 'rocket' ? 1.15 : MOON), spin: Math.random() * 6, puff: 0 }); if (own) this.g.send({ t: 'throw', k, a: V(a), v: V(v) }); }
  throwAhead(k, speed, lift) { const m = this.g.mover, cp = Math.cos(m.pitch), d = [-Math.sin(m.yaw) * cp, Math.sin(m.pitch), -Math.cos(m.yaw) * cp]; this.toss(k, [m.x + d[0] * 0.5, m.eyeY - 0.1, m.z + d[2] * 0.5], [d[0] * speed + m.vx * 0.6, d[1] * speed + lift, d[2] * speed + m.vz * 0.6]); }
  throwNade() { const p = this.nade; if (p.n <= 0) { this.g.hint(`${p.name}: next one in ${this.wait(p)} s`); this.g.sound.play('click'); return false; } p.n--; this.throwAhead(this.g.load.gear.nade, 17, 4.5); return true; }
  // from: the muzzle, at: the point under the sights. Shells are lobbed so that they come down where you aim.
  launch(def, from, at) { const F = FLY[def.shot], d = at.map((q, i) => q - from[i]), l = Math.hypot(...d) || 1, T = Math.min(2.4, l / F.speed); this.toss(def.shot, from, d.map((q, i) => q / l * F.speed + (i === 1 ? F.g * T / 2 : 0))); }
  plant() {
    const g = this.g, k = g.load.gear.gadget, p = this.gadget, m = g.mover; if (p.n <= 0) { g.hint(`${p.name}: next one in ${this.wait(p)} s`); g.sound.play('click'); return; }
    if (k === 'c4') { p.n--; this.throwAhead('c4', 9, 2.6); g.sound.play('jump'); g.hudPack(); return; }
    const sn = -Math.sin(m.yaw), cs = -Math.cos(m.yaw), h = g.world.raycast(m.x, m.y + 0.7, m.z, sn, 0, cs, 1.5), r = Math.max(0.2, h.t - 0.35), x = m.x + sn * r, z = m.z + cs * r, f = g.world.raycast(x, m.y + 0.9, z, 0, -1, 0, 6), y = Math.max(m.y + 0.9 - f.t, groundH(x, z)); // on the ground in front of you, facing the way you look
    p.n--; g.send({ t: 'place', k, a: V([x, y, z]), n: [0, 1, 0], w: +m.yaw.toFixed(2) }); g.sound.play('mag'); g.hudPack();
  }
  blow() { if (!this.wired) return; this.g.send({ t: 'det' }); this.g.sound.play('beep'); }

  // ---- planted charges, from the host ----------------------------------------------------------
  place(e) {
    if (!GADGETS[e.k] || this.charges.has(e.id)) return; const mesh = this.mesh(e.k, 1.25), own = e.p === this.g.net?.id; mesh.position.fromArray(e.a); mesh.quaternion.setFromUnitVectors(UP, this.v.fromArray(e.n)).multiply(this.q.setFromAxisAngle(UP, e.w));
    this.charges.set(e.id, { mesh, k: e.k, own, a: e.a, top: this.v.set(e.k === 'c4' ? 0.02 : 0, e.k === 'c4' ? 0.17 : 0.24, 0.06).applyQuaternion(mesh.quaternion).toArray(), t: Math.random() }); this.g.sound.play('stick', e.a[0], e.a[2]); this.g.hudPack();
  }
  gone(id) { const c = this.charges.get(id); if (!c) return; this.g.gfx.scene.remove(c.mesh); this.charges.delete(id); this.g.hudPack(); }

  // ---- every frame -----------------------------------------------------------------------------
  update(dt) {
    const g = this.g, fx = g.fx;
    this.air = this.air.filter(o => {
      o.t -= dt; const F = o.F, p = o.p, v = o.v; let end = null;
      if (F.top) { const s = Math.hypot(...v), k = Math.min(F.top, s + 130 * dt) / s; for (let i = 0; i < 3; i++) v[i] *= k; }
      const st = Math.max(1, Math.ceil(F.bounce ? dt / 0.02 : Math.hypot(...v) * dt / 0.6)), h = dt / st;
      for (let i = 0; i < st && !end; i++) { v[1] -= F.g * h; if (F.bounce) this.roll(p, v, h); else end = this.fly(o, h); }
      if (F.top) { o.puff -= dt; if (o.puff <= 0) { o.puff = 0.016; fx.trail(p[0] - v[0] * 0.004, p[1] - v[1] * 0.004, p[2] - v[2] * 0.004, 0.55); } } else if (Math.random() < 0.7) fx.p({ x: p[0], y: p[1], z: p[2], life: 0.18, size: 0.16, type: 1, r: 0.7, g: 2.6, b: 6, add: 1 });
      const m = o.mesh; m.position.fromArray(p); if (F.top || o.k === 'shell') m.lookAt(p[0] - v[0], p[1] - v[1], p[2] - v[2]); else { o.spin += dt * Math.min(12, Math.hypot(...v)); m.rotation.set(o.spin, o.spin * 0.6, 0); }
      if (!end && o.t > 0) return true; g.gfx.scene.remove(m); if (o.own) this.land(o, end); return false;
    });
    for (const c of this.charges.values()) { c.t += dt; if (c.t > 0.9) { c.t = 0; fx.p({ x: c.a[0] + c.top[0], y: c.a[1] + c.top[1], z: c.a[2] + c.top[2], life: 0.22, size: 0.16, type: 1, r: 9, g: 0.5, b: 0.3, add: 1 }); } } // a red blink, so nobody loses one
  }
  roll(p, v, h) { for (const a of [0, 1, 2]) { const t = p.slice(); t[a] += v[a] * h; if (t[1] < groundH(t[0], t[2]) + 0.1 || this.g.world.overlaps(t[0] - 0.08, t[1] - 0.08, t[2] - 0.08, t[0] + 0.08, t[1] + 0.08, t[2] + 0.08)) { v[a] *= -0.38; if (a === 1) { v[0] *= 0.72; v[2] *= 0.72; } } else p[a] = t[a]; } }
  // Moves one short step. Returns the surface it hit, if any.
  fly(o, h) {
    const p = o.p, v = o.v, s = Math.hypot(...v) || 1e-6, d = v.map(q => q / s), hit = this.g.world.raycast(p[0], p[1], p[2], d[0], d[1], d[2], s * h + 0.05);
    if (hit.any) { for (let i = 0; i < 3; i++) p[i] += d[i] * hit.t; return [hit.nx, hit.ny, hit.nz]; }
    for (let i = 0; i < 3; i++) p[i] += v[i] * h; const gy = groundH(p[0], p[2]); if (p[1] <= gy) { p[1] = gy; return [0, 1, 0]; }
    if (!o.F.stick) for (const z of this.g.view.zombies.values()) if (Math.hypot(z.x - p[0], z.z - p[2]) < (z.type === 2 ? 0.95 : 0.6) && p[1] > z.y && p[1] < z.y + (z.type === 2 ? 3.1 : 2)) return [0, 0, 0];
    return null;
  }
  land(o, n) {
    const g = this.g, p = n ? o.p.map((q, i) => q + n[i] * (o.F.stick ? 0.01 : 0.3)) : o.p, k = GRENADES[o.k]?.blast ?? o.k;
    if (o.k === 'dbomb') { if (g.powers.active === o.A) { o.A.falling--; g.powers.queue('dbomb', this.v.fromArray(p)); g.powers.flush(); } } else if (o.F.stick) { if (n) g.send({ t: 'place', k, a: V(p), n, w: +g.mover.yaw.toFixed(2) }); } else g.send({ t: 'boom', k, a: [V(p)] });
  }
}
