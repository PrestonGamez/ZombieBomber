// Fast arcade movement: strafe acceleration, bunny hops, slide boosts, step-up. Client side, no lag.
import { groundH, BOUND_X, BOUND_Z } from '../shared/layout.js';
import { clamp } from '../shared/config.js';

const HALF = 0.34, STAND = 1.78, DUCK = 1.12, STEP = 0.55;
export class Mover {
  constructor(world) { this.w = world; this.x = this.y = this.z = 0; this.vx = this.vy = this.vz = 0; this.yaw = this.pitch = 0; this.h = STAND; this.eye = 1.62; this.ground = true; this.slide = 0; this.slideCd = 0; this.air2 = false; this.coyote = 0; this.jumpBuf = 0; this.stepY = 0; this.land = 0; this.walk = 0; }
  place(x, y, z, yaw) { this.x = x; this.y = Math.max(y, groundH(x, z)); this.z = z; this.vx = this.vy = this.vz = 0; this.yaw = yaw; this.pitch = 0; this.slide = 0; this.h = STAND; if (this.hits(this.x, this.y + 0.02, this.z, STAND)) this.y += 0.5; }
  hits(x, y, z, h) { return this.w.overlaps(x - HALF, y + 0.01, z - HALF, x + HALF, y + h, z + HALF); }
  axis(dx, dz) {
    if (!dx && !dz) return true;
    const nx = this.x + dx, nz = this.z + dz;
    if (!this.hits(nx, this.y, nz, this.h)) { this.x = nx; this.z = nz; return true; }
    // climb low ledges and crates' lips
    for (let s = 0.15; s <= STEP; s += 0.1) if ((this.ground || this.vy < 2) && !this.hits(nx, this.y + s, nz, this.h) && !this.hits(this.x, this.y + s, this.z, this.h)) { this.y += s; this.stepY -= s; this.x = nx; this.z = nz; return true; }
    return false;
  }
  // inp: { f, r, jump, duck }, k: speed multiplier, perks
  update(dt, inp, k, perks, ev) {
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), fleet = perks.includes('fleet'), max = 7.1 * k * (fleet ? 1.12 : 1);
    let wx = -sin * inp.f + cos * inp.r, wz = -cos * inp.f - sin * inp.r; const wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
    const sp = Math.hypot(this.vx, this.vz); this.slideCd -= dt; this.jumpBuf = inp.jump ? 0.12 : this.jumpBuf - dt; this.coyote = this.ground ? 0.1 : this.coyote - dt; this.land *= Math.exp(-dt * 9); this.stepY *= Math.exp(-dt * 14);
    if (inp.duck && this.ground && this.slide <= 0 && sp > 5 && this.slideCd <= 0) { this.slide = fleet ? 0.95 : 0.75; this.slideCd = 1.1; const b = Math.max(sp, 11.5 * k) / (sp || 1); this.vx *= b; this.vz *= b; ev('slide'); }
    if (!inp.duck) this.slide = 0;
    const low = inp.duck || (this.h < STAND && this.hits(this.x, this.y, this.z, STAND)); this.h = low ? DUCK : STAND;
    if (this.slide > 0) { this.slide -= dt; const f = Math.exp(-dt * 1.15); this.vx = this.vx * f + wx * dt * 3; this.vz = this.vz * f + wz * dt * 3; }
    else if (this.ground) { const m = max * (low ? 0.5 : 1), f = Math.exp(-dt * (sp > m + 0.5 ? 6 : 11)); this.vx *= f; this.vz *= f; this.accel(wx, wz, m, 95, dt); }
    else this.accel(wx, wz, Math.max(1.2, max * 0.32), 60, dt); // air strafing builds speed like Krunker
    const s2 = Math.hypot(this.vx, this.vz), cap = 14.5; if (s2 > cap) { this.vx *= cap / s2; this.vz *= cap / s2; }
    if (this.jumpBuf > 0 && this.coyote > 0) { this.vy = 7.1; this.ground = false; this.coyote = 0; this.jumpBuf = 0; this.slide = 0; this.air2 = perks.includes('jump'); inp.used = true; ev('jump'); }
    else if (this.jumpBuf > 0 && this.air2 && !this.ground && inp.fresh) { this.vy = 7.4; this.air2 = false; this.jumpBuf = 0; ev('jet'); }
    this.vy -= 19 * dt;
    const n = Math.ceil(Math.max(Math.hypot(this.vx, this.vz) * dt / 0.25, 1));
    for (let i = 0; i < n; i++) { if (!this.axis(this.vx * dt / n, 0)) this.vx = 0; if (!this.axis(0, this.vz * dt / n)) this.vz = 0; }
    let ny = this.y + this.vy * dt; const fl = groundH(this.x, this.z), was = this.ground; this.ground = false;
    if (this.vy <= 0) {
      let top = fl; this.w.query(this.x - HALF, Math.min(ny, this.y) - 0.02, this.z - HALF, this.x + HALF, this.y + 0.3, this.z + HALF, b => { if (b[4] <= this.y + 0.31 && b[4] > top) top = b[4]; });
      if (ny <= top) { ny = top; if (!was) { this.land = clamp(-this.vy / 16, 0, 1); if (this.vy < -5) ev('land'); } this.vy = 0; this.ground = true; }
      else if (was && ny - top < 0.32) { ny = top; this.vy = 0; this.ground = true; } // stick to kerbs going down
    } else if (this.hits(this.x, ny, this.z, this.h)) { this.vy = 0; ny = this.y; }
    this.y = ny; this.x = clamp(this.x, 0.6 - BOUND_X, BOUND_X - 0.6); this.z = clamp(this.z, 0.6 - BOUND_Z, BOUND_Z - 0.6);
    this.eye += ((low ? 0.98 : 1.62) - this.eye) * Math.min(1, dt * 14);
    if (this.ground && this.slide <= 0 && s2 > 1.5) { this.walk += s2 * dt; if (this.walk > 2.5) { this.walk = 0; ev('step'); } }
  }
  accel(wx, wz, max, a, dt) { const cur = this.vx * wx + this.vz * wz, l = Math.hypot(wx, wz); if (!l) return; const add = max * l - cur; if (add <= 0) return; const q = Math.min(a * dt * l, add); this.vx += wx / l * q; this.vz += wz / l * q; }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get eyeY() { return this.y + this.eye + this.stepY - this.land * 0.16; }
}
