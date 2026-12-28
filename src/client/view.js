// What this client believes about the world: smooths 20 Hz snapshots into per-frame motion.
import { decodeSnapshot } from '../shared/protocol.js';
import { POINTS, ROSTER, RESERVES, SIDES, REACH, START_FRONT, defOf, pushOf, sideOf, lerp, angDiff } from '../shared/config.js';

const DELAY = 0.1, MEN = [...ROSTER, ...RESERVES]; // reserves have no health until they land
export class View {
  constructor() { this.zombies = new Map(); this.soldiers = MEN.map(([, cls], id) => ({ id, cls, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hp: id < ROSTER.length ? 1 : 0, fresh: 0, ctrl: -1, flags: 0, weapon: 0, h: [], phase: id, speed: 0, kick: 0 })); this.points = POINTS.map(p => ({ prog: p.line >= START_FRONT ? 100 : -100, owner: 0, humans: 0, zombies: 0 })); this.fronts = SIDES.map(() => START_FRONT); this.reach = this.fronts.map(f => REACH[f]); this.readLive(); this.meta = null; this.wave = 0; this.off = null; this.dead = new Set(); this.last = -1; this.got = 0; this.lag = 0; this.keep = 6; }
  // Points that matter now: role is 'def', 'push' or undefined, by point id.
  readLive() { this.role = POINTS.map(() => undefined); this.fronts.forEach((f, i) => { if (!f) return; this.role[pushOf(i, f)] = 'push'; }); this.fronts.forEach((f, i) => { if (f) this.role[defOf(i, f)] = 'def'; }); }
  // The side someone at x, z should care about: their own, or the hottest one if theirs is safe.
  sideAt(x, z) { const s = sideOf(x, z); return this.fronts[s] ? s : this.fronts.indexOf(Math.max(...this.fronts)); }
  roster(i) { return MEN[i][0]; } cls(i) { return MEN[i][1]; }
  name(idx) { return this.meta?.pl.find(p => p.i === idx)?.n || 'Player'; }
  push(ab, now) {
    const s = decodeSnapshot(ab); if (s.time <= this.last && s.time > this.last - 2) return; if (s.time < this.last) this.reset(); this.last = s.time; this.got++;
    const o = s.time - now; this.off = this.off == null || Math.abs(o - this.off) > 0.6 ? o : this.off + (o - this.off) * 0.06;
    this.points = s.points; if (s.fronts.join() !== this.fronts.join()) { this.fronts = s.fronts; this.readLive(); }
    for (const a of s.soldiers) { const e = this.soldiers[a.id], jump = e.h.length && Math.hypot(a.x - e.h[e.h.length - 1].x, a.z - e.h[e.h.length - 1].z) > 6; if (jump) e.h.length = 0; e.h.push({ t: s.time, x: a.x, y: a.y, z: a.z, yaw: a.yaw, p: a.pitch }); while (e.h.length > this.keep) e.h.shift(); e.hp = a.hp; e.ctrl = a.ctrl; e.flags = a.flags; e.weapon = a.weapon; }
    const seen = new Set();
    for (const a of s.zombies) {
      if (this.dead.has(a.id)) continue; seen.add(a.id); let e = this.zombies.get(a.id);
      if (!e) { e = { id: a.id, h: [], phase: a.id, speed: 0, stT: 0, state: -1, flash: 0, morph: 0, x: a.x, y: a.y, z: a.z, yaw: a.yaw, slot: -1 }; this.zombies.set(a.id, e); e.fresh = true; }
      if (e.state !== a.state) { e.state = a.state; e.stT = 0; } e.type = a.type; e.evo = a.evo; e.burn = a.burn; e.hp = a.hp; e.h.push({ t: s.time, x: a.x, y: a.y, z: a.z, yaw: a.yaw }); while (e.h.length > this.keep) e.h.shift();
    }
    for (const [id] of this.zombies) if (!seen.has(id)) this.zombies.delete(id);
    if (this.dead.size > 400) this.dead = new Set([...this.dead].slice(-200));
  }
  reset() { this.zombies.clear(); this.dead.clear(); this.off = null; for (const s of this.soldiers) { s.h.length = 0; if (s.id >= ROSTER.length) s.hp = 0; } this.last = -1; }
  sample(e, t, dt, k) {
    const h = e.h; if (!h.length) return; let i = h.length - 1; while (i > 0 && h[i].t > t) i--; const a = h[i], b = h[i + 1] || a, f = b === a ? 0 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
    const x = lerp(a.x, b.x, f), z = lerp(a.z, b.z, f), v = dt > 0 ? Math.min(12, Math.hypot(x - e.x, z - e.z) / dt) : 0; e.vx = dt > 0 ? (x - e.x) / dt : 0; e.vz = dt > 0 ? (z - e.z) / dt : 0; e.speed += (v - e.speed) * Math.min(1, dt * 9); e.phase += e.speed * dt * k; e.x = x; e.z = z; e.y = lerp(a.y, b.y, f); e.yaw = a.yaw + angDiff(a.yaw, b.yaw) * f; if (a.p != null) e.pitch = lerp(a.p, b.p, f);
  }
  // slow below 1 is slow motion: the picture falls behind the match, then runs a little fast until it has caught up.
  update(now, dt, slow = 1) {
    const was = this.lag; this.lag = slow < 1 ? Math.min(1.4, this.lag + (1 - slow) * dt) : Math.max(0, this.lag - dt * 0.35); this.keep = this.lag > 0 ? 34 : 6;
    this.fronts.forEach((f, i) => { this.reach[i] += (REACH[f] - this.reach[i]) * Math.min(1, dt * 0.7); });
    if (this.off == null) return; const t = now + this.off - DELAY - this.lag; dt += was - this.lag; // time that passes in the picture
    for (const e of this.zombies.values()) { this.sample(e, t, dt, e.type === 2 ? 1.5 : 2.5); e.stT += dt; e.flash = Math.max(0, e.flash - dt * 7); e.morph = Math.max(0, e.morph - dt * 1.3); }
    for (const s of this.soldiers) { s.fresh = Math.max(0, s.fresh - dt); this.sample(s, t, dt, 1.75); s.kick = Math.max(0, s.kick - dt * 9); }
  }
}
