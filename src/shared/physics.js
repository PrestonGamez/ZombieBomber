// Static collision world: axis aligned boxes in a uniform bucket grid.
const CELL = 8, OX = -184, OZ = -176, W = 46, H = 44;

export class CollisionWorld {
  constructor(colliders) {
    this.boxes = colliders;
    this.grid = Array.from({ length: W * H }, () => []);
    this.stamp = new Uint32Array(colliders.length);
    this.tick = 0;
    colliders.forEach((b, i) => {
      const x0 = this.cx(b[0]), x1 = this.cx(b[3]), z0 = this.cz(b[2]), z1 = this.cz(b[5]);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.grid[z * W + x].push(i);
    });
    this.hit = { t: 0, nx: 0, ny: 0, nz: 0, any: false };
  }
  cx(x) { return Math.max(0, Math.min(W - 1, Math.floor((x - OX) / CELL))); }
  cz(z) { return Math.max(0, Math.min(H - 1, Math.floor((z - OZ) / CELL))); }

  // Calls fn(box) for each box touching the region.
  query(x0, y0, z0, x1, y1, z1, fn) {
    const t = ++this.tick;
    for (let z = this.cz(z0); z <= this.cz(z1); z++) for (let x = this.cx(x0); x <= this.cx(x1); x++) {
      for (const i of this.grid[z * W + x]) {
        if (this.stamp[i] === t) continue;
        this.stamp[i] = t;
        const b = this.boxes[i];
        if (b[0] < x1 && b[3] > x0 && b[1] < y1 && b[4] > y0 && b[2] < z1 && b[5] > z0) fn(b);
      }
    }
  }
  overlaps(x0, y0, z0, x1, y1, z1) { let r = false; this.query(x0, y0, z0, x1, y1, z1, () => { r = true; }); return r; }

  // Ray against the world. Returns a shared hit object (copy what you keep).
  raycast(ox, oy, oz, dx, dy, dz, max) {
    const h = this.hit; h.any = false; h.t = max;
    if (dy < 0) { const t = -oy / dy; if (t >= 0 && t < h.t) { h.t = t; h.any = true; h.nx = 0; h.ny = 1; h.nz = 0; } }
    const tick = ++this.tick;
    let x = Math.floor((ox - OX) / CELL), z = Math.floor((oz - OZ) / CELL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = dx ? Math.abs(CELL / dx) : Infinity, tdz = dz ? Math.abs(CELL / dz) : Infinity;
    let tx = dx ? ((x + (dx > 0 ? 1 : 0)) * CELL + OX - ox) / dx : Infinity;
    let tz = dz ? ((z + (dz > 0 ? 1 : 0)) * CELL + OZ - oz) / dz : Infinity;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    let enter = 0;
    while (enter <= h.t && x >= 0 && x < W && z >= 0 && z < H) {
      for (const i of this.grid[z * W + x]) {
        if (this.stamp[i] === tick) continue;
        this.stamp[i] = tick;
        const b = this.boxes[i];
        let a0 = dx ? (b[0] - ox) * ix : (ox > b[0] && ox < b[3] ? -Infinity : Infinity), a1 = dx ? (b[3] - ox) * ix : Infinity;
        let b0 = dy ? (b[1] - oy) * iy : (oy > b[1] && oy < b[4] ? -Infinity : Infinity), b1 = dy ? (b[4] - oy) * iy : Infinity;
        let c0 = dz ? (b[2] - oz) * iz : (oz > b[2] && oz < b[5] ? -Infinity : Infinity), c1 = dz ? (b[5] - oz) * iz : Infinity;
        if (a0 > a1) { const q = a0; a0 = a1; a1 = q; }
        if (b0 > b1) { const q = b0; b0 = b1; b1 = q; }
        if (c0 > c1) { const q = c0; c0 = c1; c1 = q; }
        const n = Math.max(a0, b0, c0), f = Math.min(a1, b1, c1);
        if (n < 0 || n > f || n >= h.t) continue;
        h.t = n; h.any = true; h.nx = h.ny = h.nz = 0;
        if (n === a0) h.nx = -Math.sign(dx); else if (n === b0) h.ny = -Math.sign(dy); else h.nz = -Math.sign(dz);
      }
      if (tx < tz) { enter = tx; tx += tdx; x += sx; } else { enter = tz; tz += tdz; z += sz; }
    }
    return h;
  }
  los(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz) || 1e-6;
    return !this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d - 0.05).any;
  }
}
