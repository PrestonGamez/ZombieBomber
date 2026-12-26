// Verlet ragdolls: 13 points held together by sticks, colliding with the city. Cheap enough for a whole horde.
import * as THREE from 'three';
import { groundH } from '../shared/layout.js';

// 0 shL 1 shR 2 hipL 3 hipR 4 head 5 elL 6 elR 7 handL 8 handR 9 kneeL 10 kneeR 11 footL 12 footR
const STICKS = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2], [4, 0], [4, 1], [4, 2], [4, 3], [0, 5], [1, 6], [5, 7], [6, 8], [2, 9], [3, 10], [9, 11], [10, 12]];
const MIN = [[0, 7, 0.55], [1, 8, 0.55], [2, 11, 0.6], [3, 12, 0.6], [9, 10, 0.18], [5, 2, 0.3], [6, 3, 0.3]]; // stops limbs folding through themselves
const N = 13, G = 17;
const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3(), o = new THREE.Vector3(), fwd = new THREE.Vector3();

export class Ragdoll {
  // pts: Float32Array(39) world joints, vel: starting velocity, hit: { dx, dz, force, head }
  constructor(pts, vel, hit, scale, info) {
    this.p = pts; this.q = new Float32Array(pts); this.s = scale; this.info = info; this.age = 0; this.h = 1; this.calm = 0; this.asleep = false; this.boxes = [];
    this.len = STICKS.map(([a, b]) => this.dist(a, b));
    this.min = MIN.map(([a, b, k]) => { const mid = k > 0.5 ? (a < 2 ? a + 5 : a + 7) : -1; return mid > 0 ? k * (this.dist(a, mid) + this.dist(mid, b)) : k * scale; });
    const dt = 1 / 60, f = hit.force, spin = (Math.random() - 0.5) * (hit.boom ? 5 : 2.2), up = 0.6 + Math.random() * 0.4; // blasts throw bodies up more than out, so you can watch them come down
    for (let i = 0; i < N; i++) {
      // Upper body takes most of a bullet; blasts lift everything.
      const hi = i === 4 ? 1.5 : i < 2 || (i > 4 && i < 9) ? 1.1 : i < 4 ? 0.6 : 0.2, k = hit.boom ? 0.45 + Math.random() * 0.3 : hi;
      this.q[i * 3] -= (vel[0] + hit.dx * f * k + (pts[i * 3 + 2] - pts[2]) * spin) * dt;
      this.q[i * 3 + 1] -= (hit.boom ? f * (up + Math.random() * 0.12) : hi * 0.6 * Math.random()) * dt;
      this.q[i * 3 + 2] -= (vel[2] + hit.dz * f * k - (pts[i * 3] - pts[0]) * spin) * dt;
    }
  }
  dist(a, b) { const p = this.p; return Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]); }

  // h: how much time passes, 1 is normal and less is slow motion
  step(world, floorAt, h = 1) {
    this.age += h / 60;
    if (this.asleep) return;
    const p = this.p, q = this.q, r = 0.075 * this.s, g = G / 3600 * h * h, k = Math.pow(0.992, h) * h / this.h, slide = 1 - Math.pow(0.55, h); this.h = h;
    let move = 0;
    if ((this.tick = (this.tick || 0) + 1) % 6 === 1) { this.boxes.length = 0; world.query(p[6] - 2, p[7] - 2, p[8] - 2, p[6] + 2, p[7] + 2, p[8] + 2, b => this.boxes.push(b)); }
    for (let i = 0; i < N * 3; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      const dx = (x - q[i]) * k, dy = (y - q[i + 1]) * k, dz = (z - q[i + 2]) * k;
      q[i] = x; q[i + 1] = y; q[i + 2] = z; p[i] = x + dx; p[i + 1] = y + dy - g; p[i + 2] = z + dz; move = Math.max(move, Math.abs(dx) + Math.abs(dy) + Math.abs(dz));
    }
    for (let it = 0; it < 5; it++) {
      for (let c = 0; c < STICKS.length; c++) this.stick(STICKS[c][0], STICKS[c][1], this.len[c], false);
      for (let c = 0; c < MIN.length; c++) this.stick(MIN[c][0], MIN[c][1], this.min[c], true);
      if (it % 2) continue;
      for (let i = 0; i < N * 3; i += 3) {
        const fl = floorAt(p[i], p[i + 2]) + r;
        if (p[i + 1] < fl) { p[i + 1] = fl; q[i] += (p[i] - q[i]) * slide; q[i + 2] += (p[i + 2] - q[i + 2]) * slide; if (q[i + 1] < fl) q[i + 1] = fl; }
        for (const b of this.boxes) {
          const x0 = p[i] - b[0] + r, x1 = b[3] - p[i] + r, y0 = p[i + 1] - b[1] + r, y1 = b[4] - p[i + 1] + r, z0 = p[i + 2] - b[2] + r, z1 = b[5] - p[i + 2] + r;
          if (x0 <= 0 || x1 <= 0 || y0 <= 0 || y1 <= 0 || z0 <= 0 || z1 <= 0) continue;
          const m = Math.min(x0, x1, y1, z0, z1);
          if (m === y1) { p[i + 1] += y1; q[i] += (p[i] - q[i]) * 0.4; q[i + 2] += (p[i + 2] - q[i + 2]) * 0.4; } else if (m === x0) p[i] -= x0; else if (m === x1) p[i] += x1; else if (m === z0) p[i + 2] -= z0; else p[i + 2] += z1;
        }
      }
    }
    this.calm = move < 0.006 * h ? this.calm + 1 : 0;
    if (this.calm > 25 || this.age > 7) this.asleep = true;
  }
  stick(a, b, len, minOnly) {
    const p = this.p; a *= 3; b *= 3;
    const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.hypot(dx, dy, dz) || 1e-5;
    if (minOnly && d > len) return;
    const k = (d - len) / d * 0.5; p[a] += dx * k; p[a + 1] += dy * k; p[a + 2] += dz * k; p[b] -= dx * k; p[b + 1] -= dy * k; p[b + 2] -= dz * k;
  }
  kick(x, y, z, r, f) { // an explosion nearby throws bodies again
    const p = this.p, d = Math.hypot(p[6] - x, p[7] - y, p[8] - z); if (d > r) return;
    this.asleep = false; this.calm = 0; this.age = Math.min(this.age, 4); const k = f * (1 - d / r) / 60 * this.h;
    for (let i = 0; i < N * 3; i += 3) { const l = Math.hypot(p[i] - x, p[i + 2] - z) || 1; this.q[i] -= (p[i] - x) / l * k; this.q[i + 1] -= k * (0.7 + Math.random() * 0.4); this.q[i + 2] -= (p[i + 2] - z) / l * k; }
  }
  // Bone matrices for the instanced parts.
  torso(m) { const p = this.p; o.set((p[6] + p[9]) / 2, (p[7] + p[10]) / 2, (p[8] + p[11]) / 2); vy.set((p[0] + p[3]) / 2, (p[1] + p[4]) / 2, (p[2] + p[5]) / 2).sub(o); vx.set(p[3] - p[0], p[4] - p[1], p[5] - p[2]); vx.addScaledVector(vy, -vx.dot(vy) / vy.lengthSq()); vy.normalize(); vx.normalize(); vz.crossVectors(vx, vy); fwd.copy(vz); return m.makeBasis(vx, vy, vz).setPosition(o); }
  bone(m, a, b, flip) { // y axis runs from b back to a (limbs hang down), flip for the head
    const p = this.p; a *= 3; b *= 3; vy.set(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]); if (flip) vy.negate(); vy.normalize();
    vz.copy(fwd).addScaledVector(vy, -fwd.dot(vy)); if (vz.lengthSq() < 0.01) vz.set(1, 0, 0).addScaledVector(vy, -vy.x); vz.normalize(); vx.crossVectors(vy, vz);
    return m.makeBasis(vx, vy, vz).setPosition(p[a], p[a + 1], p[a + 2]);
  }
}

export class RagdollSystem {
  constructor(world, max) { this.world = world; this.max = max; this.list = []; this.acc = 0; this.pile = new Map(); }
  key(x, z) { return Math.round(x) * 1000 + Math.round(z); }
  floorAt = (x, z) => groundH(x, z) + Math.min(0.75, (this.pile.get(this.key(x, z)) || 0) * 0.2); // settled bodies raise the floor, so they pile up
  add(r) {
    this.list.push(r);
    let live = this.list.filter(q => !q.leaving).length;
    for (const q of this.list) { if (live <= this.max) break; if (!q.leaving) { q.leaving = 0.001; live--; } }
  }
  update(dt, slow = 1) {
    this.acc = Math.min(this.acc + dt, 0.05); let n = 0;
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60; n++;
      for (const r of this.list) { const was = r.asleep; r.step(this.world, this.floorAt, slow); if (r.asleep && !was) { r.k = this.key(r.p[6], r.p[8]); this.pile.set(r.k, (this.pile.get(r.k) || 0) + 1); } }
    }
    for (const r of this.list) { if (r.age > 40 && !r.leaving) r.leaving = 0.001; if (r.leaving) r.leaving += dt * slow; }
    this.list = this.list.filter(r => { if (r.leaving > 1.6) { if (r.k != null) this.pile.set(r.k, Math.max(0, (this.pile.get(r.k) || 0) - 1)); return false; } return true; });
    return n;
  }
  blast(x, y, z, r, f) { for (const q of this.list) q.kick(x, y, z, r, f); }
}
