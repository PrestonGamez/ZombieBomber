// 1 m navigation grid with cached flow fields (one per destination, the city never changes).
import { BOUND_X, BOUND_Z } from './layout.js';

const X0 = -Math.ceil(BOUND_X) - 1, Z0 = -Math.ceil(BOUND_Z) - 1, W = -X0 * 2, H = -Z0 * 2;
const N8 = [[1, 0, 5], [-1, 0, 5], [0, 1, 5], [0, -1, 5], [1, 1, 7], [-1, 1, 7], [1, -1, 7], [-1, -1, 7]];

export class Nav {
  constructor(colliders) {
    this.blocked = new Uint8Array(W * H);
    const pad = 0.42;
    for (const b of colliders) {
      if (b[1] > 1.2 || b[4] < 0.45) continue;
      for (let z = Math.max(0, Math.ceil(b[2] - pad - Z0 - 0.5)); z <= Math.min(H - 1, Math.floor(b[5] + pad - Z0 - 0.5)); z++)
        for (let x = Math.max(0, Math.ceil(b[0] - pad - X0 - 0.5)); x <= Math.min(W - 1, Math.floor(b[3] + pad - X0 - 0.5)); x++) this.blocked[z * W + x] = 1;
    }
    // Walking beside walls costs a little more, so hordes use the middle of the street.
    this.cost = new Uint8Array(W * H);
    for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) {
      const i = z * W + x; if (this.blocked[i]) continue;
      for (const [dx, dz] of N8) if (this.blocked[i + dz * W + dx]) { this.cost[i] = 3; break; }
    }
    this.fields = new Map();
  }
  idx(x, z) { return Math.max(0, Math.min(H - 1, Math.floor(z - Z0))) * W + Math.max(0, Math.min(W - 1, Math.floor(x - X0))); }
  isBlocked(x, z) { return this.blocked[this.idx(x, z)] === 1; }

  nearestFree(x, z, max = 12) {
    if (!this.isBlocked(x, z)) return [x, z];
    for (let r = 1; r <= max; r++) for (let a = 0; a < 16; a++) {
      const px = x + Math.cos(a * 0.3927) * r, pz = z + Math.sin(a * 0.3927) * r;
      if (!this.isBlocked(px, pz)) return [px, pz];
    }
    return [x, z];
  }
  field(tx, tz) {
    const [fx, fz] = this.nearestFree(tx, tz), start = this.idx(fx, fz);
    let f = this.fields.get(start);
    if (f) return f;
    f = new Uint16Array(W * H).fill(65535);
    // Dial's bucket queue: edge costs are tiny integers.
    const B = 64, buckets = Array.from({ length: B }, () => []);
    f[start] = 0; buckets[0].push(start);
    let left = 1;
    for (let d = 0; left > 0; d++) {
      const q = buckets[d % B];
      for (let k = 0; k < q.length; k++) {
        const i = q[k]; left--;
        if (f[i] !== d) continue;
        const x = i % W, z = (i / W) | 0;
        for (const [dx, dz, c] of N8) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
          const j = nz * W + nx;
          // Blocked cells still get an (expensive) value so anything stuck inside one can walk out.
          if (this.blocked[j]) { if (!this.blocked[i] && f[j] === 65535) f[j] = d + 40; continue; }
          if (dx && dz && (this.blocked[z * W + nx] || this.blocked[nz * W + x])) continue;
          const nd = d + c + this.cost[j];
          if (nd < f[j]) { f[j] = nd; buckets[nd % B].push(j); left++; }
        }
      }
      q.length = 0;
    }
    this.fields.set(start, f);
    return f;
  }
  // Writes the downhill direction into out[0], out[1]. Returns false when there is no way.
  dir(f, x, z, out) {
    const cx = Math.floor(x - X0), cz = Math.floor(z - Z0);
    if (cx < 1 || cz < 1 || cx >= W - 1 || cz >= H - 1) { out[0] = -Math.sign(x); out[1] = -Math.sign(z); return true; }
    const here = cz * W + cx, inside = this.blocked[here];
    let best = inside ? 65535 : f[here], bx = 0, bz = 0;
    for (const [dx, dz] of N8) {
      const j = here + dz * W + dx;
      if (this.blocked[j] && !inside) continue;
      if (dx && dz && !inside && (this.blocked[here + dx] || this.blocked[here + dz * W])) continue;
      if (f[j] < best) { best = f[j]; bx = dx; bz = dz; }
    }
    if (!bx && !bz) { out[0] = out[1] = 0; return false; }
    // Aim at the centre of the next cell; keeps bodies off corners.
    const tx = cx + bx + 0.5 + X0 - x, tz = cz + bz + 0.5 + Z0 - z, l = Math.hypot(tx, tz) || 1;
    out[0] = tx / l; out[1] = tz / l;
    return true;
  }
  walkable(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d * 1.6);
    for (let i = 1; i < n; i++) if (this.isBlocked(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false;
    return true;
  }
}
