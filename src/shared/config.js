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
export const ZSTATE = { MOVE: 0, ATTACK: 1, IDLE: 2, RISE: 3, SPIT: 4, LEAP: 5, SCREAM: 6 };

// kick = recoil per shot, spread in radians, ads = time to aim (s), fall = damage falloff start/end (m)
export const WEAPONS = {
  rifle: { name: 'VK-4', kind: 'Assault rifle', dmg: 27, rpm: 680, mag: 30, reload: 1.9, spread: 0.018, adsSpread: 0.0035, kick: 0.011, auto: true, pellets: 1, head: 2.4, fov: 55, ads: 0.17, fall: [45, 110], pierce: 1, move: 1 },
  smg: { name: 'Wasp 9', kind: 'SMG', dmg: 19, rpm: 980, mag: 36, reload: 1.5, spread: 0.022, adsSpread: 0.009, kick: 0.007, auto: true, pellets: 1, head: 2.0, fov: 60, ads: 0.12, fall: [18, 55], pierce: 1, move: 1.08 },
  shotgun: { name: 'Breacher 12', kind: 'Pump shotgun', dmg: 19, rpm: 95, mag: 8, reload: 2.4, spread: 0.055, adsSpread: 0.04, kick: 0.045, auto: false, pellets: 10, head: 1.6, fov: 62, ads: 0.17, fall: [10, 32], pierce: 2, move: 1.04 },
  auto12: { name: 'Mauler', kind: 'Auto shotgun', dmg: 12, rpm: 260, mag: 12, reload: 3.0, spread: 0.07, adsSpread: 0.055, kick: 0.028, auto: true, pellets: 9, head: 1.5, fov: 62, ads: 0.2, fall: [8, 26], pierce: 2, move: 0.98 },
  sniper: { name: 'Longbow .50', kind: 'Bolt sniper', dmg: 230, rpm: 52, mag: 6, reload: 2.7, spread: 0.05, adsSpread: 0.0002, kick: 0.05, auto: false, pellets: 1, head: 2.5, fov: 18, ads: 0.24, fall: [200, 400], pierce: 5, move: 0.95, scope: true },
  dmr: { name: 'Kestrel', kind: 'Marksman rifle', dmg: 72, rpm: 270, mag: 16, reload: 2.1, spread: 0.03, adsSpread: 0.001, kick: 0.024, auto: false, pellets: 1, head: 2.6, fov: 30, ads: 0.19, fall: [90, 220], pierce: 3, move: 1, scope: true },
  lmg: { name: 'Hailstorm', kind: 'Light machine gun', dmg: 24, rpm: 820, mag: 90, reload: 3.9, spread: 0.032, adsSpread: 0.011, kick: 0.009, auto: true, pellets: 1, head: 2.0, fov: 60, ads: 0.28, fall: [40, 100], pierce: 2, move: 0.9 },
  minigun: { name: 'Meatgrinder', kind: 'Rotary cannon', dmg: 17, rpm: 1500, mag: 180, reload: 5.2, spread: 0.045, adsSpread: 0.024, kick: 0.005, auto: true, pellets: 1, head: 1.7, fov: 66, ads: 0.35, fall: [30, 85], pierce: 2, move: 0.8, spin: 0.45 },
  pistol: { name: 'M9', kind: 'Sidearm', dmg: 38, rpm: 380, mag: 15, reload: 1.2, spread: 0.012, adsSpread: 0.004, kick: 0.017, auto: false, pellets: 1, head: 2.4, fov: 62, ads: 0.1, fall: [25, 70], pierce: 1, move: 1.08 },
  revolver: { name: 'Judge', kind: 'Heavy revolver', dmg: 95, rpm: 150, mag: 6, reload: 2.2, spread: 0.016, adsSpread: 0.003, kick: 0.045, auto: false, pellets: 1, head: 2.6, fov: 60, ads: 0.13, fall: [35, 90], pierce: 2, move: 1.06 },
};
export const WEAPON_IDS = Object.keys(WEAPONS);
export const SIDEARMS = ['pistol', 'revolver'];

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
  bombs: { name: 'Demolitions', d: 'Two extra grenades, bigger blast' },
  pierce: { name: 'Hollow Core', d: 'Rounds punch through two more zombies' },
};
export const PERK_SLOTS = 3;

export const CLASSES = [
  { name: 'Rifleman', gun: 'rifle', guns: ['rifle', 'smg'], speed: 1.0, range: 46, aiRate: 0.16, aiDmg: 9, aiHit: 0.62 },
  { name: 'Breacher', gun: 'shotgun', guns: ['shotgun', 'auto12'], speed: 1.08, range: 20, aiRate: 0.85, aiDmg: 52, aiHit: 0.8 },
  { name: 'Marksman', gun: 'sniper', guns: ['sniper', 'dmr'], speed: 1.0, range: 95, aiRate: 1.9, aiDmg: 120, aiHit: 0.8 },
  { name: 'Gunner', gun: 'lmg', guns: ['lmg', 'minigun'], speed: 0.9, range: 40, aiRate: 0.11, aiDmg: 7, aiHit: 0.5 },
];

export const ROSTER = [
  ['Hayes', 0], ['Okafor', 3], ['Brandt', 1],
  ['Reyes', 0], ['Kowalski', 3], ['Singh', 1],
  ['Mercer', 0], ['Dutch', 1],
  ['Vance', 0], ['Tanaka', 3],
  ['Ghost', 2], ['Wren', 2],
  ['Ibarra', 0], ['Stone', 3],
];

// Strikes the player flies personally. ammo is enforced by the simulation.
export const POWERS = {
  cruise: { name: 'Cruise Missile', cost: 110, time: 12, ammo: { cruise: 1 }, d: 'Steer the missile into the horde' },
  a10: { name: 'A-10 Gun Run', cost: 240, time: 26, ammo: { gau: 420, agm: 6 }, d: 'Fly the Warthog: cannon and missiles' },
  gunship: { name: 'AC-130 Gunship', cost: 420, time: 32, ammo: { g25: 500, g40: 36, g105: 6 }, d: 'Man the guns from orbit' },
};
export const BLASTS = {
  grenade: { r: 7, dmg: 210 }, grenadeXL: { r: 9, dmg: 260 },
  gau: { r: 3.4, dmg: 110 }, agm: { r: 9.5, dmg: 520 }, cruise: { r: 16, dmg: 950 },
  g25: { r: 2.1, dmg: 60 }, g40: { r: 5.5, dmg: 240 }, g105: { r: 12, dmg: 800 },
  bomber: { r: 4.8, dmg: 130 },
};
export const GRENADE = { fuse: 1.7, recharge: 14, max: 2 };

export const DIFFICULTY = {
  easy: { name: 'Recruit', hp: 0.8, count: 0.7, dmg: 0.65 },
  normal: { name: 'Veteran', hp: 1, count: 1, dmg: 1 },
  hard: { name: 'Nightmare', hp: 1.25, count: 1.3, dmg: 1.35 },
};
export const MAX_ZOMBIES = 120;
export const MAX_PLAYERS = 6;

// The city is five lines deep. Line 0 is the hive, line 4 is the last stand.
export const LINES = [
  { name: 'The Hive', pop: 6000 },
  { name: 'Industrial', pop: 12000 },
  { name: 'Downtown', pop: 30000 },
  { name: 'Midtown', pop: 32000 },
  { name: 'Civic Center', pop: 34000 },
];
export const POINTS = [
  { name: 'Ground Zero', line: 0, col: 1, theme: 'crash' },
  { name: 'Quarantine Lab', line: 0, col: 3, theme: 'lab' },
  { name: 'Rail Yard', line: 1, col: 0, theme: 'rail' },
  { name: 'Power Station', line: 1, col: 2, theme: 'power' },
  { name: 'Metro Plaza', line: 2, col: 1, theme: 'plaza' },
  { name: 'Night Market', line: 2, col: 3, theme: 'market' },
  { name: 'Hospital', line: 3, col: 0, theme: 'hospital' },
  { name: 'Police HQ', line: 3, col: 2, theme: 'police' },
  { name: 'City Hall', line: 4, col: 1, theme: 'hall' },
  { name: 'Broadcast Tower', line: 4, col: 3, theme: 'tower' },
];
export const START_FRONT = 2;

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
  side: 'pistol', perks: ['fleet', 'hands', 'supply'],
});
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
