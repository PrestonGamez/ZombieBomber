// The cities a match can land in. Everything here is plain data: add a city, and it joins the shuffle.
import { CENTER, SIDES, mulberry32 } from './config.js';

// Every kind of place a point can be, and what it is called unless the city has its own name for it. How each one is built: layout.js.
export const PLACES = {
  crash: 'Crash Site', lab: 'Quarantine Lab', cemetery: 'Cemetery', tunnel: 'Freeway Tunnel', ship: 'Grounded Freighter',
  rail: 'Rail Yard', power: 'Power Station', tower: 'Broadcast Tower', police: 'Police HQ', gas: 'Truck Stop', tanks: 'Fuel Depot', beach: 'Beach',
  market: 'Night Market', hospital: 'Hospital', plaza: 'Metro Plaza', depot: 'Bus Depot', wheel: 'Big Wheel',
  hall: 'City Hall', casino: 'Grand Casino', hotel: 'Ocean Hotel', clock: 'Clock Tower',
};

// look: the light, from LOOKS in gfx.js. weather: rain, snow, dust or none.
// cover: what settles on roofs, cars and streets, as [red, green, blue, how much]. wet: puddles, 0 to 1. ground: tint of the streets.
// nests, outer, inner: four places each, dealt to the four sides at random. center: what everyone falls back to.
// high: building height range, and extra height for the blocks around the center. styles: how often each wall is used (brick, stone, concrete, glass, sandstone).
// skyline: how many towers stand behind the city, and how tall. hills: far ridges as [color, distance, height].
// paint: colors laid over the walls. trees: leaf, palm, pine, bare or cactus. blocks: how many of the ordinary blocks are a park, a parking lot or a building site.
export const MAPS = {
  chicago: {
    name: 'Chicago', tag: 'Clear night on the lake', look: 'night', weather: 'none', wet: 0.95, skyline: [0.6, 72],
    nests: ['crash', 'lab', 'cemetery', 'tunnel'], outer: ['rail', 'power', 'tower', 'police'], inner: ['market', 'hospital', 'plaza', 'depot'], center: 'hall',
    high: [10, 22, 7], styles: [1, 1, 1, 1, 1], paint: [0xffffff], trees: 'leaf', blocks: { park: 0.06, lot: 0.06, site: 0.05 },
  },
  vegas: {
    name: 'Las Vegas', tag: 'Desert dusk', look: 'desert', weather: 'dust', wet: 0, skyline: [0.22, 48], hills: [[0x6a3f38, 330, 70], [0x4c3040, 420, 120]], cover: [0.50, 0.33, 0.19, 0.55], ground: [1.25, 1.05, 0.86],
    nests: ['crash', 'lab', 'cemetery', 'tunnel'], outer: ['gas', 'power', 'tower', 'police'], inner: ['market', 'hospital', 'wheel', 'depot'], center: 'casino',
    names: { crash: 'Desert Crash Site', cemetery: 'Boneyard', tunnel: 'Storm Drain', market: 'Neon Market', wheel: 'High Wheel', power: 'Solar Plant' },
    high: [7, 13, 14], styles: [0, 1, 1, 1.4, 3], paint: [0xffffff, 0xffe2c0, 0xffd0b0, 0xf2d8b8], trees: 'palm', blocks: { park: 0.05, lot: 0.24, site: 0.08 }, neon: 3,
  },
  anchorage: {
    name: 'Anchorage', tag: 'Snowstorm', look: 'snow', weather: 'snow', wet: 0.12, skyline: [0.1, 30], hills: [[0x9fb0cc, 330, 95], [0x8093b4, 430, 170]], cover: [0.66, 0.74, 0.86, 1], ground: [0.9, 0.96, 1.08],
    nests: ['crash', 'ship', 'cemetery', 'lab'], outer: ['rail', 'tanks', 'tower', 'power'], inner: ['market', 'hospital', 'plaza', 'depot'], center: 'hall',
    names: { crash: 'Bush Plane Wreck', ship: 'Icebreaker', lab: 'Arctic Lab', hall: 'Town Hall', market: 'Harbor Market', plaza: 'Frozen Plaza', depot: 'Plow Depot' },
    high: [8, 15, 4], styles: [1.4, 0.8, 1.6, 0.5, 0.8], paint: [0xffffff, 0xd8e4f2, 0xe8c8b8, 0xc8dcd2], trees: 'pine', blocks: { park: 0.14, lot: 0.1, site: 0.05 },
  },
  miami: {
    name: 'Miami', tag: 'Sunset by the sea', look: 'sunset', weather: 'none', wet: 0.7, skyline: [0.5, 50], ground: [1.06, 1, 1],
    nests: ['ship', 'lab', 'crash', 'tunnel'], outer: ['beach', 'power', 'tower', 'police'], inner: ['market', 'hospital', 'wheel', 'depot'], center: 'hotel',
    names: { tunnel: 'Port Tunnel', beach: 'South Beach', wheel: 'Bayside Wheel', market: 'Ocean Drive Market' },
    high: [9, 17, 9], styles: [0, 1, 3, 1, 1.4], paint: [0xffc8d8, 0xbfeee6, 0xffe6b8, 0xffffff, 0xd8ccff, 0xffd2b4], trees: 'palm', blocks: { park: 0.12, lot: 0.08, site: 0.04 }, neon: 2,
  },
  london: {
    name: 'London', tag: 'Fog and rain', look: 'fog', weather: 'rain', wet: 1, skyline: [0.25, 38], ground: [0.94, 0.98, 1],
    nests: ['cemetery', 'lab', 'crash', 'tunnel'], outer: ['rail', 'power', 'tower', 'police'], inner: ['market', 'hospital', 'wheel', 'depot'], center: 'clock',
    names: { cemetery: 'Churchyard', tunnel: 'River Tunnel', police: 'Police Yard', wheel: 'River Wheel', market: 'Covered Market', depot: 'Bus Garage', tower: 'Radio Mast' },
    high: [10, 16, 3], styles: [3, 2, 0.6, 0.4, 0.5], paint: [0xffffff, 0xe8e2d6, 0xd8d0c4], trees: 'bare', blocks: { park: 0.12, lot: 0.02, site: 0.05 }, taxis: true,
  },
};
export const MAP_IDS = Object.keys(MAPS);

// A match's map: which city, and the number that decides where everything goes.
export const cleanMap = m => ({ id: MAPS[m?.id] ? m.id : MAP_IDS[0], seed: (m?.seed >>> 0) || 7 });
const shuffle = (a, rnd) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
// The cities in the order they will be played, last one first.
export const newDeck = rnd => shuffle(MAP_IDS, rnd);
// Where the thirteen points go in the 7 by 7 blocks, what stands on each, and the block beside it that carries its overwatch roof.
export function planPoints(M, seed) {
  const rnd = mulberry32(seed * 31 + 5), deal = [M.nests, M.outer, M.inner].map(a => shuffle(a, rnd));
  for (;;) {
    const turn = rnd() < 0.5 ? 1 : -1, used = new Set(['3,3']), out = []; let ok = true; // turn: roofs go round the center one way or the other
    SIDES.forEach((S, side) => [3, 2, 1].forEach((depth, line) => {
      const lat = depth === 1 ? 0 : Math.round((rnd() * 2 - 1) * (depth - 0.51)), m = depth === 1 ? turn : rnd() < 0.5 ? 1 : -1, block = o => [3 + S.z * depth + S.x * o, 3 + S.x * depth - S.z * o], [r, c] = block(lat), [pr, pc] = block(lat + m);
      for (const k of [r + ',' + c, pr + ',' + pc]) { if (used.has(k)) ok = false; used.add(k); }
      const theme = deal[line][side]; out[side * 3 + line] = { r, c, pr, pc, theme, name: M.names?.[theme] || PLACES[theme] };
    }));
    if (!ok) continue;
    out[CENTER] = { r: 3, c: 3, theme: M.center, name: M.names?.[M.center] || PLACES[M.center] }; return out;
  }
}
