// Deterministic city layout. Pure data, so the worker sim and every client build the same city.
// +z is south (safe side), -z is north (the hive).
import { mulberry32, POINTS } from './config.js';

export const COLS = 4, ROWS = 11, PX = 45, PZ = 42, STREET = 14;
export const HX = (PX - STREET) / 2, HZ = (PZ - STREET) / 2; // block half extents
export const BOUND_X = 97, BOUND_Z = 238;
export const CURB = 0.15;
export const colX = c => -67.5 + PX * c;
export const rowZ = r => -210 + PZ * r;
export const lineRow = l => l * 2 + 1;

export function groundH(x, z) {
  if (Math.abs(x) > 83 || Math.abs(z) > 224) return 0;
  const fx = ((x + 90) % PX + PX) % PX, fz = ((z + 231) % PZ + PZ) % PZ;
  return fx > 7 && fx < PX - 7 && fz > 7 && fz < PZ - 7 ? CURB : 0;
}

const C = {
  concrete: 0x8c8a86, dark: 0x3a3d42, steel: 0x6d747c, rust: 0x7a4630, sand: 0xa08a62, olive: 0x4f5a3c, white: 0xd8d8d4,
  red: 0xa32a22, blue: 0x2c4f86, yellow: 0xc79a2b, wood: 0x7b5a3a, green: 0x3f6b3a, black: 0x1b1d20, brick: 0x7d4436,
};

export function buildLayout(seed = 7) {
  const rnd = mulberry32(seed);
  const rr = (a, b) => a + rnd() * (b - a);
  const pick = a => a[(rnd() * a.length) | 0];
  const out = { buildings: [], props: [], colliders: [], lights: [], fires: [], trees: [], signs: [], points: [], posts: [], cars: [], lamps: [] };

  const solid = (x, y, z, w, h, d) => out.colliders.push([x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2]);
  // Boxes: y is the base. opt: m = 'e' for glowing, s = false for no collision, ry/rx/rz rotation (visual only)
  const box = (x, y, z, w, h, d, c, opt = {}) => {
    out.props.push({ k: 'b', x, y, z, w, h, d, c, ...opt });
    if (opt.s !== false && !opt.ry && !opt.rx && !opt.rz) solid(x, y, z, w, h, d);
  };
  const cyl = (x, y, z, r, h, c, opt = {}) => {
    out.props.push({ k: 'c', x, y, z, r, h, c, ...opt });
    if (opt.s !== false) solid(x, y, z, r * 1.75, h, r * 1.75);
  };

  const building = (x0, z0, x1, z1, h, opt = {}) => {
    const b = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h, style: opt.style ?? (rnd() * 5) | 0, tint: rr(0.82, 1.1), seed: (rnd() * 1000) | 0, post: !!opt.post };
    out.buildings.push(b);
    solid(b.x, 0, b.z, b.w, h, b.d);
    const t = 0.4, ph = opt.post ? 0.95 : 0.8;
    solid(b.x, h, z0 + t / 2, b.w, ph, t); solid(b.x, h, z1 - t / 2, b.w, ph, t);
    solid(x0 + t / 2, h, b.z, t, ph, b.d); solid(x1 - t / 2, h, b.z, t, ph, b.d);
    if (!opt.post) {
      // rooftop clutter
      const n = 1 + (rnd() * 3 | 0);
      for (let i = 0; i < n; i++) {
        const px = rr(x0 + 2, x1 - 2), pz = rr(z0 + 2, z1 - 2);
        if (rnd() < 0.6) box(px, h, pz, rr(1.2, 2.4), rr(0.8, 1.5), rr(1.2, 2.4), C.steel, { s: false });
        else box(px, h, pz, 2.6, 2.6, 2.6, C.concrete, { s: false });
      }
      if (h > 20 && rnd() < 0.5) {
        const px = b.x + rr(-2, 2), pz = b.z + rr(-2, 2);
        for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(px + a, h, pz + c, 0.2, 2.4, 0.2, C.dark, { s: false });
        cyl(px, h + 2.4, pz, 1.7, 2.8, C.wood, { s: false }); cyl(px, h + 5.2, pz, 1.75, 1.0, C.dark, { s: false, rt: 0.1 });
      }
      if (h > 26) { box(b.x, h, b.z, 0.18, 7, 0.18, C.dark, { s: false }); box(b.x, h + 7, b.z, 0.35, 0.35, 0.35, 0xff2010, { m: 'e', i: 6, s: false }); }
    }
    return b;
  };

  const crate = (x, z, y = 0, s = 1.3, c = pick([C.wood, C.olive, C.sand])) => {
    box(x, y, z, s, s, s, c);
    box(x, y + s * 0.44, z, s + 0.05, s * 0.12, s + 0.05, C.dark, { s: false });
  };
  const jersey = (x, z, alongX) => {
    if (alongX) { box(x, 0, z, 3, 0.35, 0.8, C.concrete, { s: false }); box(x, 0.35, z, 3, 0.65, 0.4, C.concrete, { s: false }); solid(x, 0, z, 3, 1, 0.8); }
    else { box(x, 0, z, 0.8, 0.35, 3, C.concrete, { s: false }); box(x, 0.35, z, 0.4, 0.65, 3, C.concrete, { s: false }); solid(x, 0, z, 0.8, 1, 3); }
  };
  const sandbags = (x, z, alongX, len = 4, base = CURB) => {
    for (let l = 0; l < 4; l++) for (let i = 0; i < len / 0.8; i++) {
      const o = -len / 2 + 0.4 + i * 0.8 + (l % 2 ? 0.2 : 0);
      out.props.push({ k: 's', x: alongX ? x + o : x, y: base + l * 0.27, z: alongX ? z : z + o, w: alongX ? 0.76 : 0.5, d: alongX ? 0.5 : 0.76, c: l % 2 ? 0x97835e : 0x877552 });
    }
    solid(x, base, z, alongX ? len : 0.6, 0.98, alongX ? 0.6 : len);
  };
  const container = (x, z, alongX, c, y = 0) => {
    const w = alongX ? 6.2 : 2.5, d = alongX ? 2.5 : 6.2;
    box(x, y, z, w, 2.6, d, c);
    for (let i = -5; i <= 5; i++) { // corrugation
      if (alongX) for (const s of [-1, 1]) box(x + i * 0.54, y + 0.15, z + s * 1.27, 0.2, 2.3, 0.08, c, { s: false });
      else for (const s of [-1, 1]) box(x + s * 1.27, y + 0.15, z + i * 0.54, 0.08, 2.3, 0.2, c, { s: false });
    }
  };
  const car = (x, z, alongX, kind = 'car', opt = {}) => {
    const L = kind === 'bus' ? 10.5 : kind === 'truck' ? 7 : 4.4, W = kind === 'car' ? 1.9 : 2.5, H = kind === 'bus' ? 3 : kind === 'truck' ? 2.9 : 1.45;
    out.cars.push({ x, z, ax: alongX, flip: rnd() < 0.5, kind, c: opt.c ?? pick([0x8b1f1a, 0x24406e, 0xb9bcc0, 0x2b2d31, 0xc08a25, 0x3e5f4a, 0x6e6a62]), burnt: !!opt.burnt, lights: opt.lights });
    solid(x, 0, z, alongX ? L : W, H, alongX ? W : L);
    if (opt.burnt) out.fires.push({ x, y: H * 0.8, z, s: kind === 'car' ? 1 : 1.5 });
  };
  const barrelFire = (x, z) => { cyl(x, CURB, z, 0.38, 0.95, C.rust); out.fires.push({ x, y: 1.15, z, s: 0.55 }); };
  const tent = (x, z, c) => {
    for (const a of [-2.3, 2.3]) for (const b of [-1.8, 1.8]) box(x + a, CURB, z + b, 0.14, 2.4, 0.14, C.steel);
    box(x, 2.9, z - 1.0, 5.2, 0.1, 2.35, c, { s: false, rx: -0.38 }); box(x, 2.9, z + 1.0, 5.2, 0.1, 2.35, c, { s: false, rx: 0.38 });
  };
  const floodlight = (x, z) => {
    box(x, CURB, z, 0.7, 0.3, 0.7, C.yellow); box(x, 0.4, z, 0.12, 4.4, 0.12, C.dark, { s: false });
    box(x, 4.7, z, 1.5, 0.55, 0.25, C.dark, { s: false });
    for (const s of [-0.38, 0.38]) box(x + s, 4.76, z + 0.14, 0.6, 0.42, 0.06, 0xffe2b0, { m: 'e', i: 5, s: false });
  };

  const themes = {
    crash(cx, cz) {
      cyl(cx, 0.1, cz, 6.5, 0.1, 0x1c1714, { s: false, seg: 18 });
      // airliner fuselage broken in two
      for (const [z0, n] of [[cz - 11, 4], [cz + 6.5, 2]]) for (let i = 0; i < n; i++) { cyl(cx - 7, 0.2, z0 + i * 2.1, 1.75, 2.05, i % 2 ? 0xb8bcc2 : 0xaab0b8, { s: false, lx: true, seg: 14 }); solid(cx - 7, 0, z0 + i * 2.1, 3.2, 3.2, 2.05); }
      box(cx - 1, 0.6, cz - 8, 9, 0.3, 2.8, 0xb0b5bc, { ry: 0.12, s: false }); solid(cx - 0.6, 0, cz - 8, 8, 1, 2);
      box(cx - 7, 3.2, cz - 11.4, 0.25, 3.4, 2.4, C.red, { s: false });
      for (const [a, b, s] of [[5, 3, 1.6], [7.5, -4, 2.1], [2, 8, 1.4], [10, 6, 1.8], [-3, 1, 1.1]]) { out.props.push({ k: 'egg', x: cx + a, y: 0, z: cz + b, r: s, c: 0x24401e }); solid(cx + a, 0, cz + b, s * 1.3, s * 1.5, s * 1.3); }
      out.fires.push({ x: cx - 7, y: 1.4, z: cz + 3.5, s: 1.9 }, { x: cx + 1, y: 0.4, z: cz - 5, s: 1.2 });
      container(cx + 11.5, cz - 9, false, C.rust);
    },
    lab(cx, cz) {
      box(cx - 8, CURB, cz - 8, 9, 3.4, 7, C.white); box(cx - 8, 2.6, cz - 4.46, 9.05, 0.4, 0.05, 0x40ff90, { m: 'e', i: 3, s: false });
      box(cx + 8, CURB, cz + 7, 9, 3.4, 7, C.white); box(cx + 8, 2.6, cz + 3.46, 9.05, 0.4, 0.05, 0x40ff90, { m: 'e', i: 3, s: false });
      cyl(cx + 7, CURB, cz - 8, 1.9, 5, 0x9fb3a8); cyl(cx + 11.5, CURB, cz - 8, 1.9, 5, 0x9fb3a8);
      for (const x of [7, 11.5]) cyl(cx + x, 2.4, cz - 8, 1.93, 0.7, 0x40ff90, { m: 'e', i: 2.2, s: false });
      tent(cx - 7, cz + 6, 0xc8c39a); crate(cx + 1, cz - 5); crate(cx - 2, cz + 5); crate(cx - 2, cz + 5, 1.3, 0.9); sandbags(cx + 5, cz + 1, false, 4);
    },
    rail(cx, cz) {
      for (const o of [-6.5, 6.5]) for (const s of [-0.75, 0.75]) box(cx + o + s, 0.12, cz, 0.12, 0.16, 28, C.steel, { s: false });
      for (let i = -6; i <= 6; i++) for (const o of [-6.5, 6.5]) box(cx + o, 0.1, cz + i * 2.1, 2.4, 0.1, 0.35, 0x4a3a2c, { s: false });
      for (const [o, z, c] of [[-6.5, -7.5, C.rust], [-6.5, 7.5, 0x3d5240], [6.5, 3, 0x59606a]]) {
        box(cx + o, 0.9, cz + z, 2.7, 2.9, 9.5, c); solid(cx + o, 0, cz + z, 2.7, 0.9, 9.5);
        for (const w of [-3.4, 3.4]) box(cx + o, 0.25, cz + z + w, 2.2, 0.7, 1.6, C.black, { s: false });
        for (let i = -4; i <= 4; i++) box(cx + o, 1.0, cz + z + i * 1.1, 2.82, 2.7, 0.14, c, { s: false });
      }
      container(cx + 12.5, cz - 8.5, false, C.blue); container(cx + 12.5, cz - 8.5, false, C.yellow, 2.6); container(cx + 1, cz + 11, true, C.red); container(cx - 12.6, cz + 1, false, C.olive);
      crate(cx + 0.5, cz - 6); crate(cx + 1.9, cz - 6.2, 0, 1); crate(cx - 1, cz + 3.4); barrelFire(cx + 2.4, cz + 7);
    },
    power(cx, cz) {
      for (const [a, b] of [[-9, -8], [9, -8]]) {
        cyl(cx + a, CURB, cz + b, 4, 6, 0xa19d96, { rt: 3.1, seg: 20 }); cyl(cx + a, 6.15, cz + b, 3.1, 5, 0xa19d96, { rt: 3.5, seg: 20, s: false });
        cyl(cx + a, 10, cz + b, 3.5, 0.5, C.red, { s: false, seg: 20 }); solid(cx + a, 6, cz + b, 5.5, 5.5, 5.5);
      }
      for (let i = -1; i <= 1; i++) {
        box(cx + i * 7, CURB, cz + 9, 2.6, 2, 2, C.steel); for (const s of [-0.7, 0, 0.7]) { cyl(cx + i * 7 + s, 2.1, cz + 9, 0.14, 1.1, 0x9a5b3a, { s: false }); box(cx + i * 7 + s, 3.2, cz + 9, 0.2, 0.2, 0.2, 0x60c8ff, { m: 'e', i: 7, s: false }); }
      }
      box(cx, 3.6, cz - 9.5, 10.4, 0.5, 0.5, C.rust, { s: false }); box(cx, 2.8, cz - 8.6, 10.4, 0.3, 0.3, C.yellow, { s: false });
      sandbags(cx - 5, cz - 1, true); sandbags(cx + 5, cz - 1, true); crate(cx - 9.5, cz + 3); crate(cx + 10, cz + 2); crate(cx + 11.2, cz + 3, 0, 1); barrelFire(cx + 2.5, cz + 5);
    },
    plaza(cx, cz) {
      cyl(cx, CURB, cz, 4.2, 0.7, C.concrete, { seg: 24, s: false }); cyl(cx, 0.8, cz, 3.7, 0.08, 0x2c5c6e, { seg: 24, s: false, m: 'e', i: 0.25 }); solid(cx, 0, cz, 7.2, 0.85, 7.2);
      box(cx, 0.8, cz, 1.8, 2, 1.8, C.concrete); box(cx, 2.8, cz, 0.8, 1.7, 0.6, 0x5c7a68, { s: false }); box(cx, 4.5, cz, 0.5, 0.6, 0.5, 0x5c7a68, { s: false }); box(cx + 0.6, 3.9, cz - 0.3, 0.25, 1.9, 0.25, 0x5c7a68, { rz: -0.5, s: false });
      // metro entrance
      box(cx + 11, CURB, cz - 9.6, 5, 1, 0.4, C.dark); box(cx + 11, CURB, cz - 5.4, 5, 1, 0.4, C.dark); box(cx + 13.4, CURB, cz - 7.5, 0.4, 1, 4, C.dark);
      box(cx + 11, 0.16, cz - 7.5, 4.6, 0.05, 3.8, 0x08090a, { s: false }); box(cx + 8.6, CURB, cz - 9.6, 0.2, 3.4, 0.2, C.dark); box(cx + 8.6, 3.2, cz - 9.6, 1.1, 1.1, 0.2, 0x3aa0ff, { m: 'e', i: 3, s: false });
      for (const [a, b] of [[-12, -10.5], [-12, 10.5], [12, 10.5], [-5, 11.5], [4, -11.5]]) { box(cx + a, CURB, cz + b, 2, 0.6, 2, C.concrete); out.trees.push({ x: cx + a, z: cz + b, s: rr(0.9, 1.25) }); }
      sandbags(cx - 5.5, cz - 7.5, true); sandbags(cx + 5, cz - 7.8, true); crate(cx + 9, cz + 3); crate(cx + 9, cz + 3, 1.3, 1); crate(cx - 9.5, cz + 1.5); crate(cx - 10.8, cz + 2.2, 0, 1); barrelFire(cx - 7, cz + 7);
    },
    market(cx, cz) {
      const cs = [0xb7352b, 0x2f6fae, 0xd0a030, 0x3c8a56, 0xc25a8a, 0x7a55b0];
      let i = 0;
      for (const a of [-10, 0, 10]) for (const b of [-9, 8.5]) {
        const c = cs[i++]; box(cx + a, CURB, cz + b, 4.6, 1, 1.6, C.wood);
        for (const s of [-2.2, 2.2]) box(cx + a + s, CURB, cz + b, 0.12, 2.7, 0.12, C.dark, { s: false });
        box(cx + a, 2.9, cz + b, 5, 0.12, 3.2, c, { rx: b < 0 ? 0.2 : -0.2, s: false });
        for (let k = -2; k <= 2; k++) box(cx + a + k * 0.9, 2.45, cz + b + (b < 0 ? 1.5 : -1.5), 0.18, 0.24, 0.18, pick([0xffb050, 0xff6040, 0x60d0ff]), { m: 'e', i: 5, s: false });
        for (let k = 0; k < 5; k++) box(cx + a - 1.8 + k * 0.85, 1.15, cz + b, 0.6, 0.25, 0.9, pick([0xb84a2a, 0x6a9a3a, 0xd0a040]), { s: false });
      }
      car(cx - 12, cz, false, 'truck', { c: 0xd0cdc4 }); crate(cx + 5, cz - 2); crate(cx - 5, cz + 1.5); crate(cx - 5, cz + 1.5, 1.3, 0.9); sandbags(cx + 1, cz - 4.8, true, 4.8); crate(cx + 12.5, cz); barrelFire(cx + 6, cz + 3.5);
    },
    hospital(cx, cz) {
      building(cx - 15.5, cz + 5, cx + 7, cz + 14, 15, { style: 2 });
      box(cx - 5, 9, cz + 4.9, 4.2, 1.3, 0.25, 0xff3028, { m: 'e', i: 3, s: false }); box(cx - 5, 7.55, cz + 4.9, 1.3, 4.2, 0.25, 0xff3028, { m: 'e', i: 3, s: false });
      box(cx - 5, 3.2, cz + 3.4, 8, 0.3, 3.4, C.white, { s: false }); for (const s of [-3.6, 3.6]) box(cx - 5 + s, CURB, cz + 2, 0.3, 3.1, 0.3, C.white);
      car(cx + 9.5, cz - 1, false, 'truck', { c: 0xdedede, lights: true }); car(cx - 11.5, cz - 4, true, 'truck', { c: 0xdedede, lights: true });
      tent(cx - 4, cz - 8, 0xd9d9d0); tent(cx + 10.5, cz + 9, 0xd9d9d0); sandbags(cx + 3, cz - 10.6, true, 4.8); sandbags(cx + 5, cz - 3, false); crate(cx - 11, cz + 1.5, 0, 1.3, C.white); crate(cx + 1, cz + 1.5, 0, 1.2, C.white); floodlight(cx + 13.5, cz - 12); floodlight(cx - 13.5, cz - 12);
    },
    police(cx, cz) {
      building(cx - 6, cz + 5.5, cx + 15.5, cz + 14, 12, { style: 3 });
      box(cx + 4, 4.7, cz + 5.35, 7, 1, 0.25, 0x3f7dff, { m: 'e', i: 3, s: false });
      car(cx - 8, cz - 7, true, 'car', { c: 0x20242c, lights: true }); car(cx + 7, cz - 8.5, true, 'car', { c: 0xe0e0e0, lights: true }); car(cx - 12.2, cz + 8, false, 'truck', { c: 0x20242c, lights: true });
      sandbags(cx - 1, cz - 9, true, 4.8); sandbags(cx - 5.4, cz + 1, false); sandbags(cx + 9, cz - 1, true); jersey(cx + 13, cz - 11, true); crate(cx + 3, cz + 2.5); crate(cx + 4.4, cz + 2.5, 0, 1); floodlight(cx + 13.8, cz + 3.6); barrelFire(cx - 9, cz + 1);
    },
    hall(cx, cz) {
      building(cx - 13, cz + 6, cx + 13, cz + 14, 11, { style: 4 });
      for (let i = 0; i < 4; i++) box(cx, CURB + i * 0.22, cz + 3.6 + i * 0.55, 20 - i * 0.3, 0.22, 4.8 - i * 1.1, 0xb8b0a0, { s: false });
      for (let i = -4; i <= 4; i++) { cyl(cx + i * 2.4, 0.9, cz + 5.1, 0.42, 7.2, 0xcfc6b4, { seg: 12 }); }
      box(cx, 8.1, cz + 5.2, 21.5, 1.1, 1.8, 0xc4baa6, { s: false }); box(cx, 9.2, cz + 5.2, 15, 0.9, 1.6, 0xc4baa6, { s: false }); box(cx, 10.1, cz + 5.2, 8, 0.8, 1.4, 0xc4baa6, { s: false });
      cyl(cx, 11, cz + 10, 4, 3, 0xcfc6b4, { seg: 20, s: false }); out.props.push({ k: 'dome', x: cx, y: 14, z: cz + 10, r: 4.1, c: 0x4d8a78 }); box(cx, 18, cz + 10, 0.2, 5, 0.2, C.yellow, { s: false });
      for (const s of [-1, 1]) { sandbags(cx + s * 5.5, cz - 7.5, true, 4.8); sandbags(cx + s * 10, cz - 2, false); box(cx + s * 13.5, CURB, cz - 11, 0.18, 8, 0.18, C.steel, { s: false }); box(cx + s * 13.5 + 1.15, 6.6, cz - 11, 2.2, 1.3, 0.06, s < 0 ? C.blue : C.red, { s: false }); out.trees.push({ x: cx + s * 13.5, z: cz - 3, s: 1.1 }); floodlight(cx + s * 9, cz - 12); }
      crate(cx - 2, cz - 3); crate(cx + 2.6, cz - 2.2); crate(cx + 2.6, cz - 2.2, 1.3, 0.9);
    },
    tower(cx, cz) {
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { box(cx + a * 3, CURB, cz + 4 + b * 3, 1.4, 1, 1.4, C.concrete); }
      out.props.push({ k: 'lattice', x: cx, y: 1, z: cz + 4, w: 6, h: 44, c: 0xb23a28 });
      box(cx, 45, cz + 4, 0.7, 0.7, 0.7, 0xff2010, { m: 'e', i: 10, s: false }); box(cx, 24, cz + 4, 2.6, 0.3, 0.3, 0xff2010, { m: 'e', i: 6, s: false });
      box(cx - 10, CURB, cz + 8, 7, 3.6, 8, C.brick); box(cx - 10, 3.75, cz + 8, 7.5, 0.3, 8.5, C.dark); box(cx - 10, 2, cz + 3.95, 3, 1, 0.1, 0xffc070, { m: 'e', i: 2, s: false });
      sandbags(cx - 3, cz - 8, true, 4.8); sandbags(cx + 6, cz - 7, true, 4.8); container(cx + 11.5, cz + 6, false, C.olive); container(cx - 11.5, cz - 6, false, C.olive); crate(cx + 7, cz + 0.5); crate(cx + 8.3, cz, 0, 1); crate(cx - 5, cz - 1.5); floodlight(cx + 13, cz - 11.5); barrelFire(cx + 1.5, cz - 4);
    },
  };

  const pointAt = {};
  POINTS.forEach((p, i) => { pointAt[lineRow(p.line) + ',' + p.col] = i; });
  const postAt = {}; // overwatch rooftops sit in the block beside each point
  POINTS.forEach((p, i) => { const q = p.col % 2 ? p.col - 1 : p.col + 1; postAt[lineRow(p.line) + ',' + q] = [i, p.col > q ? 1 : -1]; });

  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cx = colX(c), cz = rowZ(r), key = r + ',' + c;
    const x0 = cx - HX, x1 = cx + HX, z0 = cz - HZ, z1 = cz + HZ;
    if (key in pointAt) {
      const i = pointAt[key];
      out.points[i] = { id: i, x: cx, z: cz };
      themes[POINTS[i].theme](cx, cz);
    } else if (key in postAt) {
      const [i, side] = postAt[key];
      const px0 = side > 0 ? x1 - 13 : x0, px1 = side > 0 ? x1 : x0 + 13;
      building(px0, z0, px1, z1, 10.5, { post: true });
      const mx = (px0 + px1) / 2;
      sandbags(mx, z0 + 2.2, true, 5, 10.5); crate(mx - 4, cz + 3, 10.5, 1.2, C.olive); crate(mx - 2.7, cz + 3.4, 10.5, 0.9, C.olive); box(mx + 3.5, 10.5, cz + 6, 3, 2.6, 3, C.concrete);
      out.posts[i] = { x: mx, y: 10.5, z: z0 + 3.4 };
      if (side > 0) building(x0, z0, x1 - 16.5, z1, rr(16, 30)); else building(x0 + 16.5, z0, x1, z1, rr(16, 30));
    } else if (r === 0) {
      for (let i = 0; i < 5; i++) { const w = rr(3, 7), d = rr(3, 7), h = rr(1.2, 7), x = rr(x0 + 4, x1 - 4), z = rr(z0 + 4, z1 - 4); box(x, 0, z, w, h, d, pick([C.concrete, C.brick, C.dark])); box(x + 1, h, z, w * 0.4, rr(0.5, 2), d * 0.5, C.concrete, { s: false }); }
      out.props.push({ k: 'egg', x: cx, y: 0, z: cz, r: 3.2, c: 0x1c3a1a }); solid(cx, 0, cz, 4, 4, 4);
      if (rnd() < 0.7) out.fires.push({ x: x0 + 1, y: 0.3, z: z1 - 1, s: 1.6 });
    } else if (r === ROWS - 1) {
      if (c === 1 || c === 2) {
        cyl(cx, CURB, cz, 8, 0.12, 0x3c4046, { s: false, seg: 32 }); for (const s of [-1.7, 1.7]) box(cx + s, 0.28, cz, 0.7, 0.02, 5, 0xe8e8e8, { s: false }); box(cx, 0.28, cz, 3, 0.02, 0.7, 0xe8e8e8, { s: false });
        for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; box(cx + Math.cos(a) * 7.6, 0.27, cz + Math.sin(a) * 7.6, 0.25, 0.12, 0.25, 0x40ff80, { m: 'e', i: 6, s: false }); }
        out.props.push({ k: 'heli', x: cx, y: 0.28, z: cz, c: 0x4a5540 }); solid(cx, 0, cz, 2.6, 2.8, 7);
      } else { tent(cx - 8, cz - 6, C.olive); tent(cx, cz - 6, C.olive); tent(cx + 8, cz - 6, C.olive); container(cx - 8, cz + 8, true, C.olive); container(cx + 6, cz + 9, true, C.sand); car(cx + 12, cz + 2, false, 'truck', { c: 0x4a5540 }); }
      for (const s of [-13.5, 13.5]) floodlight(cx + s, cz - 12);
    } else {
      const tall = c === 0 || c === 3 ? 6 : 0, g = 3.6, pat = (rnd() * 4) | 0, H = () => rr(10, 24) + tall;
      if (pat === 0) { const m = cx + rr(-3, 3); building(x0, z0, m - g / 2, z1, H()); building(m + g / 2, z0, x1, z1, H()); }
      else if (pat === 1) { const m = cz + rr(-2, 2); building(x0, z0, x1, m - g / 2, H()); building(x0, m + g / 2, x1, z1, H()); }
      else if (pat === 2) { building(x0, z0, cx - g / 2, cz - g / 2, H()); building(cx + g / 2, z0, x1, cz - g / 2, H()); building(x0, cz + g / 2, cx - g / 2, z1, H()); building(cx + g / 2, cz + g / 2, x1, z1, H()); }
      else { building(x0, z0, x1 - 11, z1 - 11, H()); building(x1 - 7, z0, x1, z1, H()); building(x0, z1 - 7.4, x1 - 11, z1, H()); if (rnd() < 0.8) crate(x1 - 9, cz); }
    }
  }

  // Street dressing: lamps, wrecks, barricades.
  for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
    const ix = -90 + PX * c, iz = -231 + PZ * r; // intersections
    for (const [a, b] of [[1, 1], [-1, -1]]) {
      const x = ix + a * 7.8, z = iz + b * 7.8;
      if (Math.abs(x) < 90 && Math.abs(z) < 230) out.lamps.push({ x, z, dir: a, on: rnd() < 0.72 }), solid(x, 0, z, 0.3, 5, 0.3);
    }
    if (r < ROWS) { // the street running south from this intersection
      const n = rnd() < 0.75 ? 1 + (rnd() * 2 | 0) : 0;
      for (let i = 0; i < n; i++) {
        const z = iz + 11 + (i + 0.5) * (20 / n) + rr(-2, 2), side = rnd() < 0.5 ? -1 : 1, k = rnd();
        if (r % 2 === 0 && k < 0.18) car(ix + side * 2, z, false, 'bus', { burnt: rnd() < 0.35 });
        else car(ix + side * rr(3.6, 4.8), z, false, 'car', { burnt: rnd() < 0.2 });
      }
      if (r % 2 === 0 && r > 1 && Math.abs(ix) < 95) { jersey(ix - 4.4, iz + 9.2, true); jersey(ix + 1.2, iz + 9.2, true); if (rnd() < 0.5) sandbags(ix + 4.6, iz + 11, true, 3.2, 0); }
    }
    if (c < COLS) { // the street running east
      const n = rnd() < 0.6 ? 1 : 0;
      for (let i = 0; i < n; i++) car(ix + PX / 2 + rr(-7, 7), iz + (rnd() < 0.5 ? -1 : 1) * rr(3.6, 4.8), true, rnd() < 0.15 ? 'truck' : 'car', { burnt: rnd() < 0.18 });
    }
  }
  // City limits
  solid(-BOUND_X - 2, 0, 0, 4, 60, 500); solid(BOUND_X + 2, 0, 0, 4, 60, 500); solid(0, 0, -BOUND_Z - 2, 210, 60, 4); solid(0, 0, BOUND_Z + 2, 210, 60, 4);
  return out;
}
