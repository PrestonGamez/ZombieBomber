// Everything you fly yourself: A-10, cruise missile, AC-130 and the drone from your pack. The pilot's client flies; the host checks ammo and deals damage.
import * as THREE from 'three';
import { mergeGeometries } from 'three';
import { POWERS, BLASTS, clamp, lerp } from '../shared/config.js';
import { cbox, ccyl } from './city.js';
import { patch, U } from './gfx.js';
import { Feed } from './feed.js';
import { BOUND_X, BOUND_Z, groundH } from '../shared/layout.js';

const X = Math.PI / 2, flat = a => mergeGeometries(a.map(g => { const h = g.index ? g.toNonIndexed() : g; if (h.attributes.uv) h.deleteAttribute('uv'); return h; }));
const GR = 0x6d7a86, D = 0x2a3038, L = 0x98a5b0;
function a10() { // nose toward -z, 16 m long, 17 m span
  return flat([
    ccyl(0.75, 0.62, 7, 14, GR, 0, 0, -1.4, X), ccyl(0.62, 0.3, 3, 14, GR, 0, 0.02, -6.35, -X), ccyl(0.3, 0.75, 5.2, 14, GR, 0, 0.1, 4.6, -X), cbox(1.0, 0.8, 2.3, D, 0, 0.72, -4.1, 0.04), cbox(0.8, 0.5, 1.7, 0x2c5f8c, 0, 0.98, -4.2, 0.06),
    ccyl(0.16, 0.16, 1.1, 10, D, 0, -0.42, -7.9, X), ...[0, 1, 2, 3, 4, 5, 6].map(i => ccyl(0.034, 0.034, 0.5, 6, 0x111418, Math.cos(i * 0.9) * 0.1, -0.42 + Math.sin(i * 0.9) * 0.1, -8.6, X)),
    cbox(17, 0.2, 2.3, GR, 0, -0.35, -0.4), cbox(17.1, 0.06, 0.5, L, 0, -0.35, 0.8), cbox(0.7, 0.6, 2.6, GR, 2.7, -0.55, -0.4), cbox(0.7, 0.6, 2.6, GR, -2.7, -0.55, -0.4),
    ...[-1, 1].flatMap(s => [ccyl(0.82, 0.74, 3, 16, GR, s * 1.55, 1.25, 2.6, X), ccyl(0.68, 0.68, 0.1, 16, D, s * 1.55, 1.25, 1.1, X), ccyl(0.5, 0.5, 0.1, 16, 0x0c0e10, s * 1.55, 1.25, 4.12, X), cbox(0.9, 0.3, 1.4, GR, s * 0.9, 0.85, 2.6, 0, 0, s * 0.5), cbox(0.16, 2.6, 1.5, GR, s * 2.9, 1.0, 7.2), ccyl(0.13, 0.13, 2.4, 8, L, s * 4.4, -0.75, -0.7, X), ccyl(0.13, 0.13, 2.4, 8, L, s * 5.6, -0.75, -0.7, X), ccyl(0.2, 0.2, 1.8, 8, D, s * 3.6, -0.8, -0.5, X)]),
    cbox(5.9, 0.14, 1.5, GR, 0, 0.35, 7.3), cbox(1.0, 0.2, 0.05, 0xffffff, 0, -0.05, -7.6),
  ]);
}
function gunship() { return flat([ccyl(2.1, 2.1, 17, 16, GR, 0, 0, 0, X), ccyl(0.9, 2.1, 4, 16, GR, 0, -0.1, -10.4, -X), ccyl(2.1, 0.5, 9, 16, GR, 0, 0.7, 12.6, X), cbox(40, 0.4, 3.4, GR, 0, 1.9, -1.5), cbox(15, 0.25, 2.4, GR, 0, 2, 15.4), cbox(0.35, 6.5, 3.6, GR, 0, 5, 15.2), ...[-13, -6.5, 6.5, 13].flatMap(x => [ccyl(0.75, 0.6, 4, 12, D, x, 1.6, -3.4, X), cbox(4.6, 0.2, 0.1, 0x111111, x, 1.6, -5.6, 0, 0, x)])]); }
function missile() { return flat([ccyl(0.28, 0.28, 3.6, 12, L, 0, 0, 0, X), ccyl(0.02, 0.28, 0.8, 12, D, 0, 0, -2.2, -X), cbox(2.4, 0.05, 0.7, GR, 0, 0, 0.3), cbox(1.0, 0.05, 0.4, GR, 0, 0, 1.6), cbox(0.05, 1.0, 0.4, GR, 0, 0, 1.6), cbox(0.3, 0.02, 0.4, 0x2f9dff, 0, 0.28, -0.4)]); }
function agm() { return flat([ccyl(0.15, 0.15, 2.3, 10, L, 0, 0, 0, X), ccyl(0.02, 0.15, 0.4, 10, D, 0, 0, -1.35, -X), cbox(0.7, 0.03, 0.4, GR, 0, 0, 0.8), cbox(0.03, 0.7, 0.4, GR, 0, 0, 0.8)]); }

const WATCH = { cruise: 5, drone: 3 }; // seconds to watch it land
// SLOW: the slow motion after a cruise missile. It starts once the bodies are in the air. Fire keeps a bit more speed so it clears the view.
const SLOW = { after: 0.45, last: 1, speed: 0.14, back: 0.6, fire: 0.4 };
const CUT = 0.45; // seconds of static when the drone hits
const FRESH = 7; // seconds the drone's keys stay on screen
const RANGE = 120, CEILING = 42; // how far the drone can go from you, and how high
const f3 = v => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];

export class Powers {
  constructor(game) {
    this.g = game; this.mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35, flatShading: false }));
    this.geo = { a10: a10(), gunship: gunship(), cruise: missile(), agm: agm() };
    this.crafts = new Map(); this.rockets = []; this.active = null; this.slow = 1; this.feed = new Feed(); this.pos = new THREE.Vector3(); this.fwd = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = new THREE.Vector3();
  }
  craft(id, k) { let c = this.crafts.get(id); if (!c || c.k !== k) { if (c) this.g.gfx.scene.remove(c.mesh); let mesh; if (k === 'drone') mesh = this.g.gear.drone(); else { mesh = new THREE.Mesh(this.geo[k], this.mat); mesh.castShadow = true; mesh.frustumCulled = false; this.g.gfx.scene.add(mesh); } c = { k, mesh, to: null, seen: 0 }; this.crafts.set(id, c); } return c; }
  drop(id) { const c = this.crafts.get(id); if (c) { this.g.gfx.scene.remove(c.mesh); this.crafts.delete(id); } }
  remote(id, k, a) { if (!POWERS[k] || !Array.isArray(a)) return; const c = this.craft(id, k); c.to = a; c.seen = this.g.time; if (!c.init) { c.init = true; c.mesh.position.set(a[0], a[1], a[2]); this.g.sound.play(k === 'drone' ? 'buzz' : 'flyby', a[0], a[2]); } }

  // Someone else's missile or drone just went off: it is gone.
  spent(e) { const k = { cruise: 'cruise', dram: 'drone' }[e.k]; if (k) for (const [id, c] of this.crafts) if (id !== 'me' && c.k === k && c.to && Math.hypot(c.to[0] - e.x, c.to[2] - e.z) < 25) this.drop(id); }

  begin(k, sx, sz, yaw = 0) {
    if (!POWERS[k]) return; const P = POWERS[k], back = d => [sx + Math.sin(yaw) * d, sz + Math.cos(yaw) * d];
    this.active = { k, t: P.time, ammo: { ...P.ammo }, cool: {}, queue: [], sendT: 0, airT: 0, gun: 0, trauma: 0, speed: k === 'a10' ? 58 : 46, ending: 0 };
    if (k === 'a10') { const [x, z] = back(160); this.pos.set(x, 78, z); this.yaw = yaw; this.pitch = -0.12; this.roll = 0; }
    else if (k === 'cruise') { const [x, z] = back(115); this.pos.set(x, 105, z); this.yaw = yaw; this.pitch = -0.42; this.roll = 0; }
    else if (k === 'drone') { // lifts off from beside your head
      const m = this.g.mover, W = this.g.world; let y = m.y + 2.3; while (y > m.y + 1 && W.overlaps(sx - 0.4, m.y + 1, sz - 0.4, sx + 0.4, y + 0.3, sz + 0.4)) y -= 0.2; this.pos.set(sx, y, sz); this.yaw = yaw; this.pitch = -0.2; this.roll = 0; Object.assign(this.active, { home: this.pos.clone(), v: new THREE.Vector3(0, 1.5, 0), falling: 0, out: 0, far: 0, tilt: new THREE.Vector2(), weak: 0.6, glitch: 0, blocked: 0, lookT: 0 }); this.aimPitch = -0.25; this.feed.cut = 1; this.g.gfx.feed = this.feed; this.g.sound.play('whoosh'); return;
    } else { this.orbit = Math.atan2(Math.cos(yaw), Math.sin(yaw)); const [x, z] = back(-35); this.focus = { x: clamp(x, -140, 140), z: clamp(z, -130, 130) }; this.yaw = 0; this.pitch = -0.9; this.aimYaw = 0; this.aimPitch = 0; }
    this.g.sound.play('flyby');
  }
  // Calls the drone back. Waits for grenades that are still falling.
  home() { const A = this.active; if (A?.k === 'drone' && !A.ending) A.leave = true; }
  end(tell = true) { if (!this.active) return; this.flush(); this.g.sound.hum(0); this.g.gfx.feed = null; this.slow = 1; this.g.view.lag = 0; if (this.land) this.land.visible = false; if (tell) this.g.send({ t: 'powerEnd' }); this.active = null; this.drop('me'); this.g.powerDone(); }
  queue(k, p) { this.active.queue.push([k, f3(p)]); }
  flush() { const A = this.active; if (!A || !A.queue.length) return; const by = {}; for (const [k, p] of A.queue) (by[k] ||= []).push(p); for (const k in by) for (let i = 0; i < by[k].length; i += 12) this.g.send({ t: 'boom', k, a: by[k].slice(i, i + 12) }); A.queue = []; }
  cast(o, d, max = 900) { const h = this.g.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, max); return h.any ? new THREE.Vector3().copy(o).addScaledVector(d, h.t) : null; }

  update(dt, inp) {
    const A = this.active, cam = this.g.gfx.camera, S = this.g.sound; A.t -= dt; for (const k in A.cool) A.cool[k] -= dt; A.trauma *= Math.exp(-dt * 9);
    if (A.k === 'gunship') this.flyGunship(dt, inp, A, cam, S); else if (A.k === 'drone') this.flyDrone(dt, inp, A, cam, S); else this.flyWing(dt, inp, A, cam, S);
    if (!this.active) return;
    A.sendT -= dt; if (A.sendT <= 0) { A.sendT = 0.1; this.flush(); }
    A.airT -= dt; if (A.airT <= 0 && !A.ending) { A.airT = 0.066; this.g.send({ t: 'air', a: [+this.pos.x.toFixed(1), +this.pos.y.toFixed(1), +this.pos.z.toFixed(1), +this.yaw.toFixed(2), +this.pitch.toFixed(2), +(this.roll || 0).toFixed(2)] }); }
    if (A.t <= 0 && !A.ending) { if (A.k === 'drone') A.leave = true; else this.end(); }
  }

  flyWing(dt, inp, A, cam, S) {
    const jet = A.k === 'a10', rate = jet ? 1.15 : 1.35, sens = 0.0016;
    A.sx = clamp((A.sx || 0) + inp.dx * sens * 2.2, -1, 1); A.sy = clamp((A.sy || 0) + inp.dy * sens * 2.2, -1, 1); // virtual stick, springs back
    const back = Math.exp(-dt * (jet ? 1.7 : 2.4)); A.sx *= back; A.sy *= back;
    const kx = clamp(A.sx + inp.r * 0.8, -1, 1), ky = clamp(A.sy + (inp.p || 0) * 0.8, -1, 1);
    A.tx = lerp(A.tx || 0, kx, 1 - Math.exp(-dt * 6)); A.ty = lerp(A.ty || 0, ky, 1 - Math.exp(-dt * 6));
    this.yaw -= A.tx * rate * dt; this.pitch = clamp(this.pitch - A.ty * rate * 0.85 * dt, -1.35, 0.8); this.roll = lerp(this.roll, -A.tx * (jet ? 1.05 : 0.6), 1 - Math.exp(-dt * 5));
    if (jet) A.speed = clamp(A.speed + inp.f * 34 * dt, 42, 92); else A.speed = Math.min(74, A.speed + dt * 9);
    if (jet) { // auto-level near the deck, stay over the city
      const out = Math.max(0, Math.abs(this.pos.x) - BOUND_X, Math.abs(this.pos.z) - BOUND_Z), min = lerp(28, 125, clamp(out / 60, 0, 1));
      if (this.pos.y < min + 12) this.pitch += (clamp((min + 12 - this.pos.y) / 12, 0, 1.4) * 0.75 - Math.min(0, this.pitch)) * dt * 3.2; if (this.pos.y > 165) this.pitch -= dt * 0.8;
      if (out > 130) { const want = Math.atan2(this.pos.x, this.pos.z), d = ((want - this.yaw + Math.PI) % 6.283 + 6.283) % 6.283 - Math.PI; this.yaw += clamp(d, -1, 1) * dt * 1.6; }
      this.pos.y = Math.max(this.pos.y, min * 0.85);
    }
    this.e.set(this.pitch, this.yaw, this.roll); this.q.setFromEuler(this.e); this.fwd.set(0, 0, -1).applyQuaternion(this.q);
    const c = this.craft('me', A.k);
    if (!A.ending) {
      this.v.copy(this.fwd).multiplyScalar(A.speed * dt);
      const hit = this.g.world.raycast(this.pos.x, this.pos.y, this.pos.z, this.fwd.x, this.fwd.y, this.fwd.z, A.speed * dt + 1.5);
      let touch = false; if (!jet) for (const z of this.g.view.zombies.values()) if (Math.abs(z.x - this.pos.x) < 2.4 && Math.abs(z.z - this.pos.z) < 2.4 && Math.abs(z.y + 1 - this.pos.y) < 2.4) { touch = true; break; }
      if (!jet && (hit.any || touch || this.pos.y < 1.2 || inp.firePressed || A.t < 0.15)) { this.v.copy(this.pos); if (hit.any) this.v.addScaledVector(this.fwd, hit.t); this.queue('cruise', this.v); this.flush(); c.mesh.visible = false; this.watch(A, this.v); }
      else this.pos.add(this.v);
      c.mesh.position.copy(this.pos); c.mesh.quaternion.copy(this.q);
    } else { this.aftermath(dt, inp, A, cam); return; }
    const muz = this.pos.clone().addScaledVector(this.fwd, 9), aimP = this.cast(muz, this.fwd); A.aim = aimP;
    if (jet) {
      A.lock = this.lockOn(muz); // missiles go for the thickest crowd near the reticle
      if (inp.fire && A.ammo.gau > 0) {
        A.gun += dt; while (A.gun > 0.05 && A.ammo.gau > 0) {
          A.gun -= 0.05; A.ammo.gau--; const d = this.fwd.clone(); d.x += (Math.random() - 0.5) * 0.026; d.y += (Math.random() - 0.5) * 0.02; d.z += (Math.random() - 0.5) * 0.026; d.normalize(); const h = this.cast(muz, d, 700);
          const to = h || muz.clone().addScaledVector(d, 500); this.g.fx.tracer(f3(muz), f3(to), [12, 6, 2], 0.14, 620); if (h) setTimeout(() => this.active === A && this.queue('gau', h), h.distanceTo(muz) / 0.62);
          this.g.fx.p({ x: muz.x, y: muz.y - 0.4, z: muz.z, life: 0.05, size: 2.2, type: 1, r: 9, g: 5, b: 2, add: 1 }); if (A.ammo.gau % 2) S.play('brrt'); A.trauma = Math.min(0.5, A.trauma + 0.1);
        }
      } else A.gun = 0;
      const tgt = A.lock ? new THREE.Vector3(A.lock.x, A.lock.y + 0.6, A.lock.z) : aimP;
      if ((inp.alt || inp.altPressed) && A.ammo.agm > 0 && !(A.cool.agm > 0) && tgt) { A.ammo.agm--; A.cool.agm = 0.45; const side = A.ammo.agm % 2 ? 1 : -1, s = new THREE.Vector3(side * 5, -0.9, -1).applyQuaternion(this.q).add(this.pos); this.rocket(s, tgt, 'agm', A); S.play('shot', null, null, { w: 'shotgun' }); S.play('whoosh'); }
      // chase camera with a little lag
      const cp = new THREE.Vector3(0, 8.2, 19).applyEuler(new THREE.Euler(this.pitch * 0.85, this.yaw, this.roll * 0.35, 'YXZ')).add(this.pos); if (!A.cam) { A.cam = 1; cam.position.copy(cp); } cam.position.lerp(cp, 1 - Math.exp(-dt * 14)); this.v.copy(this.pos).addScaledVector(this.fwd, 60); cam.up.set(0, 1, 0); cam.lookAt(this.v); cam.rotateZ(this.roll * 0.35 + (Math.random() - 0.5) * A.trauma * 0.03);
      this.g.fov = lerp(this.g.fov, 70 + (A.speed - 58) * 0.3, dt * 4);
    } else { cam.position.copy(this.pos).addScaledVector(this.fwd, 2.7); cam.quaternion.copy(this.q); cam.position.x += (Math.random() - 0.5) * 0.04; this.g.fov = lerp(this.g.fov, 82, dt * 2); c.mesh.visible = false; if (Math.random() < 0.5) S.play('jet'); }
  }

  // After the hit: a raised view over the blast, so you can watch everything land.
  watch(A, at) {
    A.at = at.clone(); A.span = A.ending = WATCH[A.k]; A.kills = 0; A.aim = null; A.look = at.clone(); const near = A.k === 'drone' ? 0.62 : 1, W = this.g.world, hit = [...this.g.view.zombies.values()].filter(z => Math.hypot(z.x - at.x, z.z - at.z) < 16).slice(0, 20).map(z => { const dx = z.x - at.x, dz = z.z - at.z, l = Math.hypot(dx, dz) || 1, h = W.raycast(z.x, z.y + 4.5, z.z, dx / l, 0, dz / l, 7), f = h.any ? Math.max(0, h.t - 0.6) : 7; return [z.x + dx / l * f, z.y + 5, z.z + dz / l * f, h.any ? dx / l : 0, h.any ? dz / l : 0]; }), base = Math.atan2(-this.fwd.x, -this.fwd.z); // where each body will be at the top of its flight, and which way it hits a wall if there is one
    let best = null, bs = -1e9; // looks back the way the missile came if it can
    for (const [d, h] of [[20, 13], [16, 11], [25, 17], [14, 15], [11, 18], [18, 30]].map(q => q.map(n => n * near))) for (const o of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9, 2.5, -2.5, 3.14]) {
      const a = base + o, x = at.x + Math.sin(a) * d, y = Math.max(0, at.y) + h, z0 = at.z + Math.cos(a) * d; if (W.overlaps(x - 1, y - 1, z0 - 1, x + 1, y + 1, z0 + 1)) continue;
      let see = 0; for (const [i, j] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9], [6, 6], [-6, -6], [6, -6], [-6, 6]]) if (W.los(x, y, z0, at.x + i, at.y + 1.6, at.z + j)) see += i || j ? 0.7 : 4; const vx = at.x - x, vy = at.y + 2 - y, vz = at.z - z0, vl = Math.hypot(vx, vy, vz), vf = Math.hypot(vx, vz) || 1; for (const q of hit) { const qx = q[0] - x, qy = q[1] - y, qz = q[2] - z0, l = Math.hypot(qx, qy, qz); if ((qx * vx + qy * vy + qz * vz) / l / vl > 0.86 && W.los(x, y, z0, q[0], q[1], q[2])) { const fy = at.y + 5 * near - y, u = clamp((qx * vx + qy * fy + qz * vz) / l / l, 0, 1), clear = Math.hypot(qx * u - vx, qy * u - fy, qz * u - vz) > 5 * near; see += (1.2 * Math.min(1.2, 20 / l) + 0.5 * Math.max(0, (q[3] * vx + q[4] * vz) / vf)) * (clear ? 1 : 0.3); } } // sees the hit, the open ground around it and the bodies, close but still in frame, not behind the fire, and faces the wall they hit
      const s = see - Math.abs(o) * 0.5 - h / d * 1.6; if (s > bs) { bs = s; best = { a, d, h }; }
    }
    A.view = best || { a: base, d: 14 * near, h: 30 * near };
  }
  aftermath(dt, inp, A, cam) {
    if (A.cut > 0) { A.cut -= dt; if (A.cut > 0) return; this.g.gfx.feed = null; U.uHeat.value = 0; this.slow = 1; }
    if (A.k === 'cruise') { const s = A.seen || 0, u = clamp((s - SLOW.after) / 0.1, 0, 1), w = clamp((s - SLOW.after - SLOW.last) / SLOW.back, 0, 1); this.slow = lerp(1, SLOW.speed, u * (1 - w * w * (3 - 2 * w))); }
    A.seen = (A.seen || 0) + dt; A.ending -= dt * this.slow; const t = A.seen, V = A.view, k = 0.5 + 0.5 * (1 - Math.pow(1 - Math.min(1, t / 1.1), 3)), a = V.a + t * 0.045, at = A.at, sh = this.g.fx.shake * 0.35, j = () => (Math.random() - 0.5) * sh; // pulls up and back, then drifts
    cam.up.set(0, 1, 0); cam.position.set(at.x + Math.sin(a) * V.d * k + j(), Math.max(0, at.y) + V.h * k + j(), at.z + Math.cos(a) * V.d * k + j()); 
    let n = 0; const seen = [], m = this.v.set(0, 0, 0); for (const b of this.g.rag.list) if (b.age < 6 && Math.hypot(b.p[6] - at.x, b.p[8] - at.z) < 26) { m.x += b.p[6]; m.y += b.p[7]; m.z += b.p[8]; n++; seen.push(b); } // follows the bodies as they fly
    if (n) m.multiplyScalar(1 / n).lerp(at, 0.4); else m.copy(at); A.look.lerp(m, 1 - Math.exp(-dt * 3)); cam.lookAt(A.look.x, Math.max(at.y, A.look.y * 0.6) + 1.2, A.look.z);
    this.g.fx.light(at.x, Math.max(0, at.y) + 7, at.z, 0xff9a50, (24 + 126 * Math.exp((A.ending - A.span) * 1.1)) * (A.k === 'drone' ? 0.55 : 1) * (0.9 + 0.1 * Math.sin(t * 23)), 1.5, 48); 
    cam.updateMatrixWorld(); const wide = seen.map(b => { m.set(b.p[6], b.p[7], b.p[8]).applyMatrix4(cam.matrixWorldInverse); return Math.max(Math.abs(m.x) / cam.aspect, Math.abs(m.y)) / Math.max(1, -m.z); }).sort((a, b) => a - b), fit = wide.length > 3 ? clamp(Math.atan(wide[Math.floor(wide.length * 0.85)] * 1.15) * 360 / Math.PI, 30, 58) : 58; this.g.fov = lerp(this.g.fov, fit, 1 - Math.exp(-dt * (t < 0.4 ? 7 : 2.5))); // zooms until the bodies fill the picture
    if (A.ending <= 0 || (t > 1.2 && inp.firePressed)) this.end();
  }

  // The drone: hovers where you leave it, and lobs its grenades a little ahead of where you look.
  flyDrone(dt, inp, A, cam, S) {
    if (A.ending) { this.aftermath(dt, inp, A, cam); return; }
    const W = this.g.world, c = this.craft('me', 'drone'), v = A.v, sens = 0.0022 * this.g.set.sens, p = this.pos; this.yaw -= inp.dx * sens; this.aimPitch = clamp(this.aimPitch - inp.dy * sens, -1.45, 0.7);
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw); this.fwd.set(-sn * Math.cos(this.aimPitch), Math.sin(this.aimPitch), -cs * Math.cos(this.aimPitch));
    if (!A.ram) {
      let wx = -sn * inp.f + cs * inp.r, wz = -cs * inp.f - sn * inp.r, wy = inp.u || 0; const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; }
      const dx = p.x - A.home.x, dz = p.z - A.home.z; A.out = Math.hypot(dx, dz); A.far = A.out / RANGE; if (A.far > 1) { const push = (A.far - 1) * 9; wx -= dx / A.out * push; wz -= dz / A.out * push; } if (p.y > CEILING) wy = Math.min(wy, (CEILING - p.y) * 0.5); // the edge of the signal pulls it back
      const k = 1 - Math.exp(-dt * 3.4); v.x += (wx * 15 - v.x) * k; v.z += (wz * 15 - v.z) * k; v.y += (wy * 8.5 - v.y) * (1 - Math.exp(-dt * 5));
      if (inp.firePressed && A.ammo.dbomb > 0 && !(A.cool.dbomb > 0)) { A.ammo.dbomb--; A.cool.dbomb = 0.3; A.falling++; this.g.gear.toss('dbomb', [p.x, p.y - 0.25, p.z], this.lob(v), true, A); S.play('mag'); }
      if (inp.altPressed) { A.ram = 0.01; v.copy(this.fwd).multiplyScalar(Math.max(12, v.length())); S.play('beep'); }
    } else { A.ram += dt; const sp = Math.min(46, v.length() + dt * 70); this.v.copy(v).normalize().lerp(this.fwd, 1 - Math.exp(-dt * 5)).normalize(); v.copy(this.v).multiplyScalar(sp); }
    let hit = false; const st = Math.max(1, Math.ceil(v.length() * dt / 0.25)), box = (x, y, z) => y - 0.18 < groundH(x, z) || Math.abs(x) > BOUND_X || Math.abs(z) > BOUND_Z || W.overlaps(x - 0.34, y - 0.16, z - 0.34, x + 0.34, y + 0.16, z + 0.34);
    for (let i = 0; i < st && !(hit && A.ram); i++) { for (const a of ['x', 'y', 'z']) { const was = p[a]; p[a] += v[a] * dt / st; if (box(p.x, p.y, p.z)) { p[a] = was; v[a] *= -0.15; hit = true; } } if (A.ram) for (const z of this.g.view.zombies.values()) if (Math.hypot(z.x - p.x, z.z - p.z) < 1.1 && p.y > z.y - 0.3 && p.y < z.y + (z.type === 2 ? 3.4 : 2.3)) hit = true; }
    if (A.ram && (hit || A.ram > 2.5 || (A.ram > 0.25 && (inp.altPressed || inp.firePressed)))) { this.queue('dram', p); this.flush(); this.drop('me'); S.hum(0); S.play('static'); this.land.visible = false; this.watch(A, p); A.cut = CUT; this.feed.cut = 1; this.slow = 0.1; return; } // the feed dies, and the blast waits for the outside view
    if (A.leave && !A.ram && A.falling <= 0) { this.end(); return; }
    // body leans into the way it is going
    const f = -(v.x * sn + v.z * cs), r = v.x * cs - v.z * sn; A.tilt.x = lerp(A.tilt.x, -f * 0.032, 1 - Math.exp(-dt * 8)); A.tilt.y = lerp(A.tilt.y, -r * 0.032, 1 - Math.exp(-dt * 8)); this.pitch = A.tilt.x; this.roll = A.tilt.y;
    this.e.set(this.pitch, this.yaw, this.roll); c.mesh.position.copy(p); c.mesh.position.y += Math.sin(this.g.time * 2.7) * 0.03; c.mesh.quaternion.setFromEuler(this.e); c.mesh.visible = false;
    S.hum(1, 1 + v.length() * 0.012 + (inp.u || 0) * 0.08);
    // you see through the camera on its nose: it banks with the drone and always points where you aim
    const sh = 0.0025 + v.length() * 0.00022 + this.g.fx.shake * 0.03, j = () => (Math.random() - 0.5) * sh; cam.up.set(0, 1, 0); cam.position.copy(p); cam.rotation.set(this.aimPitch + j(), this.yaw + j(), this.roll * 0.8 + j(), 'YXZ'); this.g.fov = lerp(this.g.fov, A.ram ? 100 : 90, 1 - Math.exp(-dt * 6));
    this.signal(dt, A, p);
    // ring on the street where the next grenade lands
    if (!this.land) { this.land = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb52e, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })); const dot = new THREE.Mesh(new THREE.CircleGeometry(0.05, 12).rotateX(-Math.PI / 2), this.land.material); this.land.add(dot); this.g.gfx.scene.add(this.land); }
    const q = this.v.copy(p); let [vx, vy, vz] = this.lob(v), y = 0; q.y -= 0.25; for (let i = 0; i < 70; i++) { const s = 0.045; vy -= 19 * s; const len = Math.hypot(vx, vy, vz), H = W.raycast(q.x, q.y, q.z, vx / len, vy / len, vz / len, len * s); if (H.any) { q.x += vx / len * H.t; q.z += vz / len * H.t; y = q.y + vy / len * H.t; break; } q.x += vx * s; q.y += vy * s; q.z += vz * s; y = groundH(q.x, q.z); if (q.y <= y) break; }
    this.land.visible = A.ammo.dbomb > 0 && !A.ram; this.land.position.set(q.x, y + 0.12, q.z); const s = BLASTS.dbomb.r * 0.5; this.land.scale.set(s, 1, s);
  }
  get fireSlow() { return lerp(this.slow, 1, this.active?.k === 'cruise' ? SLOW.fire : 0); }
  // How bad the picture is, and the numbers on it. Distance, walls in the way and the final dive all cost signal.
  signal(dt, A, p) {
    A.lookT -= dt; if (A.lookT <= 0) { A.lookT = 0.25; A.blocked = this.g.world.los(A.home.x, A.home.y, A.home.z, p.x, p.y, p.z) ? 0 : 1; if (Math.random() < 0.05 + A.weak * 0.5) A.glitch = 0.25 + A.weak * 0.5; }
    const far = clamp(A.far, 0, 1.1), want = far * far * 0.42 + A.blocked * 0.1 + clamp(1 - A.t / 5, 0, 1) * 0.12 + (A.ram ? 0.12 + Math.min(0.4, A.ram * 0.5) : 0); A.weak = lerp(A.weak, want, 1 - Math.exp(-dt * 5)); A.glitch *= Math.exp(-dt * 9); const F = this.feed, W = innerWidth, H = innerHeight, q = this.g.pv ||= new THREE.Vector3(); F.noise = clamp(A.weak + A.glitch, 0, 0.9); F.cut *= Math.exp(-dt * 7); U.uHeat.value = 0.012; // bodies stand out a little in the dark picture
    const marks = []; for (const s of this.g.view.soldiers) { if (s.hp <= 0) continue; q.set(s.x, s.y + 1, s.z).project(this.g.gfx.camera); if (q.z > 1 || Math.abs(q.x) > 1 || Math.abs(q.y) > 1) continue; const [x, y] = F.bend(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5); marks.push([Math.round(x * F.w), Math.round(y * F.h)]); }
    const P = POWERS.drone, on = P.time - A.t, fresh = on < FRESH && !A.ram && !this.g.touch;
    F.draw({ t: on, volts: 13.4 + 3.2 * clamp(A.t / P.time, 0, 1) - A.v.length() * 0.012, left: Math.max(0, Math.ceil(A.t)), alt: Math.max(0, Math.round(p.y)), speed: Math.round(A.v.length() * 3.6), dist: Math.round(A.out), link: Math.round(clamp(100 - A.weak * 110 - A.glitch * 30, 4, 99)), bombs: A.ammo.dbomb, ram: !!A.ram, roll: this.roll * 0.8, pitch: this.aimPitch, fov: this.g.fov * Math.PI / 180, marks, help: fresh ? ['LEFT CLICK DROPS  RIGHT CLICK RAMS', 'SPACE UP  SHIFT DOWN  E HOME'] : [] }, dt);
  }
  lob(v) { const f = this.fwd; return [v.x * 0.5 + f.x * 9, v.y * 0.3 + Math.min(0, f.y) * 9 - 0.5, v.z * 0.5 + f.z * 9]; }
  spin(c, dt) { c.rot = (c.rot || 0) + dt * 47; c.mesh.rotors.forEach((r, i) => { r.rotation.y = (i % 3 ? 1 : -1) * c.rot + i; }); }

  lockOn(from) {
    let best = null, bs = 0; const zs = [...this.g.view.zombies.values()];
    for (const z of zs) {
      const dx = z.x - from.x, dy = z.y + 1 - from.y, dz = z.z - from.z, d = Math.hypot(dx, dy, dz), c = (dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z) / d; if (c < 0.982 || d > 260) continue;
      let n = 0; for (const o of zs) if (Math.abs(o.x - z.x) < 8 && Math.abs(o.z - z.z) < 8) n++; const s = n * (c - 0.97) * (z === this.active.lock ? 1.4 : 1); if (s > bs && this.g.world.los(from.x, from.y, from.z, z.x, z.y + 1.2, z.z)) { bs = s; best = z; }
    } return best;
  }

  flyGunship(dt, inp, A, cam, S) {
    this.orbit += dt * 0.085; const f = this.focus, sn = Math.cos(this.orbit), cs = Math.sin(this.orbit); // W moves the orbit away from you, whichever way you are looking
    f.x = clamp(f.x + (inp.r * cs - inp.f * sn) * dt * 26, 8 - BOUND_X, BOUND_X - 8); f.z = clamp(f.z - (inp.r * sn + inp.f * cs) * dt * 26, 8 - BOUND_Z, BOUND_Z - 8);
    this.pos.set(f.x + Math.cos(this.orbit) * 105, 112, f.z + Math.sin(this.orbit) * 105);
    this.aimYaw -= inp.dx * 0.0011; this.aimPitch = clamp(this.aimPitch - inp.dy * 0.0011, -0.6, 0.55); this.aimYaw = clamp(this.aimYaw, -1.1, 1.1);
    const base = Math.atan2(this.pos.x - f.x, this.pos.z - f.z), bp = -Math.atan2(112, 105);
    this.yaw = base + Math.PI / 2; this.pitch = 0; this.roll = 0.3;
    const jit = A.trauma * 0.02; cam.rotation.set(bp + this.aimPitch + (Math.random() - 0.5) * jit, base + this.aimYaw + (Math.random() - 0.5) * jit, 0, 'YXZ'); cam.position.copy(this.pos); this.fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const c = this.craft('me', 'gunship'); c.mesh.visible = false; A.sel = A.sel ?? 0; if (inp.num) A.sel = clamp(inp.num - 1, 0, 2); if (inp.wheel) A.sel = (A.sel + (inp.wheel > 0 ? 1 : 2)) % 3; if (inp.altPressed) A.sel = (A.sel + 1) % 3;
    const K = ['g25', 'g40', 'g105'][A.sel], rate = { g25: 0.075, g40: 0.5, g105: 2.6 }[K]; A.aim = this.cast(this.pos, this.fwd); this.g.fov = lerp(this.g.fov, inp.zoom ? 16 : 30, 1 - Math.exp(-dt * 9));
    if ((inp.fire || inp.firePressed) && A.ammo[K] > 0 && !(A.cool[K] > 0)) {
      A.cool[K] = rate; A.ammo[K]--; const d = this.fwd.clone(), sp = K === 'g25' ? 0.014 : 0.004; d.x += (Math.random() - 0.5) * sp; d.y += (Math.random() - 0.5) * sp; d.z += (Math.random() - 0.5) * sp; d.normalize(); const h = this.cast(this.pos, d); A.trauma = Math.min(1.6, A.trauma + { g25: 0.12, g40: 0.5, g105: 1.6 }[K]);
      const from = this.pos.clone().addScaledVector(this.fwd, 6); from.y -= 2; S.play(K === 'g25' ? 'brrt' : 'boom', null, null, { r: K === 'g105' ? 5 : 2.4 });
      if (h) { this.g.fx.tracer(f3(from), f3(h), [9, 9, 9], K === 'g25' ? 0.12 : 0.4, K === 'g25' ? 480 : 260); setTimeout(() => this.active === A && this.queue(K, h), h.distanceTo(from) / (K === 'g25' ? 0.48 : 0.26)); }
    }
  }

  rocket(from, to, kind, A) { const mesh = new THREE.Mesh(this.geo.agm, this.mat); mesh.position.copy(from); this.g.gfx.scene.add(mesh); this.rockets.push({ mesh, to: to.clone(), kind, A, v: 40, t: 0 }); }

  // Rockets in flight and other players' aircraft.
  tick(dt) {
    this.rockets = this.rockets.filter(r => { r.t += dt; r.v = Math.min(190, r.v + dt * 260); const d = r.to.clone().sub(r.mesh.position), l = d.length(); r.mesh.lookAt(r.mesh.position.clone().sub(d)); if (l < r.v * dt + 1 || r.t > 5) { if (this.active === r.A) this.queue(r.kind, r.to); this.g.gfx.scene.remove(r.mesh); return false; } r.mesh.position.addScaledVector(d, r.v * dt / l); this.g.fx.trail(r.mesh.position.x, r.mesh.position.y, r.mesh.position.z, 0.9); return true; });
    for (const [id, c] of this.crafts) { if (id === 'me' || !c.to) continue; if (this.g.time - c.seen > 2) { this.drop(id); continue; } const k = 1 - Math.exp(-dt * 12), a = c.to; c.mesh.position.lerp(this.v.set(a[0], a[1], a[2]), k); this.e.set(a[4], a[3], a[5]); c.mesh.quaternion.slerp(this.q.setFromEuler(this.e), k); if (c.k === 'drone') { this.spin(c, dt); if (Math.random() < dt * 5) this.g.sound.play('buzz', c.mesh.position.x, c.mesh.position.z); } if (c.k === 'cruise' && Math.random() < 0.6) this.g.fx.trail(c.mesh.position.x, c.mesh.position.y, c.mesh.position.z, 1.2); }
  }
}
