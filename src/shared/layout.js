// Deterministic city layout. Pure data, so the worker sim and every client build the same city from the same map.
// 7 by 7 blocks around the center. North is -z, east is +x.
import { mulberry32, SIDES, CENTER, PX, PZ } from './config.js';
import { MAPS, cleanMap, planPoints } from './maps.js';
import { GLYPHS } from './font.js';

export { PX, PZ };
export const COLS = 7, ROWS = 7, STREET = 14;
export const HX = (PX - STREET) / 2, HZ = (PZ - STREET) / 2; // block half extents
export const EDGE_X = COLS / 2 * PX, EDGE_Z = ROWS / 2 * PZ; // center line of the outermost street
export const BOUND_X = EDGE_X + 7, BOUND_Z = EDGE_Z + 7;
export const CURB = 0.15;
export const colX = c => (c - (COLS - 1) / 2) * PX;
export const rowZ = r => (r - (ROWS - 1) / 2) * PZ;

export function groundH(x, z) {
  if (Math.abs(x) > EDGE_X - 7 || Math.abs(z) > EDGE_Z - 7) return 0;
  const fx = (x + EDGE_X) % PX, fz = (z + EDGE_Z) % PZ;
  return fx > 7 && fx < PX - 7 && fz > 7 && fz < PZ - 7 ? CURB : 0;
}

const C = {
  concrete: 0x8c8a86, dark: 0x3a3d42, steel: 0x6d747c, rust: 0x7a4630, sand: 0xa08a62, olive: 0x4f5a3c, white: 0xd8d8d4,
  red: 0xa32a22, blue: 0x2c4f86, yellow: 0xc79a2b, wood: 0x7b5a3a, green: 0x3f6b3a, black: 0x1b1d20, brick: 0x7d4436, gold: 0xc9a14a, sea: 0x3fd8d0, pink: 0xff5aa0,
};

// map: { id, seed }, see maps.js.
export function buildLayout(map) {
  map = cleanMap(map); const M = MAPS[map.id], plan = planPoints(M, map.seed), rnd = mulberry32(map.seed);
  const rr = (a, b) => a + rnd() * (b - a);
  const pick = a => a[(rnd() * a.length) | 0];
  const out = { map, city: M, buildings: [], props: [], colliders: [], lights: [], fires: [], trees: [], signs: [], points: [], posts: [], cars: [], lamps: [] };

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

  const style = () => { let r = rnd() * M.styles.reduce((a, b) => a + b, 0); for (let i = 0; i < M.styles.length; i++) if ((r -= M.styles[i]) <= 0) return i; return 0; };
  const building = (x0, z0, x1, z1, h, opt = {}) => {
    const b = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h, style: opt.style ?? style(), tint: rr(0.82, 1.1), paint: opt.paint ?? pick(M.paint), seed: (rnd() * 1000) | 0, post: !!opt.post };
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
      if (h > 20 && M.styles[0] && rnd() < 0.5) {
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
    if (kind === 'bus' && M.taxis) { kind = 'decker'; opt = { ...opt, c: 0xb01c18 }; }
    const L = kind === 'bus' || kind === 'decker' ? 10.5 : kind === 'truck' ? 7 : 4.4, W = kind === 'car' ? 1.9 : 2.5, H = kind === 'decker' ? 4.4 : kind === 'bus' ? 3 : kind === 'truck' ? 2.9 : 1.45;
    out.cars.push({ x, z, ax: alongX, flip: rnd() < 0.5, kind, c: opt.c ?? (M.taxis && rnd() < 0.45 ? 0x15171a : pick([0x8b1f1a, 0x24406e, 0xb9bcc0, 0x2b2d31, 0xc08a25, 0x3e5f4a, 0x6e6a62])), burnt: !!opt.burnt, lights: opt.lights });
    solid(x, 0, z, alongX ? L : W, H, alongX ? W : L);
    if (opt.burnt) out.fires.push({ x, y: H * 0.8, z, s: kind === 'car' ? 1 : 1.5 });
  };
  const barrelFire = (x, z) => { cyl(x, CURB, z, 0.38, 0.95, C.rust); out.fires.push({ x, y: 1.15, z, s: 0.55 }); };
  const phone = (x, z) => { box(x, CURB, z, 1, 2.5, 1, 0xb3201a); box(x, 2.65, z, 1.1, 0.25, 1.1, 0xb3201a, { s: false }); for (const [a, b, w, d] of [[0, 0.51, 0.7, 0.03], [0, -0.51, 0.7, 0.03], [0.51, 0, 0.03, 0.7], [-0.51, 0, 0.03, 0.7]]) { box(x + a, 0.75, z + b, w, 1.5, d, 0xffe2b0, { m: 'e', i: 0.9, s: false }); box(x + a, 1.45, z + b, w * 1.05 + 0.02, 0.06, d * 1.05 + 0.02, 0xb3201a, { s: false }); } };
  const tent = (x, z, c) => {
    for (const a of [-2.3, 2.3]) for (const b of [-1.8, 1.8]) box(x + a, CURB, z + b, 0.14, 2.4, 0.14, C.steel);
    box(x, 2.9, z - 1.0, 5.2, 0.1, 2.35, c, { s: false, rx: -0.38 }); box(x, 2.9, z + 1.0, 5.2, 0.1, 2.35, c, { s: false, rx: 0.38 });
  };
  const floodlight = (x, z) => {
    box(x, CURB, z, 0.7, 0.3, 0.7, C.yellow); box(x, 0.4, z, 0.12, 4.4, 0.12, C.dark, { s: false });
    box(x, 4.7, z, 1.5, 0.55, 0.25, C.dark, { s: false });
    for (const s of [-0.38, 0.38]) box(x + s, 4.76, z + 0.14, 0.6, 0.42, 0.06, 0xffe2b0, { m: 'e', i: 5, s: false });
  };

  const eggs = (cx, cz, list) => { for (const [a, b, s] of list) { out.props.push({ k: 'egg', x: cx + a, y: 0, z: cz + b, r: s, c: 0x24401e }); solid(cx + a, 0, cz + b, s * 1.3, s * 1.5, s * 1.3); } };
  const tree = (x, z, s = 1, kind = M.trees) => { out.trees.push({ x, z, s, kind }); solid(x, 0, z, 0.5, 3, 0.5); };
  const glow = (x, y, z, w, h, d, c, i = 4) => box(x, y, z, w, h, d, c, { m: 'e', i, s: false });
  // Letters made of glowing blocks. x is the middle, k the size of one block. face: 1 reads from the south, -1 from the north.
  const neon = (text, x, y, z, k, c, i = 5, face = 1) => {
    const w = (text.length * 6 - 1) * k;
    [...text].forEach((ch, n) => GLYPHS[ch]?.forEach((bits, u) => { for (let v = 0; v < 7; v++) { if (!(bits >> v & 1)) continue; let e = v; while (e < 6 && bits >> (e + 1) & 1) e++; glow(x + face * (-w / 2 + (n * 6 + u + 0.5) * k), y + (6 - e) * k, z, k * 0.86, k * (e - v + 0.86), 0.18, c, i); v = e; } }));
  };
  const umbrella = (x, z, c) => { cyl(x, CURB, z, 0.06, 2.3, C.white, { s: false, seg: 6 }); cyl(x, 2.1, z, 1.5, 0.55, c, { s: false, rt: 0.08, seg: 8 }); };
  const lounger = (x, z, c) => { box(x, CURB + 0.25, z, 0.75, 0.12, 1.9, c, { s: false }); box(x, CURB, z + 0.6, 0.7, 0.25, 0.1, C.white, { s: false }); box(x, CURB, z - 0.6, 0.7, 0.25, 0.1, C.white, { s: false }); };

  const themes = {
    // ---- places only some cities have ----
    ship(cx, cz) { // a hull driven up onto the street, bow to the west
      const ice = M.weather === 'snow', hull = ice ? 0x9c2a20 : 0x2a3a4c, low = ice ? 0x5e1712 : C.rust, z = cz + 7.5;
      box(cx + 2, 0, z, 23, 2.2, 8.5, low); box(cx + 2, 2.2, z, 23, 4, 9, hull); for (const [y, h, w, c] of [[0, 2.2, 5.9, low], [2.2, 4, 6.3, hull]]) box(cx - 9.6, y, z, w, h, w, c, { ry: Math.PI / 4, s: false }); solid(cx - 11, 0, z, 4.5, 6.2, 4.5);
      box(cx + 2, 6.2, z - 4.4, 23, 0.9, 0.15, C.white); box(cx + 2, 6.2, z + 4.4, 23, 0.9, 0.15, C.white); box(cx + 9, 6.2, z, 7, 5, 7.6, C.white); box(cx + 8.6, 11.2, z, 5, 2.6, 8.4, C.white); glow(cx + 6.05, 11.9, z, 0.1, 1, 7.4, 0xffd9a0, 1.6); for (let i = -2; i <= 2; i++) glow(cx + 5.46, 8, z + i * 1.4, 0.08, 0.6, 0.6, 0xffd9a0, 1.4);
      cyl(cx + 10.6, 13.8, z, 1.1, 3.4, ice ? 0xd8b030 : 0x8c2a22, { s: false }); box(cx - 3, 6.2, z, 0.4, 9, 0.4, C.yellow, { s: false }); box(cx - 0.4, 13, z, 9, 0.35, 0.35, C.yellow, { s: false, rz: 0.35 }); glow(cx - 3, 15.3, z, 0.3, 0.3, 0.3, 0xff2010, 7);
      container(cx - 1.5, z, true, C.blue, 6.2); container(cx - 9, cz - 9.5, true, C.red); container(cx + 9, cz - 6, false, C.olive); container(cx + 9, cz - 6, false, C.rust, 2.6); eggs(cx, cz, [[-5, -1, 1.7], [-1, -4, 1.2], [4, -1.5, 1.5], [-10, 1, 1.1]]); out.fires.push({ x: cx + 4, y: 0.4, z: cz - 10, s: 1.3 });
    },
    gas(cx, cz) {
      for (const a of [-5.5, 5.5]) for (const b of [-2.6, 2.6]) box(cx + a, CURB, cz + b, 0.5, 5, 0.5, C.white);
      box(cx, 5.1, cz, 15, 0.9, 8.4, C.white, { s: false }); box(cx, 5.35, cz, 15.1, 0.35, 8.5, C.red, { s: false }); solid(cx, 5.1, cz, 15, 0.9, 8.4); for (const a of [-4, 0, 4]) glow(cx + a, 5.02, cz, 2.2, 0.08, 1.2, 0xe8f2ff, 4);
      for (const a of [-4, 4]) for (const b of [-1.4, 1.4]) { box(cx + a, CURB, cz + b, 1, 1.8, 0.6, C.red); glow(cx + a, 1.35, cz + b * 1.24, 0.6, 0.35, 0.05, 0x9fe0ff, 2); }
      box(cx - 3, CURB, cz + 10.5, 20, 4, 6.5, 0xb59a78); box(cx - 3, 4.1, cz + 10.5, 20.6, 0.35, 7.1, C.red, { s: false }); glow(cx - 3, 1, cz + 7.2, 9, 1.8, 0.08, 0xffd9a0, 1.1); neon('OPEN', cx - 3, 4.7, cz + 7.3, 0.22, 0xff4a30, 5, -1);
      box(cx + 13, CURB, cz - 11, 0.5, 9, 0.5, C.steel); box(cx + 13, 8, cz - 11, 4.6, 3.6, 0.5, C.dark, { s: false }); for (const f of [1, -1]) neon('FUEL', cx + 13, 8.8, cz - 11 + f * 0.32, 0.19, 0xffb52e, 5, f);
      car(cx - 11.5, cz - 8, true, 'truck', { c: 0xd8d8d4 }); car(cx - 0.5, cz - 8.5, true, 'car'); car(cx + 11, cz + 8, false, 'truck', { c: 0x8c2a22 }); sandbags(cx + 6, cz - 7, true, 4.8); crate(cx - 9.5, cz + 2); crate(cx + 9.5, cz + 1); crate(cx + 9.5, cz + 1, 1.3, 0.9); for (const a of [0, 0.9, 1.8]) cyl(cx - 11 + a, CURB, cz + 5.2, 0.4, 1, C.blue); barrelFire(cx + 1.5, cz + 5);
    },
    tanks(cx, cz) {
      for (const [a, b, r, h] of [[-9.5, -7.5, 4, 7], [9.5, -7.5, 4, 7], [0, 9.6, 3.8, 8.5]]) { cyl(cx + a, CURB, cz + b, r, h, 0xb8bec4, { seg: 20 }); cyl(cx + a, h, cz + b, r + 0.12, 0.35, C.red, { s: false, seg: 20 }); cyl(cx + a, h + 0.35, cz + b, r, 0.8, 0xb8bec4, { s: false, rt: 0.4, seg: 20 }); solid(cx + a, 0, cz + b, r * 1.2, h, r * 1.95); solid(cx + a, 0, cz + b, r * 1.95, h, r * 1.2); }
      for (const y of [1.1, 1.7]) { box(cx, y, cz - 7.5, 12, 0.35, 0.35, C.yellow, { s: false }); } solid(cx, 0.9, cz - 7.5, 12, 1.2, 0.5); for (const a of [-3.5, 0, 3.5]) box(cx + a, CURB, cz - 7.5, 0.3, 1.8, 0.7, C.dark, { s: false }); glow(cx - 9.5, 8.2, cz - 7.5, 0.4, 0.4, 0.4, 0xff2010, 7); glow(cx + 9.5, 8.2, cz - 7.5, 0.4, 0.4, 0.4, 0xff2010, 7);
      car(cx + 11, cz + 4, false, 'truck', { c: 0xd8d8d4 }); box(cx - 11.5, CURB, cz + 7, 5, 3, 6, C.olive); glow(cx - 8.95, 1.2, cz + 7, 0.06, 1, 2.4, 0xffd9a0, 1.6); sandbags(cx - 5, cz - 1.5, true); sandbags(cx + 5, cz - 1.5, true); crate(cx - 5.5, cz + 4); crate(cx + 5.8, cz + 3.4); crate(cx + 5.8, cz + 3.4, 1.3, 0.9); for (const a of [0, 1, 2]) cyl(cx - 11 + a, CURB, cz + 1, 0.42, 1.05, a % 2 ? C.red : C.blue); barrelFire(cx + 2, cz + 4); floodlight(cx + 13.5, cz - 1); floodlight(cx - 13.5, cz - 12.5);
    },
    beach(cx, cz) {
      box(cx, CURB, cz + 2, 30.6, 0.05, 23.5, 0xd9bd86, { s: false }); box(cx, CURB, cz - 11.8, 30.6, 0.09, 4, 0x9a7650, { s: false }); for (let i = -7; i <= 7; i++) box(cx + i * 2.1, CURB, cz - 11.8, 0.08, 0.1, 4, 0x6b5036, { s: false });
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(cx - 9 + a * 1.4, CURB, cz + 5 + b * 1.4, 0.25, 2.2, 0.25, C.white, { s: false }); solid(cx - 9, 0, cz + 5, 3, 2.3, 3); box(cx - 9, 2.35, cz + 5, 4.4, 0.2, 4.4, C.white); box(cx - 9, 2.55, cz + 5.5, 3, 2.3, 3, C.pink); box(cx - 9, 4.85, cz + 5.3, 4, 0.25, 4, C.sea, { s: false }); glow(cx - 9, 3.2, cz + 3.96, 1.6, 0.9, 0.06, 0xffd9a0, 1.8); box(cx - 9, 1.2, cz + 1.8, 1.2, 0.15, 3, C.wood, { s: false, rx: 0.6 });
      for (const [a, b, c] of [[-2, 7, C.pink], [3.5, 9.5, C.sea], [9, 6.5, C.yellow], [12, 0.5, C.pink], [5.5, 3, C.white], [-12.5, -3, C.sea]]) { umbrella(cx + a, cz + b, c); lounger(cx + a + 1, cz + b, c); lounger(cx + a - 1, cz + b, C.white); }
      for (const a of [-4, 4]) box(cx + a, CURB, cz - 5.5, 0.14, 2.6, 0.14, C.white); box(cx, 1.8, cz - 5.5, 8, 0.9, 0.05, 0xe8e2d0, { s: false });
      for (const [a, b] of [[-14, -8.6], [14, -8.6], [-14, 12], [14, 12], [5, -8.8]]) tree(cx + a, cz + b, rr(0.95, 1.25)); box(cx + 11.2, CURB, cz - 5, 3.6, 2.6, 2.6, C.sea); box(cx + 11.2, 2.75, cz - 5, 4.2, 0.2, 3.4, C.pink, { s: false }); glow(cx + 11.2, 1.4, cz - 3.66, 2.6, 0.9, 0.05, 0xffd9a0, 1.8); sandbags(cx - 3.5, cz - 8, true, 4.8); sandbags(cx + 7, cz + 0.5, false, 4); crate(cx - 5.5, cz + 0.5); crate(cx + 2, cz + 0.5); barrelFire(cx + 0.5, cz + 4.5);
    },
    wheel(cx, cz) { // stands across the back of the block, lit all the way round
      const R = 13, hy = 16, z = cz + 8, cs = [0xff4a8a, 0x40d8ff, 0xffc040, 0x9a7aff];
      for (const s of [-1.1, 1.1]) { for (let i = 0; i < 28; i++) { const a = (i + 0.5) / 28 * Math.PI * 2; box(cx + Math.cos(a) * R, hy + Math.sin(a) * R - 0.15, z + s, 0.3, 0.3 + 0, 0.25, C.white, { s: false }); box(cx + Math.cos(a) * R, hy + Math.sin(a) * R - 1.5, z + s, 0.28, 3, 0.22, C.white, { s: false, rz: a }); if (i % 2 === 0) glow(cx + Math.cos(a) * (R + 0.25), hy + Math.sin(a) * (R + 0.25) - 0.2, z + s * 1.12, 0.4, 0.4, 0.3, cs[(i >> 1) % 4], 6); } for (let i = 0; i < 7; i++) box(cx, hy - R, z + s, 0.12, R * 2, 0.12, C.steel, { s: false, rz: i / 7 * Math.PI }); }
      for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, x = cx + Math.cos(a) * R, y = hy + Math.sin(a) * R; if (y < 5) continue; box(x, y - 2.5, z, 1.7, 1.9, 1.5, cs[i % 4], { s: false }); box(x, y - 1.9, z, 1.76, 0.8, 1.56, 0x10181f, { s: false }); }
      for (const s of [-1, 1]) for (const b of [-2.2, 2.2]) box(cx + s * 3.4, 0, z + b, 0.6, 17.4, 0.5, C.blue, { s: false, rz: s * 0.4 }); for (const s of [-1, 1]) box(cx + s * 6.7, CURB, z, 1.8, 1.2, 5.4, C.concrete); cyl(cx, hy - 0.8, z, 0.8, 5, C.yellow, { s: false, lx: true, seg: 12 });
      box(cx, CURB, z, 7, 0.7, 5, C.concrete); box(cx + 11, CURB, cz + 1, 3, 2.8, 3, C.red); box(cx + 11, 2.95, cz + 1, 3.8, 0.3, 3.8, C.white, { s: false }); glow(cx + 9.46, 1.3, cz + 1, 0.06, 0.9, 1.8, 0xffd9a0, 2); glow(cx, 0.85, z - 2.52, 6.6, 0.18, 0.06, 0xff4a8a, 4);
      for (const [a, b] of [[-13.5, -11], [13.5, -11], [-13.5, 2]]) { box(cx + a, CURB, cz + b, 1.8, 0.6, 1.8, C.concrete); out.trees.push({ x: cx + a, z: cz + b, s: rr(0.8, 1), kind: M.trees }); } sandbags(cx - 6, cz - 7.5, true, 4.8); sandbags(cx + 6, cz - 7.5, true, 4.8); crate(cx - 9.5, cz - 1); crate(cx - 9.5, cz - 1, 1.3, 0.9); crate(cx + 6.5, cz - 1.5); barrelFire(cx - 3, cz - 4.5); floodlight(cx + 13.4, cz - 6);
    },
    casino(cx, cz) {
      building(cx - 14, cz + 5.5, cx + 14, cz + 14, 26, { style: 3, paint: 0xffe0b8 }); for (let i = 0; i < 6; i++) glow(cx, 7.4 + i * 3.3, cz + 5.38, 28.2, 0.22, 0.14, [0xff3f7a, 0xffb52e][i % 2], 5); for (const s of [-1, 1]) for (let i = 0; i < 2; i++) glow(cx + s * (13.7 - i * 1.2), 6, cz + 5.36, 0.25, 19, 0.14, 0x40d8ff, 4);
      box(cx, 4.4, cz + 2.6, 14, 0.9, 6, C.gold, { s: false }); solid(cx, 4.4, cz + 2.6, 14, 0.9, 6); for (const s of [-6, 6]) cyl(cx + s, CURB, cz + 0.4, 0.45, 4.3, C.gold, { seg: 12 }); for (let i = -6; i <= 6; i++) glow(cx + i * 1.05, 4.7, cz - 0.42, 0.3, 0.3, 0.1, 0xffe08a, 6); for (const a of [-4, 0, 4]) glow(cx + a, 4.3, cz + 2.6, 1.4, 0.08, 1.4, 0xffd9a0, 3); neon('CASINO', cx, 5.6, cz + 0.2, 0.3, 0xffd050, 5, -1); neon('CASINO', cx, 27, cz + 5.5, 0.55, 0xff3f7a, 5, -1); neon('CASINO', cx, 27, cz + 6.3, 0.55, 0xff3f7a, 5, 1); box(cx, 26.8, cz + 5.9, 21, 4.6, 0.3, C.black, { s: false }); for (let i = 0; i < 6; i++) glow(cx, 7.4 + i * 3.3, cz + 14.12, 28.2, 0.22, 0.14, [0xff3f7a, 0xffb52e][i % 2], 5);
      box(cx - 12.5, CURB, cz - 10.5, 1.2, 13, 1.2, C.dark); for (const [y, c, h] of [[5, 0x40d8ff, 2.2], [7.6, 0xff3f7a, 2.6], [10.6, 0xffb52e, 2]]) { box(cx - 12.5, y, cz - 10.5, 4.6 - (y - 5) * 0.2, h, 0.8, C.black, { s: false }); for (const f of [-1, 1]) { glow(cx - 12.5, y, cz - 10.5 + f * 0.42, 4.6 - (y - 5) * 0.2, 0.18, 0.06, c, 6); glow(cx - 12.5, y + h - 0.18, cz - 10.5 + f * 0.42, 4.6 - (y - 5) * 0.2, 0.18, 0.06, c, 6); } }
      cyl(cx + 1, CURB, cz - 8.2, 2.7, 0.7, C.concrete, { seg: 18, s: false }); solid(cx + 1, 0, cz - 8.2, 4.8, 0.85, 4.8); cyl(cx + 1, 0.82, cz - 8.2, 2.3, 0.06, 0x3a9ac0, { seg: 18, s: false, m: 'e', i: 0.8 }); cyl(cx + 1, 0.8, cz - 8.2, 0.5, 1.6, C.gold, { s: false });
      for (const [a, b] of [[13.5, -11], [13.5, -2], [-13.5, -3], [7, -12.4]]) tree(cx + a, cz + b, rr(1, 1.3)); car(cx + 8.5, cz - 6.5, false, 'car', { c: 0xe8e4da }); sandbags(cx - 6, cz - 7.5, true, 4.8); sandbags(cx + 9.5, cz - 1.5, false); sandbags(cx - 9.6, cz - 0.5, false); crate(cx - 3.5, cz - 2.6); crate(cx + 3.4, cz - 2.8); crate(cx + 3.4, cz - 2.8, 1.3, 0.9);
    },
    hotel(cx, cz) { // stepped white front with fins and neon along every ledge
      building(cx - 13.5, cz + 6, cx + 13.5, cz + 14, 14, { style: 2, paint: 0xffd6e2 }); box(cx, 14, cz + 9.6, 9, 3.5, 7, 0xf4e6e0, { s: false }); box(cx, 17.5, cz + 9.6, 5.6, 3, 5, 0xf4e6e0, { s: false }); for (const a of [-1.5, 0, 1.5]) box(cx + a, 4, cz + 5.7, 0.5, 18.5, 0.9, 0xf4e6e0, { s: false }); box(cx, 22.5, cz + 5.7, 0.3, 4, 0.3, C.white, { s: false });
      for (const [y, w, c] of [[4.6, 27.4, C.pink], [7.7, 27.4, C.sea], [11, 27.4, C.pink], [14.2, 27.4, C.sea]]) for (const s of [-1, 1]) glow(cx + s * (w / 4 + 1), y, cz + 5.5, w / 2 - 2.4, 0.2, 0.14, c, 5); neon('HOTEL', cx, 17.7, cz + 7, 0.34, C.pink, 5, -1); box(cx, 17.4, cz + 7.25, 10.8, 3, 0.2, C.black, { s: false }); neon('HOTEL', cx, 17.7, cz + 7.5, 0.34, C.pink, 5, 1); box(cx, 3.6, cz + 4.2, 11, 0.4, 4, 0xf4e6e0, { s: false }); solid(cx, 3.6, cz + 4.2, 11, 0.4, 4); glow(cx, 3.66, cz + 2.16, 11, 0.22, 0.1, C.sea, 5); for (const s of [-5, 5]) cyl(cx + s, CURB, cz + 2.7, 0.3, 3.5, 0xf4e6e0);
      box(cx + 8.5, CURB, cz - 7, 9.4, 0.25, 6.4, 0xe8dccb, { s: false }); glow(cx + 8.5, 0.41, cz - 7, 8, 0.02, 5, 0x38c8e0, 0.8); for (const a of [5.6, 8.5, 11.4]) lounger(cx + a, cz - 2.2, C.pink); umbrella(cx + 7, cz - 2.4, C.sea); umbrella(cx + 10, cz - 2.4, C.pink);
      for (const [a, b] of [[-14, -12], [-14, -4], [14, -12], [3, -12.4], [-5.5, -12.4], [14, 1]]) tree(cx + a, cz + b, rr(1, 1.35)); sandbags(cx - 6, cz - 7.5, true, 4.8); sandbags(cx - 10, cz - 1, false); sandbags(cx + 1.5, cz - 6.8, false); crate(cx - 2.6, cz - 2); crate(cx - 2.6, cz - 2, 1.3, 0.9); crate(cx + 3.2, cz - 1.4); car(cx - 10.5, cz - 9.6, true, 'car', { c: 0x58c8c0 });
    },
    clock(cx, cz) {
      building(cx - 15, cz + 6.5, cx - 4.6, cz + 14, 12, { style: 1 }); building(cx + 4.6, cz + 6.5, cx + 15, cz + 14, 12, { style: 1 }); const st = 0xa8946c, z = cz + 9.6;
      box(cx, 0, z, 8, 30, 8, st); for (const a of [-1, 1]) for (const b of [-1, 1]) box(cx + a * 3.9, 0, z + b * 3.9, 1, 39, 1, 0xb8a47c, { s: false }); for (let i = -2; i <= 2; i++) for (const b of [-1, 1]) { box(cx + i * 1.3, 4, z + b * 4, 0.35, 25, 0.25, 0xb8a47c, { s: false }); box(cx + b * 4, 4, z + i * 1.3, 0.25, 25, 0.35, 0xb8a47c, { s: false }); } for (const y of [12, 21, 29.6, 37.4]) box(cx, y, z, 9.2, 0.7, 9.2, 0xb8a47c, { s: false });
      box(cx, 30.3, z, 8.4, 7.1, 8.4, 0x5c523c, { s: false }); for (const b of [-1, 1]) { for (const [w, h] of [[5.4, 3.8], [3.8, 5.4]]) { glow(cx, 33.8 - h / 2, z + b * 4.26, w, h, 0.12, 0xffe9b8, 1.7); glow(cx + b * 4.26, 33.8 - h / 2, z, 0.12, h, w, 0xffe9b8, 1.7); } box(cx, 33.7, z + b * 4.36, 0.28, 2.2, 0.06, C.black, { s: false }); box(cx + 0.8, 33.7, z + b * 4.36, 1.7, 0.28, 0.06, C.black, { s: false }); box(cx + b * 4.36, 33.7, z, 0.06, 2.2, 0.28, C.black, { s: false }); box(cx + b * 4.36, 33.7, z + 0.8, 0.06, 0.28, 1.7, C.black, { s: false }); }
      cyl(cx, 38.1, z, 6, 4, 0x3c4a44, { s: false, rt: 3.2, seg: 4 }); box(cx, 42.1, z, 3.2, 2, 3.2, 0x5c523c, { s: false }); glow(cx, 42.4, z, 3.3, 1, 3.3, 0xffd9a0, 1.2); cyl(cx, 44.1, z, 2.6, 7, 0x3c4a44, { s: false, rt: 0.05, seg: 4 }); box(cx, 0.2, z - 4.1, 2.4, 3.6, 0.3, C.black, { s: false });
      phone(cx - 7.4, cz + 4.6); phone(cx - 6, cz + 4.6); phone(cx + 8, cz + 4.6); for (const [a, b] of [[-13.5, -11], [13.5, -11], [-13.5, 0]]) tree(cx + a, cz + b, 1.15); for (const s of [-1, 1]) { sandbags(cx + s * 6, cz - 7.5, true, 4.8); sandbags(cx + s * 10, cz - 2, false); floodlight(cx + s * 9.5, cz - 12); } crate(cx - 2, cz - 3); crate(cx + 2.8, cz - 2); crate(cx + 2.8, cz - 2, 1.3, 0.9); car(cx + 12, cz + 1.5, false, 'car', { c: 0x15171a });
    },
    // ---- the rest can stand anywhere ----
    crash(cx, cz) {
      cyl(cx, 0.1, cz, 6.5, 0.1, 0x1c1714, { s: false, seg: 18 });
      // airliner fuselage broken in two
      for (const [z0, n] of [[cz - 11, 4], [cz + 6.5, 2]]) for (let i = 0; i < n; i++) { cyl(cx - 7, 0.2, z0 + i * 2.1, 1.75, 2.05, i % 2 ? 0xb8bcc2 : 0xaab0b8, { s: false, lx: true, seg: 14 }); solid(cx - 7, 0, z0 + i * 2.1, 3.2, 3.2, 2.05); }
      box(cx - 1, 0.6, cz - 8, 9, 0.3, 2.8, 0xb0b5bc, { ry: 0.12, s: false }); solid(cx - 0.6, 0, cz - 8, 8, 1, 2);
      box(cx - 7, 3.2, cz - 11.4, 0.25, 3.4, 2.4, C.red, { s: false });
      eggs(cx, cz, [[5, 3, 1.6], [7.5, -4, 2.1], [2, 8, 1.4], [10, 6, 1.8], [-3, 1, 1.1]]);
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
      for (const [a, b] of [[-12, -10.5], [-12, 10.5], [12, 10.5], [-5, 11.5], [4, -11.5]]) { box(cx + a, CURB, cz + b, 2, 0.6, 2, C.concrete); out.trees.push({ x: cx + a, z: cz + b, s: rr(0.9, 1.25), kind: M.trees }); }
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
      for (const s of [-1, 1]) { sandbags(cx + s * 5.5, cz - 7.5, true, 4.8); sandbags(cx + s * 10, cz - 2, false); box(cx + s * 13.5, CURB, cz - 11, 0.18, 8, 0.18, C.steel, { s: false }); box(cx + s * 13.5 + 1.15, 6.6, cz - 11, 2.2, 1.3, 0.06, s < 0 ? C.blue : C.red, { s: false }); out.trees.push({ x: cx + s * 13.5, z: cz - 3, s: 1.1, kind: M.trees }); floodlight(cx + s * 9, cz - 12); }
      crate(cx - 2, cz - 3); crate(cx + 2.6, cz - 2.2); crate(cx + 2.6, cz - 2.2, 1.3, 0.9);
    },
    cemetery(cx, cz) {
      for (let i = -3; i <= 3; i++) for (const b of [-10.5, -7, 6, 9.5]) { if (rnd() < 0.18) continue; const x = cx + i * 3.7 + rr(-0.4, 0.4), h = rr(0.8, 1.3); box(x, CURB, cz + b, 0.95, h, 0.24, pick([0x7c7f80, 0x6a6e70, 0x8b8c88]), rnd() < 0.3 ? { rz: rr(-0.2, 0.2), s: false } : { s: false }); box(x, CURB, cz + b + 1, 1.2, 0.1, 1.7, 0x3a3128, { s: false }); }
      box(cx - 9, CURB, cz - 1, 6, 3.4, 5, 0x83857f); box(cx - 9, 3.55, cz - 1, 6.8, 0.4, 5.8, 0x6c6f6a, { s: false }); box(cx - 9, 3.95, cz - 1, 4, 0.7, 4, 0x6c6f6a, { s: false }); box(cx - 5.95, 0.2, cz - 1, 0.1, 2.4, 1.6, 0x40ff20, { m: 'e', i: 1.4, s: false });
      eggs(cx, cz, [[4, 0, 1.9], [8, 2, 1.3], [1, 3, 1.1], [10.5, -2, 1.6]]);
      for (const [a, b] of [[-13, 11], [13, -11], [13, 11.5]]) out.trees.push({ x: cx + a, z: cz + b, s: 1.15, kind: M.trees });
      for (const a of [-1, 1]) for (let i = -3; i <= 3; i++) if (Math.abs(i) > 0) box(cx + i * 4.2, CURB, cz + a * 13.4, 3.4, 1, 0.1, C.black);
    },
    tunnel(cx, cz) {
      box(cx - 11, 0, cz - 8.6, 8, 6.4, 1.6, C.concrete); box(cx - 11, 0, cz + 8.6, 8, 6.4, 1.6, C.concrete); box(cx - 11, 6.4, cz, 8, 1.7, 18.8, C.concrete, { s: false }); solid(cx - 11, 6.4, cz, 8, 1.7, 18.8);
      box(cx - 14.6, 0, cz, 0.6, 6.4, 15.6, 0x050708); box(cx - 11, 0, cz, 0.7, 6.4, 0.7, C.dark); box(cx - 6.95, 6.7, cz, 0.12, 0.9, 9, 0x2f6fae, { s: false }); box(cx - 6.86, 7, cz, 0.05, 0.3, 7, 0xeaf4ff, { m: 'e', i: 1.6, s: false });
      for (const b of [-5, 5]) for (let i = 0; i < 3; i++) box(cx - 13.4 + i * 2.4, 6.2, cz + b, 1.2, 0.1, 0.4, 0x50ff30, { m: 'e', i: 3, s: false });
      car(cx - 1, cz - 5, true, 'car', { burnt: true }); car(cx + 6, cz - 7.5, true, 'truck'); car(cx + 4, cz + 6.5, true, 'car'); car(cx + 11, cz + 1.5, false, 'car', { burnt: true });
      eggs(cx, cz, [[-6, 4.5, 1.7], [-3.5, 8, 1.2], [1.5, 1.5, 1.5], [-7, -3.5, 1.1]]);
      jersey(cx + 9, cz + 11, true); jersey(cx + 13, cz - 11, true);
    },
    depot(cx, cz) {
      for (const [a, b, k] of [[-10, -8, 0xc79a2b], [10, 8.5, 0xc79a2b], [10, -8, 0x2c4f86]]) car(cx + a, cz + b, true, 'bus', { c: k });
      for (const a of [-5.4, 5.4]) for (const b of [-2.6, 2.6]) box(cx + a, CURB, cz + b, 0.26, 3.5, 0.26, C.steel); box(cx, 3.65, cz, 13, 0.25, 7, 0x2f3a46, { s: false }); box(cx, 3.35, cz, 11, 0.1, 0.3, 0xbfe4ff, { m: 'e', i: 4, s: false });
      box(cx + 14.2, CURB, cz, 0.5, 4.4, 3, C.dark); box(cx + 13.9, 2.6, cz, 0.1, 1.7, 2.6, 0x3aa0ff, { m: 'e', i: 1.8, s: false }); box(cx - 11, CURB, cz + 8.5, 6.5, 3.2, 6, C.brick); box(cx - 11, 3.35, cz + 8.5, 7, 0.3, 6.5, C.dark);
      for (const a of [-3, 3]) box(cx + a, CURB, cz, 2.6, 0.5, 0.6, C.wood); sandbags(cx - 1, cz - 9.5, true, 4.8); sandbags(cx - 13, cz - 1, false, 4.8); crate(cx - 9, cz + 2); crate(cx - 7.6, cz + 2.4, 0, 1); barrelFire(cx + 1.5, cz + 10);
    },
    tower(cx, cz) {
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { box(cx + a * 3, CURB, cz + 4 + b * 3, 1.4, 1, 1.4, C.concrete); }
      out.props.push({ k: 'lattice', x: cx, y: 1, z: cz + 4, w: 6, h: 44, c: 0xb23a28 });
      box(cx, 45, cz + 4, 0.7, 0.7, 0.7, 0xff2010, { m: 'e', i: 10, s: false }); box(cx, 24, cz + 4, 2.6, 0.3, 0.3, 0xff2010, { m: 'e', i: 6, s: false });
      box(cx - 10, CURB, cz + 8, 7, 3.6, 8, C.brick); box(cx - 10, 3.75, cz + 8, 7.5, 0.3, 8.5, C.dark); box(cx - 10, 2, cz + 3.95, 3, 1, 0.1, 0xffc070, { m: 'e', i: 2, s: false });
      sandbags(cx - 3, cz - 8, true, 4.8); sandbags(cx + 6, cz - 7, true, 4.8); container(cx + 11.5, cz + 6, false, C.olive); container(cx - 11.5, cz - 6, false, C.olive); crate(cx + 7, cz + 0.5); crate(cx + 8.3, cz, 0, 1); crate(cx - 5, cz - 1.5); floodlight(cx + 13, cz - 11.5); barrelFire(cx + 1.5, cz - 4);
    },
  };

  // Ordinary blocks that are not houses.
  const fill = {
    park(cx, cz) {
      box(cx, CURB, cz, HX * 2 - 1, 0.04, HZ * 2 - 1, M.trees === 'palm' ? 0x5f6a3c : 0x36492e, { s: false }); box(cx, CURB, cz, HX * 2 - 1, 0.06, 2.6, 0x8a7c66, { s: false }); box(cx, CURB, cz, 2.6, 0.07, HZ * 2 - 1, 0x8a7c66, { s: false });
      if (rnd() < 0.5) { cyl(cx, CURB, cz, 3, 0.6, C.concrete, { seg: 18, s: false }); solid(cx, 0, cz, 5, 0.75, 5); box(cx, 0.7, cz, 1.5, 1.7, 1.5, C.concrete, { s: false }); box(cx, 2.4, cz, 0.7, 1.9, 0.6, 0x5c7a68, { s: false }); } else { cyl(cx, CURB, cz, 3.6, 0.1, C.concrete, { s: false, seg: 16 }); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; box(cx + Math.cos(a) * 2.9, CURB, cz + Math.sin(a) * 2.9, 0.2, 3, 0.2, C.white); } cyl(cx, 3.1, cz, 3.8, 1.5, M.paint[M.paint.length > 1 ? 1 : 0], { s: false, rt: 0.2, seg: 6 }); }
      for (const [a, b] of [[-11, -9], [-6, -10.5], [6.5, -9.5], [12, -7], [-12, 8], [-5.5, 10], [7, 9], [12.4, 10.6], [-9, -4.6], [9.5, 4.6]]) if (rnd() < 0.85) tree(cx + a + rr(-1, 1), cz + b + rr(-1, 1), rr(0.9, 1.5));
      for (const s of [-1, 1]) { box(cx + s * 6, CURB, cz + s * 2.2, 2.4, 0.5, 0.6, C.wood); box(cx - s * 9, CURB, cz + s * 13, 9, 1, 0.8, M.weather === 'dust' ? 0x6b6a3e : 0x2f4429); }
    },
    lot(cx, cz) {
      for (const b of [-7.5, 7.5]) { for (let i = -4; i <= 4; i++) box(cx + i * 3.3, CURB, cz + b, 0.14, 0.02, 5.4, 0xc8c4b8, { s: false }); for (let i = -4; i < 4; i++) if (rnd() < 0.55) car(cx + (i + 0.5) * 3.3, cz + b + rr(-0.4, 0.4), false, 'car', { burnt: rnd() < 0.12 }); }
      box(cx + 14.4, CURB, cz, 1.6, 2.6, 2.4, C.yellow); box(cx + 14.4, 2.75, cz, 2.2, 0.2, 3, C.dark, { s: false }); floodlight(cx - 14.2, cz); if (M.trees === 'palm') for (const s of [-1, 1]) tree(cx + s * 7, cz, 1.2); else jersey(cx - 4, cz, true);
    },
    site(cx, cz) { // a tower that never got finished, and its crane
      for (const a of [-5, 0, 5]) for (const b of [-4.5, 4.5]) box(cx - 7 + a, 0, cz + b, 0.7, 15, 0.7, C.concrete); for (let f = 1; f <= 4; f++) { box(cx - 7, f * 3.7, cz, 12.5, 0.45, 11.5, C.concrete, { s: false }); if (f < 4) for (const b of [-5.6, 5.6]) if (rnd() < 0.7) box(cx - 7 + rr(-3, 3), f * 3.7 + 0.45, cz + b, rr(3, 6), 1.1, 0.08, 0xd86a1c, { s: false }); } solid(cx - 7, 3.7, cz, 12.5, 11.5, 11.5);
      out.props.push({ k: 'lattice', x: cx + 7, y: 0, z: cz - 6, w: 2.2, h: 34, c: C.yellow, taper: 0.05 }); solid(cx + 7, 0, cz - 6, 2.4, 30, 2.4); box(cx - 1.5, 34, cz - 6, 30, 0.9, 0.9, C.yellow, { s: false }); box(cx + 12, 32.6, cz - 6, 3, 2, 1.8, C.concrete, { s: false }); box(cx + 7, 34, cz - 6, 2, 5, 2, C.yellow, { s: false }); box(cx - 9, 24, cz - 6, 0.08, 10, 0.08, C.black, { s: false }); box(cx - 9, 23.6, cz - 6, 4, 0.5, 0.5, C.rust, { s: false }); glow(cx + 7, 39, cz - 6, 0.5, 0.5, 0.5, 0xff2010, 8); glow(cx - 16, 34.9, cz - 6, 0.4, 0.4, 0.4, 0xff2010, 8);
      container(cx + 8, cz + 9, true, C.blue); crate(cx + 4, cz + 3); crate(cx + 5.4, cz + 3, 0, 1); for (let i = 0; i < 3; i++) cyl(cx + 11.5, CURB + (i > 1 ? 0.85 : 0), cz + 1 + (i > 1 ? 0.5 : i), 0.5, 4, C.concrete, { s: false, lx: true, seg: 10 }); solid(cx + 11.5, 0, cz + 1.5, 1.1, 1.8, 4); car(cx + 12, cz - 11, true, 'truck', { c: 0xd08a20 });
    },
  };

  const at = {}, postAt = {}; // overwatch rooftops sit in a block beside each point
  plan.forEach((p, i) => { at[p.r + ',' + p.c] = i; if (i !== CENTER) postAt[p.pr + ',' + p.pc] = [i, SIDES[i / 3 | 0], Math.sign(p.c - p.pc), Math.sign(p.r - p.pr)]; });

  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cx = colX(c), cz = rowZ(r), key = r + ',' + c, ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
    const x0 = cx - HX, x1 = cx + HX, z0 = cz - HZ, z1 = cz + HZ;
    if (key in at) {
      const i = at[key];
      out.points[i] = { id: i, x: cx, z: cz, name: plan[i].name, theme: plan[i].theme };
      themes[plan[i].theme](cx, cz);
    } else if (key in postAt) {
      const [i, S, tx, tz] = postAt[key]; // S faces outward, tx and tz point at the objective
      const px0 = tx > 0 ? x1 - 13 : x0, px1 = tx < 0 ? x0 + 13 : x1, pz0 = tz > 0 ? z1 - 12 : z0, pz1 = tz < 0 ? z0 + 12 : z1;
      building(px0, pz0, px1, pz1, 10.5, { post: true });
      const mx = (px0 + px1) / 2, mz = (pz0 + pz1) / 2, hx = (px1 - px0) / 2, hz = (pz1 - pz0) / 2;
      sandbags(mx + S.x * (hx - 2.2), mz + S.z * (hz - 2.2), S.z !== 0, 5, 10.5);
      out.posts[i] = { x: mx + S.x * (hx - 3.4), y: 10.5, z: mz + S.z * (hz - 3.4) };
      const bx = mx - S.x * (hx - 3), bz = mz - S.z * (hz - 3); box(bx + S.z * 3, 10.5, bz + S.x * 3, 3, 2.6, 3, C.concrete); crate(bx - S.z * 3, bz - S.x * 3, 10.5, 1.2, C.olive); crate(bx - S.z * 1.6, bz - S.x * 1.6, 10.5, 0.9, C.olive);
      // the rest of the block: a helipad beside City Hall, otherwise another building
      const q = tx > 0 ? [x0, z0, x1 - 16.5, z1] : tx < 0 ? [x0 + 16.5, z0, x1, z1] : tz > 0 ? [x0, z0, x1, z1 - 15.5] : [x0, z0 + 15.5, x1, z1];
      if (ring === 1 && S.x) {
        const hx2 = (q[0] + q[2]) / 2, hz2 = (q[1] + q[3]) / 2, R = 6;
        cyl(hx2, CURB, hz2, R, 0.12, 0x3c4046, { s: false, seg: 32 }); for (const s of [-1.5, 1.5]) box(hx2 + s, 0.28, hz2, 0.6, 0.02, 4.4, 0xe8e8e8, { s: false }); box(hx2, 0.28, hz2, 2.6, 0.02, 0.6, 0xe8e8e8, { s: false });
        for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; box(hx2 + Math.cos(a) * 5.7, 0.27, hz2 + Math.sin(a) * 5.7, 0.25, 0.12, 0.25, 0x40a0ff, { m: 'e', i: 6, s: false }); }
        out.props.push({ k: 'heli', x: hx2, y: 0.28, z: hz2, c: 0x4a5540 }); solid(hx2, 0, hz2, 2.6, 2.8, 7); tent(hx2 + 11, hz2, C.olive); container(hx2 - 11.5, hz2, false, C.olive);
      } else building(...q, rr(M.high[0], M.high[1]) + 4);
    } else if (ring === 3 && rnd() < 0.5) { // the outskirts are half rubble
      for (let i = 0; i < 6; i++) { const w = rr(3, 7), d = rr(3, 7), h = rr(1.2, 7), x = rr(x0 + 4, x1 - 4), z = rr(z0 + 4, z1 - 4); box(x, 0, z, w, h, d, pick([C.concrete, C.brick, C.dark])); box(x + 1, h, z, w * 0.4, rr(0.5, 2), d * 0.5, C.concrete, { s: false }); }
      if (rnd() < 0.6) { out.props.push({ k: 'egg', x: cx, y: 0, z: cz, r: 2.6, c: 0x1c3a1a }); solid(cx, 0, cz, 3.4, 3.6, 3.4); }
      if (rnd() < 0.7) out.fires.push({ x: x0 + 1, y: 0.3, z: z1 - 1, s: 1.6 });
    } else {
      const tall = M.high[2] * [0, 1, 0.45, 0][ring], g = 3.6, pat = (rnd() * 4) | 0, H = () => rr(M.high[0], M.high[1]) + tall * (0.4 + rnd() * 0.9), kind = rnd(); let odd = 0;
      const other = Object.keys(fill).find(k => kind < (odd += M.blocks[k] || 0)); if (other && ring > 1) fill[other](cx, cz);
      else if (pat === 0) { const m = cx + rr(-3, 3); building(x0, z0, m - g / 2, z1, H()); building(m + g / 2, z0, x1, z1, H()); }
      else if (pat === 1) { const m = cz + rr(-2, 2); building(x0, z0, x1, m - g / 2, H()); building(x0, m + g / 2, x1, z1, H()); }
      else if (pat === 2) { building(x0, z0, cx - g / 2, cz - g / 2, H()); building(cx + g / 2, z0, x1, cz - g / 2, H()); building(x0, cz + g / 2, cx - g / 2, z1, H()); building(cx + g / 2, cz + g / 2, x1, z1, H()); }
      else { building(x0, z0, x1 - 11, z1 - 11, H()); building(x1 - 7, z0, x1, z1, H()); building(x0, z1 - 7.4, x1 - 11, z1, H()); if (rnd() < 0.8) crate(x1 - 9, cz); }
    }
  }

  // Street dressing: lamps, wrecks, and barricades that ring the city two deep.
  for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
    const ix = c * PX - EDGE_X, iz = r * PZ - EDGE_Z, a = Math.abs(c - COLS / 2), b = Math.abs(r - ROWS / 2); // intersections
    for (const k of [1, -1]) {
      const x = ix + k * 7.8, z = iz + k * 7.8;
      if (Math.abs(x) < EDGE_X && Math.abs(z) < EDGE_Z) out.lamps.push({ x, z, dir: k, on: rnd() < 0.72 }), solid(x, 0, z, 0.3, 5, 0.3);
    }
    if (M.taxis && a <= 2.5 && b <= 2.5 && rnd() < 0.35) phone(ix + 8.6, iz - 8.6);
    if (r < ROWS && c > 0 && c < COLS) for (const s of [-1, 1]) { // along the curb
      if (M.trees !== 'leaf') for (const o of [-9, 9]) if (rnd() < 0.42) tree(ix + s * 6.35, iz + PZ / 2 + o + rr(-1, 1), rr(0.85, 1.25), M.trees === 'pine' && rnd() < 0.5 ? 'bare' : M.trees);
      if (M.weather === 'snow') for (let k = 0; k < 2; k++) out.props.push({ k: 'bank', x: ix + s * 6.5, y: 0, z: iz + PZ / 2 + (k ? 5 : -5) + rr(-2, 2), w: 1.7, d: rr(4, 8), h: rr(0.35, 0.6) });
    }
    if (r < ROWS) { // the street running south from this intersection
      const n = rnd() < 0.7 ? 1 : 0;
      for (let i = 0; i < n; i++) { const z = iz + PZ / 2 + rr(-4, 4), side = rnd() < 0.5 ? -1 : 1, k = rnd(); if (k < 0.12) car(ix + side * 2.4, z, false, 'bus', { burnt: rnd() < 0.35 }); else car(ix + side * rr(3.6, 4.8), z, false, 'car', { burnt: rnd() < 0.2 }); }
    }
    if (c < COLS) { // the street running east
      const n = rnd() < 0.6 ? 1 : 0;
      for (let i = 0; i < n; i++) car(ix + PX / 2 + rr(-6, 6), iz + (rnd() < 0.5 ? -1 : 1) * rr(3.6, 4.8), true, rnd() < 0.15 ? 'truck' : 'car', { burnt: rnd() < 0.18 });
    }
    for (const R of [1.5, 2.5]) {
      if (b === R && a <= R) { const z = iz + Math.sign(iz) * 9.2; jersey(ix - 4.4, z, true); jersey(ix + 1.2, z, true); if (rnd() < 0.5) sandbags(ix + 4.6, z - Math.sign(iz) * 1.8, true, 3.2, 0); }
      if (a === R && b <= R) { const x = ix + Math.sign(ix) * 9.2; jersey(x, iz - 4.4, false); jersey(x, iz + 1.2, false); if (rnd() < 0.5) sandbags(x - Math.sign(ix) * 1.8, iz + 4.6, false, 3.2, 0); }
    }
  }
  // City limits
  for (const s of [-1, 1]) { solid(s * (BOUND_X + 2), 0, 0, 4, 60, BOUND_Z * 2 + 8); solid(0, 0, s * (BOUND_Z + 2), BOUND_X * 2 + 8, 60, 4); }
  return out;
}
