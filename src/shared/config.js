// Game rules shared by the simulation (worker) and every client. No DOM, no three.js.

export const TICK = 1 / 20;
export const POINT_RADIUS = 11;
export const PLAYER_HP = 150;
export const SOLDIER_HP = 100;

// Zombie strains. Index is what goes over the wire (3 bits). from = wave the strain first appears in.
export const ZTYPES = [
  { name: 'Walker', hp: 70, speed: 2.7, dmg: 14, reach: 1.5, swing: 1.1, scale: 1.0, reward: 5, weight: 1, from: 0, tip: 'Slow, but never alone.' },
  { name: 'Runner', hp: 48, speed: 5.6, dmg: 10, reach: 1.5, swing: 0.8, scale: 0.95, reward: 7, weight: 1, from: 0, tip: 'Sprints ahead of the pack.' },
  { name: 'Brute', hp: 620, speed: 2.3, dmg: 42, reach: 2.4, swing: 1.6, scale: 1.65, reward: 40, weight: 4, from: 2, tip: 'Soaks bullets. Bring explosives.' },
  { name: 'Spitter', hp: 95, speed: 2.5, dmg: 16, reach: 1.5, swing: 1.4, scale: 1.08, reward: 14, weight: 1, from: 1, tip: 'Acid from range. Hits rooftops.' },
  { name: 'Bomber', hp: 85, speed: 3.6, dmg: 46, reach: 1.9, swing: 0.9, scale: 1.12, reward: 14, weight: 1, from: 1, tip: 'Bursts on death. Shoot it in the crowd.' },
  { name: 'Stalker', hp: 90, speed: 6.3, dmg: 20, reach: 1.6, swing: 0.7, scale: 0.92, reward: 20, weight: 1, from: 2, tip: 'Leaps onto rooftops after snipers.' },
  { name: 'Screamer', hp: 130, speed: 2.9, dmg: 10, reach: 1.5, swing: 1.2, scale: 1.05, reward: 24, weight: 1, from: 3, tip: 'Its scream speeds up everything near it.' },
];
// What a zombie can turn into when it mutates.
export const MUTATIONS = [[1, 3, 4], [5, 4], [2], [6, 2], [2, 4], [5], [6]];
export const ZSTATE = { MOVE: 0, ATTACK: 1, IDLE: 2, RISE: 3, SPIT: 4, LEAP: 5, SCREAM: 6, STUN: 7 };

// kick = recoil per shot, spread in radians, ads = time to aim (s), fall = damage falloff start/end (m)
export const WEAPONS = {
  rifle: { name: 'M4A1', kind: 'Assault rifle', dmg: 24, rpm: 800, mag: 30, reload: 1.9, spread: 0.018, adsSpread: 0.0035, kick: 0.011, auto: true, pellets: 1, head: 2.4, fov: 55, ads: 0.17, fall: [45, 110], pierce: 1, move: 1 },
  smg: { name: 'MP5', kind: 'Submachine gun', dmg: 23, rpm: 800, mag: 30, reload: 1.5, spread: 0.022, adsSpread: 0.009, kick: 0.007, auto: true, pellets: 1, head: 2.0, fov: 60, ads: 0.12, fall: [18, 55], pierce: 1, move: 1.08 },
  shotgun: { name: 'Remington 870', kind: 'Pump shotgun', dmg: 19, rpm: 95, mag: 8, reload: 2.4, spread: 0.055, adsSpread: 0.04, kick: 0.045, auto: false, pellets: 10, head: 1.6, fov: 62, ads: 0.17, fall: [10, 32], pierce: 2, move: 1.04 },
  auto12: { name: 'AA-12', kind: 'Automatic shotgun', dmg: 10, rpm: 300, mag: 20, reload: 3.0, spread: 0.07, adsSpread: 0.055, kick: 0.028, auto: true, pellets: 9, head: 1.5, fov: 62, ads: 0.2, fall: [8, 26], pierce: 2, move: 0.98 },
  sniper: { name: 'AWM', kind: 'Bolt action sniper', dmg: 245, rpm: 50, mag: 5, reload: 2.7, spread: 0.05, adsSpread: 0.0002, kick: 0.05, auto: false, pellets: 1, head: 2.5, fov: 18, ads: 0.24, fall: [200, 400], pierce: 5, move: 0.95, scope: true },
  dmr: { name: 'Mk 14 EBR', kind: 'Marksman rifle', dmg: 68, rpm: 290, mag: 20, reload: 2.1, spread: 0.03, adsSpread: 0.001, kick: 0.024, auto: false, pellets: 1, head: 2.6, fov: 30, ads: 0.19, fall: [90, 220], pierce: 3, move: 1, scope: true },
  lmg: { name: 'M249 SAW', kind: 'Light machine gun', dmg: 24, rpm: 800, mag: 100, reload: 3.9, spread: 0.032, adsSpread: 0.011, kick: 0.009, auto: true, pellets: 1, head: 2.0, fov: 60, ads: 0.28, fall: [40, 100], pierce: 2, move: 0.9 },
  minigun: { name: 'M134 Minigun', kind: 'Rotary machine gun', dmg: 13, rpm: 2000, mag: 240, reload: 5.2, spread: 0.045, adsSpread: 0.024, kick: 0.005, auto: true, pellets: 1, head: 1.7, fov: 66, ads: 0.35, fall: [30, 85], pierce: 2, move: 0.8, spin: 0.45 },
  pistol: { name: 'Beretta M9', kind: 'Pistol', dmg: 38, rpm: 380, mag: 15, reload: 1.2, spread: 0.012, adsSpread: 0.004, kick: 0.017, auto: false, pellets: 1, head: 2.4, fov: 62, ads: 0.1, fall: [25, 70], pierce: 1, move: 1.08 },
  revolver: { name: 'Colt Python', kind: 'Revolver', dmg: 95, rpm: 150, mag: 6, reload: 2.2, spread: 0.016, adsSpread: 0.003, kick: 0.045, auto: false, pellets: 1, head: 2.6, fov: 60, ads: 0.13, fall: [35, 90], pierce: 2, move: 1.06 },
  // Launchers shoot something you can see fly. shot: what it fires, blast: the entry in BLASTS, spare: rounds carried, refill: seconds for one to come back
  rpg: { name: 'RPG-7', kind: 'Rocket launcher', dmg: 460, rpm: 60, mag: 1, reload: 2.3, spread: 0.012, adsSpread: 0.002, kick: 0.05, auto: false, pellets: 1, head: 1, fov: 52, ads: 0.24, fall: [200, 300], pierce: 1, move: 0.92, shot: 'rocket', blast: 'rocket', spare: 2, refill: 20 },
  mgl: { name: 'M32 MGL', kind: 'Six shot grenade launcher', dmg: 190, rpm: 130, mag: 6, reload: 3.4, spread: 0.02, adsSpread: 0.006, kick: 0.03, auto: false, pellets: 1, head: 1, fov: 58, ads: 0.22, fall: [90, 150], pierce: 1, move: 0.94, shot: 'shell', blast: 'shell', spare: 6, refill: 7 },
};
export const WEAPON_IDS = Object.keys(WEAPONS);
export const SIDEARMS = ['pistol', 'revolver'];
export const LAUNCHERS = ['rpg', 'mgl'];

// What you carry besides guns. max: how many, refill: seconds for one to come back, blast: the entry in BLASTS.
export const GRENADES = {
  frag: { name: 'M67 frag', kind: 'Fragmentation grenade', d: 'Wide blast, throws bodies', blast: 'grenade', max: 2, refill: 14, fuse: 1.7 },
  fire: { name: 'AN-M14 thermite', kind: 'Incendiary grenade', d: 'Burns the street for 8 seconds', blast: 'thermite', max: 2, refill: 17, fuse: 1.3 },
  stun: { name: 'M84 stun', kind: 'Flashbang', d: 'Freezes a crowd for 4 seconds', blast: 'stun', max: 3, refill: 12, fuse: 1.2 },
};
export const GADGETS = {
  drone: { name: 'Mavic 3 drone', kind: 'Quadcopter you fly yourself', d: 'Drop four grenades, then ram it in', blast: 'dram', max: 1, refill: 40 },
  c4: { name: 'M112 C4', kind: 'Remote explosive', d: 'Sticks anywhere, blows on your signal', blast: 'c4', max: 3, refill: 16 },
  claymore: { name: 'M18A1 Claymore', kind: 'Directional mine', d: 'Goes off when a zombie walks up', blast: 'claymore', max: 3, refill: 16 },
};
export const GEAR_LABEL = { frag: 'Frag', fire: 'Burn', stun: 'Stun', drone: 'Drone', c4: 'C4', claymore: 'Mine' }; // short names for the phone buttons

export const ATTACHMENTS = {
  optic: { iron: { name: 'Iron sights', d: 'Factory standard' }, dot: { name: 'Reflex sight', d: 'Clear view, faster aim', ads: 0.88 }, holo: { name: 'Holo sight', d: 'Tighter aimed spread', adsSpread: 0.7 }, scope: { name: '4x scope', d: 'Zoom, slower aim', fov: 26, ads: 1.2, adsSpread: 0.5, scope: true } },
  muzzle: { none: { name: 'Bare muzzle', d: 'No change' }, silencer: { name: 'Suppressor', d: 'Zombies notice you later', quiet: true, dmg: 0.94 }, comp: { name: 'Compensator', d: '35% less recoil', kick: 0.65 }, heavy: { name: 'Heavy barrel', d: 'More damage and range, slower aim', dmg: 1.15, range: 1.35, ads: 1.15 } },
  mag: { std: { name: 'Standard mag', d: 'No change' }, ext: { name: 'Extended mag', d: '50% more rounds, slower reload', mag: 1.5, reload: 1.15 }, quick: { name: 'Quick mag', d: '30% faster reload', reload: 0.7 }, fire: { name: 'Incendiary rounds', d: 'Sets zombies on fire, smaller mag', burn: true, mag: 0.8 } },
  grip: { none: { name: 'No grip', d: 'No change' }, vert: { name: 'Vertical grip', d: '25% less recoil', kick: 0.75 }, angled: { name: 'Angled grip', d: 'Aim 25% faster', ads: 0.75 }, laser: { name: 'Laser sight', d: '45% tighter from the hip', spread: 0.55 } },
};
export const PERKS = {
  fleet: { name: 'Fleet Foot', d: 'Move 12% faster and slide further' },
  jugg: { name: 'Juggernaut', d: '50 extra health' },
  hands: { name: 'Fast Hands', d: 'Reload and swap 30% faster' },
  deadeye: { name: 'Deadeye', d: 'Headshots hit 35% harder' },
  jump: { name: 'Jump Jets', d: 'Jump again in mid-air' },
  medic: { name: 'Field Medic', d: 'Squadmates near you heal quickly' },
  supply: { name: 'Quartermaster', d: 'Earn 40% more supply for strikes' },
  bombs: { name: 'Demolitions', d: 'Two extra grenades, 25% wider blasts' },
  pierce: { name: 'Hollow Core', d: 'Rounds punch through two more zombies' },
};
export const PERK_SLOTS = 3;

export const CLASSES = [
  { name: 'Rifleman', gun: 'rifle', guns: ['rifle', 'smg'], speed: 1.0, range: 46, aiRate: 0.16, aiDmg: 9, aiHit: 0.62 },
  { name: 'Breacher', gun: 'shotgun', guns: ['shotgun', 'auto12'], speed: 1.08, range: 20, aiRate: 0.85, aiDmg: 52, aiHit: 0.8 },
  { name: 'Marksman', gun: 'sniper', guns: ['sniper', 'dmr'], speed: 1.0, range: 95, aiRate: 1.9, aiDmg: 120, aiHit: 0.8 },
  { name: 'Gunner', gun: 'lmg', guns: ['lmg', 'minigun'], speed: 0.9, range: 40, aiRate: 0.11, aiDmg: 7, aiHit: 0.5 },
];

// Four to a side (two hold, one pushes, one covers from a roof), then two at City Hall.
export const ROSTER = [
  ['Hayes', 0], ['Okafor', 3], ['Brandt', 1], ['Ghost', 2],
  ['Reyes', 0], ['Kowalski', 3], ['Singh', 1], ['Wren', 2],
  ['Vance', 0], ['Tanaka', 3], ['Dutch', 1], ['Falk', 2],
  ['Mercer', 0], ['Stone', 3], ['Quinn', 1], ['Sato', 2],
  ['Ibarra', 0], ['Novak', 3],
];

// Strikes the player flies personally. ammo is enforced by the simulation.
export const POWERS = {
  cruise: { name: 'Cruise Missile', cost: 110, time: 12, ammo: { cruise: 1 }, d: 'Steer the missile into the horde' },
  a10: { name: 'A-10 Gun Run', cost: 240, time: 26, ammo: { gau: 420, agm: 6 }, d: 'Fly the Warthog: cannon and missiles' },
  gunship: { name: 'AC-130 Gunship', cost: 420, time: 32, ammo: { g25: 500, g40: 36, g105: 6 }, d: 'Man the guns from orbit' },
  drone: { name: GADGETS.drone.name, cost: 0, time: 45, ammo: { dbomb: 4, dram: 1 }, gadget: true }, // flown like a strike, but it comes out of your pack
};
export const STRIKES = Object.keys(POWERS).filter(k => !POWERS[k].gadget);
export const BLASTS = {
  // gear: true means it comes out of someone's pack, so the host counts it. fire and stun are seconds.
  grenade: { r: 7, dmg: 210, gear: true }, thermite: { r: 5, dmg: 60, fire: 8, gear: true }, stun: { r: 10, dmg: 5, stun: 4, gear: true },
  rocket: { r: 8.5, dmg: 460, gear: true }, shell: { r: 5.4, dmg: 190, gear: true }, c4: { r: 9.5, dmg: 520, gear: true }, claymore: { r: 7, dmg: 300, gear: true },
  dbomb: { r: 6, dmg: 220 }, dram: { r: 8, dmg: 460 },
  gau: { r: 3.4, dmg: 110 }, agm: { r: 9.5, dmg: 520 }, cruise: { r: 16, dmg: 950 },
  g25: { r: 2.1, dmg: 60 }, g40: { r: 5.5, dmg: 240 }, g105: { r: 12, dmg: 800 },
  bomber: { r: 4.8, dmg: 130 },
};

export const DIFFICULTY = {
  easy: { name: 'Recruit', hp: 0.8, count: 0.7, dmg: 0.65 },
  normal: { name: 'Veteran', hp: 1, count: 1, dmg: 1 },
  hard: { name: 'Nightmare', hp: 1.25, count: 1.3, dmg: 1.35 },
};
export const MAX_ZOMBIES = 130;
export const MAX_PLAYERS = 6;

// The city is surrounded. Each side has a nest outside, two districts, and then the shared center.
// line: 0 nest, 1 outer district, 2 inner district, 3 center. r and c are the block, row 0 is north.
export const SIDES = [
  { name: 'North', x: 0, z: -1 }, { name: 'East', x: 1, z: 0 }, { name: 'South', x: 0, z: 1 }, { name: 'West', x: -1, z: 0 },
];
export const CENTER = 12;
export const POINTS = [
  { name: 'Crash Site', side: 0, line: 0, r: 0, c: 2, theme: 'crash', pop: 0 },
  { name: 'Rail Yard', side: 0, line: 1, r: 1, c: 4, theme: 'rail', pop: 11000 },
  { name: 'Night Market', side: 0, line: 2, r: 2, c: 3, theme: 'market', pop: 10500 },
  { name: 'Quarantine Lab', side: 1, line: 0, r: 2, c: 6, theme: 'lab', pop: 0 },
  { name: 'Power Station', side: 1, line: 1, r: 4, c: 5, theme: 'power', pop: 11000 },
  { name: 'Hospital', side: 1, line: 2, r: 3, c: 4, theme: 'hospital', pop: 10500 },
  { name: 'Cemetery', side: 2, line: 0, r: 6, c: 4, theme: 'cemetery', pop: 0 },
  { name: 'Broadcast Tower', side: 2, line: 1, r: 5, c: 2, theme: 'tower', pop: 11000 },
  { name: 'Metro Plaza', side: 2, line: 2, r: 4, c: 3, theme: 'plaza', pop: 10500 },
  { name: 'Freeway Tunnel', side: 3, line: 0, r: 4, c: 0, theme: 'tunnel', pop: 0 },
  { name: 'Police HQ', side: 3, line: 1, r: 2, c: 1, theme: 'police', pop: 11000 },
  { name: 'Bus Depot', side: 3, line: 2, r: 3, c: 2, theme: 'depot', pop: 10500 },
  { name: 'City Hall', side: -1, line: 3, r: 3, c: 3, theme: 'hall', pop: 10000 },
];
// The point a side holds at a given depth. Depth 3 is the center for everyone.
export const pointAt = (side, line) => (line >= 3 ? CENTER : side * 3 + line);
export const START_FRONT = 1;
// What matters on a side right now. front 0 means its nest is burned and the side is safe.
export const defOf = (side, front) => (front > 0 ? pointAt(side, front) : -1);
export const pushOf = (side, front) => (front > 0 ? pointAt(side, front - 1) : -1);

// How far the held ground reaches on each side, in blocks from the center, for every front depth.
export const REACH = [4.1, 2.55, 1.55, 0.6];
export const PX = 45, PZ = 42;
export const sideOf = (x, z) => (Math.abs(x) / PX > Math.abs(z) / PZ ? (x > 0 ? 1 : 3) : z > 0 ? 2 : 0);
// Meters inside held ground, negative once infected. The shader in gfx.js does the same sum.
export function held(x, z, reach) {
  const a = Math.abs(x) / PX, b = Math.abs(z) / PZ, t = Math.max(0, Math.min(1, ((a - b) / (a + b + 1e-4) + 0.3) / 0.6)), k = t * t * (3 - 2 * t);
  const R = (z > 0 ? reach[2] : reach[0]) * (1 - k) + (x > 0 ? reach[1] : reach[3]) * k;
  return (R - Math.sqrt(Math.sqrt(a ** 4 + b ** 4))) * 43;
}

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export const DEFAULT_LOADOUT = () => ({
  classes: CLASSES.map((c, i) => ({ gun: c.guns[0], optic: i === 2 ? 'scope' : i === 0 ? 'dot' : 'iron', muzzle: 'none', mag: 'std', grip: 'none' })),
  side: 'pistol', perks: ['fleet', 'hands', 'supply'], gear: { nade: 'frag', heavy: 'rpg', gadget: 'drone' },
});
// Turns whatever came in (an old save, another player's message) into a pack that exists.
export const cleanGear = g => ({ nade: GRENADES[g?.nade] ? g.nade : 'frag', heavy: LAUNCHERS.includes(g?.heavy) ? g.heavy : 'rpg', gadget: GADGETS[g?.gadget] ? g.gadget : 'drone' });
// How many of each thing a pack holds and how fast it refills, by blast name. Both the player and the host count with this.
export function packOf(gear, perks = []) {
  const n = GRENADES[gear.nade], h = WEAPONS[gear.heavy], g = GADGETS[gear.gadget];
  return { [n.blast]: { max: n.max + (perks.includes('bombs') ? 2 : 0), refill: n.refill }, [h.blast]: { max: h.mag + h.spare, refill: h.refill }, [g.blast]: { max: g.max, refill: g.refill } };
}
// Weapon numbers after attachments and perks.
export function resolveGun(id, att = {}, perks = []) {
  const w = { ...WEAPONS[id], id, range: 1 }, has = p => perks.includes(p);
  w.fall = [...w.fall];
  if (w.scope && !(att.optic === 'scope')) { w.scope = false; w.fov = Math.max(w.fov, 45); w.adsSpread = Math.max(w.adsSpread, 0.0012); } // scope removed
  for (const slot of Object.keys(ATTACHMENTS)) {
    const a = ATTACHMENTS[slot][att[slot]]; if (!a) continue;
    if (slot === 'optic' && WEAPONS[id].scope && att.optic === 'scope') continue; // comes with its own glass
    for (const k of ['dmg', 'kick', 'mag', 'reload', 'spread', 'adsSpread', 'ads', 'range']) if (a[k]) w[k] *= a[k];
    if (a.fov) w.fov = Math.min(w.fov, a.fov); if (a.scope) w.scope = true; if (a.quiet) w.quiet = true; if (a.burn) w.burn = true;
  }
  w.mag = Math.round(w.mag); w.fall = w.fall.map(v => v * w.range);
  if (has('hands')) { w.reload *= 0.7; w.swap = 0.25; } if (has('deadeye')) w.head *= 1.35; if (has('pierce')) w.pierce += 2;
  return w;
}
