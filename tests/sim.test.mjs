import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/shared/sim.js';
import { decodeSnapshot } from '../src/shared/protocol.js';
import { MAPS, MAP_IDS, PLACES, cleanMap } from '../src/shared/maps.js';
import { buildLayout } from '../src/shared/layout.js';
import { POINTS, ROSTER, RESERVES, REINFORCE, MATCH_BREAK, CENTER, SIDES, REACH, pointAt, held, mulberry32, resolveGun, cleanGear, packOf, ZSTATE } from '../src/shared/config.js';

const make = (o = {}) => { const ev = []; const s = new Sim({ emit: (to, e) => ev.push([to, e]), rng: mulberry32(3), ...o }); s.ev = ev; return s; };
const run = (s, sec) => { for (let i = 0; i < sec * 20 && !s.over; i++) s.step(); };

for (const id of MAP_IDS) test(`${MAPS[id].name}: every point, post and spawn row is reachable on foot`, () => {
  for (const seed of [1, 7, 42, 1234567]) {
    const s = make({ map: { id, seed } }), at = `${id} ${seed}`;
    for (const p of s.points) {
      const f = s.nav.field(p.x, p.z);
      for (const q of s.points) { const [x, z] = s.nav.nearestFree(q.x, q.z); assert.notEqual(f[s.nav.idx(x, z)], 65535, `${at}: ${s.layout.points[q.id].name} -> ${s.layout.points[p.id].name}`); }
    }
    for (const o of s.layout.posts) if (o) assert.equal(s.world.overlaps(o.x - 0.35, o.y + 0.05, o.z - 0.35, o.x + 0.35, o.y + 1.8, o.z + 0.35), false, `${at}: rooftop post is clear`);
    assert.equal(new Set(s.layout.points.map(p => p.name)).size, POINTS.length, `${at}: no two places share a name`);
  }
});

test('the same map comes out the same for everyone, and a new seed moves the places', () => {
  const say = m => JSON.stringify(buildLayout(m)); assert.equal(say({ id: 'miami', seed: 9 }), say({ id: 'miami', seed: 9 }));
  const names = seed => buildLayout({ id: 'miami', seed }).points.map(p => p.name).join(); assert.ok(new Set([1, 2, 3, 4, 5].map(names)).size > 2);
  assert.ok(MAPS[cleanMap({ id: 'atlantis', seed: 'x' }).id]); assert.ok(Object.keys(PLACES).length > 12);
});

test('every city is played once before any comes back, and never twice in a row', () => {
  let last = null; const s = make({ map: { id: 'vegas', seed: 3 } }), seen = ['vegas'];
  for (let i = 0; i < 14; i++) { s.finish('fallen'); const { next } = s.over; s.advance(); assert.deepEqual(s.map, next, 'the city it promised'); seen.push(s.map.id); assert.notEqual(s.map.id, last); last = s.map.id; }
  assert.equal(new Set(seen.slice(0, MAP_IDS.length)).size, MAP_IDS.length, seen.join());
});

test('snapshot round trips', () => {
  const s = make(); s.addPlayer('a', 'A'); run(s, 20);
  const d = decodeSnapshot(s.snapshot());
  assert.equal(d.zombies.length, s.zombies.length); assert.ok(d.zombies.length > 10);
  assert.equal(d.soldiers.length, ROSTER.length); assert.deepEqual(d.fronts, s.fronts); s.fronts = [0, 3, 2, 1]; assert.deepEqual(decodeSnapshot(s.snapshot()).fronts, [0, 3, 2, 1]);
  assert.ok(Math.abs(d.zombies[0].x - s.zombies[0].x) < 0.02);
  assert.ok(s.snapshot().byteLength < 2200);
});

test('possess, release, and two players cannot take one soldier', () => {
  const s = make(); s.addPlayer('a', 'A'); s.addPlayer('b', 'B');
  s.handle('a', { t: 'poss', id: 0 }); assert.equal(s.soldiers[0].ctrl, 'a');
  s.handle('b', { t: 'poss', id: 0 }); assert.equal(s.soldiers[0].ctrl, 'a'); assert.ok(s.ev.some(([to, e]) => to === 'b' && e.t === 'possNo'));
  s.handle('a', { t: 'poss', id: 5 }); assert.equal(s.soldiers[0].ctrl, null); assert.equal(s.soldiers[5].ctrl, 'a');
  s.removePlayer('a'); assert.equal(s.soldiers[5].ctrl, null);
});

const take = (s, id, owner) => { s.points[id].owner = owner; s.points[id].prog = owner * 100; };

test('each side falls back and pushes out on its own', () => {
  const s = make(); s.addPlayer('a', 'A'); const rail = pointAt(0, 1), market = pointAt(0, 2);
  take(s, rail, -1); s.step(); assert.deepEqual(s.fronts, [2, 1, 1, 1]); assert.ok(s.lost > 10000);
  assert.equal(s.soldiers[0].post.pt, market); assert.equal(s.soldiers[4].post.pt, pointAt(1, 1), 'the east squad stays put');
  take(s, rail, 1); s.step(); assert.deepEqual(s.fronts, [1, 1, 1, 1]);
  take(s, pointAt(0, 0), 1); s.step(); assert.equal(s.fronts[0], 0, 'nest burned'); assert.equal(s.over, null);
  s.zombies = []; for (let i = 0; i < 20 * 25; i++) s.step(); assert.ok(s.zombies.length > 10 && s.zombies.every(z => z.side !== 0), 'nobody comes from a burned nest');
  assert.notEqual(s.soldiers[0].post.pt, pointAt(0, 1), 'the spare squad helps another side');
});

test('zombies come from every side and only spawn in infected ground', () => {
  const s = make(); s.wave = 8; s.surgeT = 0; const seen = new Set(); let bad = 0; const spawn = s.spawnZombie.bind(s); s.spawnZombie = (t, x, z, r) => { if (held(x, z, s.fronts.map(f => REACH[f])) > 0) bad++; const q = spawn(t, x, z, r); seen.add(q.side); return q; };
  run(s, 15); assert.equal(seen.size, 4); assert.equal(bad, 0);
});

test('burning every nest wins, losing the center loses', () => {
  let s = make(); for (let i = 0; i < SIDES.length; i++) take(s, pointAt(i, 0), 1);
  s.step(); assert.equal(s.over.how, 'victory');
  s = make(); s.fronts[2] = 3; take(s, CENTER, -1);
  s.step(); assert.equal(s.over.how, 'fallen'); assert.equal(Math.round(s.saved + s.lost), 96000); assert.ok(!s.over.won);
});

test('a finished match shows the result, then takes everyone to the next city', () => {
  const s = make({ map: { id: 'london', seed: 2 } }); s.addPlayer('a', 'A'); s.handle('a', { t: 'poss', id: 0 }); s.spawnZombie(0, 0, 0, false); s.finish('victory'); const { next } = s.over; assert.notEqual(next.id, 'london');
  for (let i = 0; i < 20 * (MATCH_BREAK - 2); i++) s.step(); assert.equal(s.map.id, 'london', 'time to read the score'); for (let i = 0; i < 60; i++) s.step();
  assert.deepEqual(s.map, next); assert.equal(s.over, null); assert.equal(s.match, 2); assert.equal(s.zombies.length, 0); assert.deepEqual(s.fronts, [1, 1, 1, 1]); assert.ok(s.ev.some(([to, e]) => to === null && e.t === 'map' && e.map.id === next.id));
  assert.equal(s.soldiers.length, ROSTER.length); assert.ok(s.soldiers.every(q => q.ctrl == null), 'everyone picks a new soldier'); assert.equal(s.layout.city, MAPS[next.id]);
  s.finish('fallen'); s.handle('a', { t: 'next' }); assert.equal(s.match, 3, 'or go right away'); s.handle('a', { t: 'next' }); assert.equal(s.match, 3, 'but only once it is over');
  s.addPlayer('b', 'B'); const w = s.ev.findLast(([to, e]) => to === 'b' && e.t === 'welcome')[1]; assert.deepEqual(w.map, s.map, 'a late friend gets the same city');
});

test('taking a base lands operators, and losing it again stops them coming back', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const s = make({ difficulty }); s.spawner = () => {}; const n = s.soldiers.length; take(s, pointAt(0, 0), 1); s.step(); assert.equal(s.soldiers.length, n + REINFORCE[difficulty].nest);
  }
  const s = make(); s.spawner = () => {}; const rail = pointAt(1, 1); take(s, rail, -1); s.step(); assert.equal(s.soldiers.length, ROSTER.length, 'nobody comes for a loss'); take(s, rail, 1); s.step();
  const help = s.ev.filter(([, e]) => e.t === 'help'); assert.equal(help.length, 1); assert.equal(help[0][1].at, rail); const o = s.soldiers[help[0][1].ids[0]]; assert.ok(Math.hypot(o.x - s.points[rail].x, o.z - s.points[rail].z) < 10, 'they land on the base'); assert.equal(o.name ?? RESERVES[0][0], RESERVES[0][0]);
  s.addPlayer('a', 'A'); s.handle('a', { t: 'poss', id: o.id }); assert.equal(o.ctrl, 'a', 'you can switch to them'); s.handle('a', { t: 'poss', id: 0 }); assert.equal(decodeSnapshot(s.snapshot()).soldiers.length, s.soldiers.length);
  take(s, rail, -1); s.step(); s.damageSoldier(o, 9999, 0, 0); assert.ok(o.dead); for (let i = 0; i < 20 * 60; i++) { s.zombies = []; s.step(); } assert.ok(o.dead, 'their base is gone');
  for (let i = 0; i < 40; i++) { take(s, rail, 1); s.step(); take(s, rail, -1); s.step(); } assert.ok(s.soldiers.length <= ROSTER.length + RESERVES.length); s.snapshot();
});

test('strikes cost supply, enforce ammo and kill zombies', () => {
  const s = make(); s.addPlayer('a', 'A'); const p = s.players.get('a'); p.supply = 300;
  s.handle('a', { t: 'power', k: 'f35' }); assert.equal(p.power, null, 'needs a body first');
  s.handle('a', { t: 'poss', id: 0 }); s.handle('a', { t: 'power', k: 'f35' }); assert.equal(p.supply, 60);
  for (let i = 0; i < 8; i++) s.spawnZombie(0, 40 + i * 0.7, -40, false);
  s.handle('a', { t: 'boom', k: 'jdam', a: [[43, 0.2, -40]] }); assert.ok(p.kills >= 6, `kills ${p.kills}`); assert.equal(p.power.ammo.jdam, 7);
  s.handle('a', { t: 'boom', k: 'g105', a: [[43, 0, -40]] }); assert.ok(!s.ev.some(([, e]) => e.k === 'g105'), 'wrong ammo ignored');
  run(s, 40); assert.equal(p.power, null);
});

test('zombies mutate, stalkers reach rooftops, bombers burst', () => {
  const s = make(); s.wave = 4; const z = s.spawnZombie(0, 0, 0, false); s.mutate(z); assert.ok(z.type !== 0 && z.evo);
  const post = s.layout.posts[1], [gx, gz] = s.nav.nearestFree(post.x - 12, post.z, 20);
  s.zombies = []; const k = s.spawnZombie(5, gx, gz, false); k.think = 9; k.cd = 0; k.tgt = s.soldiers[3]; let top = 0;
  for (let i = 0; i < 40; i++) { s.stepZombie(k, 0.05); top = Math.max(top, k.y); } assert.ok(top >= 10, `climbed to ${top}`);
  const b = s.spawnZombie(4, 60, -60, false), w = s.spawnZombie(0, 61, -60, false); s.damageZombie(b, 999, {}); s.time += 1; const due = s.timers; s.timers = []; due.forEach(t => t.fn()); assert.ok(w.dead);
});

// A player in a soldier on a quiet street, with nothing else spawning.
const field = (gear, perks = []) => { const s = make(); s.spawner = () => {}; s.addPlayer('a', 'A'); s.handle('a', { t: 'load', perks, gear }); s.handle('a', { t: 'poss', id: 0 }); const m = s.soldiers[0]; s.soldiers.forEach((o, i) => { if (i) o.dead = true, o.respawnAt = 1e9; }); s.p = s.players.get('a'); s.me = m; s.live = (f = 0) => s.handle('a', { t: 'st', id: 0, x: m.x, y: m.y, z: m.z, w: 0, p: 0, f, g: 0 }); s.live(); return s; };
const booms = (s, k) => s.ev.filter(([, e]) => e.t === 'boom' && e.k === k).length;

test('nothing hunts or hurts a soldier whose player is flying', () => {
  const s = field({ gadget: 'drone' }), m = s.me, z = s.spawnZombie(1, m.x + 5, m.z, false); z.think = 0; for (let i = 0; i < 20; i++) s.step(); assert.equal(z.tgt, m, 'hunted on foot'); m.hp = m.maxhp;
  s.handle('a', { t: 'power', k: 'drone' }); assert.equal(s.p.power.k, 'drone'); assert.equal(s.p.supply, 120, 'the drone is free'); for (let i = 0; i < 20 * 20; i++) { s.live(64); s.step(); } // stands right next to them for 20 seconds
  assert.equal(m.hp, m.maxhp); assert.notEqual(z.tgt, m); s.damageSoldier(m, 50, 0, 0); assert.equal(m.hp, m.maxhp);
  s.handle('a', { t: 'boom', k: 'dbomb', a: [[z.x, z.y, z.z]] }); assert.equal(s.p.power.ammo.dbomb, 3); assert.ok(z.dead);
  s.handle('a', { t: 'powerEnd' }); s.live(); s.damageSoldier(m, 50, 0, 0); assert.ok(m.hp < m.maxhp, 'back on your feet, back in danger');
});

test('gear runs out, refills, and only what you packed works', () => {
  const s = field({ nade: 'frag', heavy: 'rpg', gadget: 'c4' }), at = [[s.me.x + 60, 0, s.me.z]]; for (let i = 0; i < 9; i++) s.handle('a', { t: 'boom', k: 'grenade', a: at }); assert.equal(booms(s, 'grenade'), 3, 'two, and one spare for lag');
  s.handle('a', { t: 'boom', k: 'stun', a: at }); s.handle('a', { t: 'boom', k: 'c4', a: at }); assert.equal(booms(s, 'stun') + booms(s, 'c4'), 0); s.time += 14; s.handle('a', { t: 'boom', k: 'grenade', a: at }); s.handle('a', { t: 'boom', k: 'grenade', a: at }); assert.equal(booms(s, 'grenade'), 4);
  for (let i = 0; i < 9; i++) s.handle('a', { t: 'boom', k: 'rocket', a: at }); assert.equal(booms(s, 'rocket'), 4); s.handle('a', { t: 'power', k: 'drone' }); assert.equal(s.p.power, null);
  assert.deepEqual(cleanGear({ nade: 'nuke', heavy: 'rifle' }), { nade: 'frag', heavy: 'rpg', gadget: 'drone' }); assert.equal(packOf(cleanGear(), ['bombs']).grenade.max, 4);
});

test('C4 waits for the signal, claymores go off by themselves', () => {
  let s = field({ gadget: 'c4' }), m = s.me; for (const d of [6, 7]) s.handle('a', { t: 'place', k: 'c4', a: [m.x + d, 0, m.z], n: [0, 1, 0], w: 0 }); assert.equal(s.charges.length, 2);
  let z = s.spawnZombie(0, m.x + 6, m.z, false); s.step(); assert.ok(!z.dead); s.handle('a', { t: 'det' }); for (let i = 0; i < 10; i++) s.step(); assert.ok(z.dead); assert.equal(s.charges.length, 0); assert.equal(booms(s, 'c4'), 2);
  s.handle('a', { t: 'place', k: 'c4', a: [m.x + 90, 0, m.z], n: [0, 1, 0], w: 0 }); s.handle('a', { t: 'place', k: 'c4', a: ['x', 0, 0], n: [0, 1, 0], w: 0 }); assert.equal(s.charges.length, 0, 'too far, or nonsense');
  s = field({ gadget: 'claymore' }); m = s.me; s.handle('a', { t: 'place', k: 'claymore', a: [m.x, 0, m.z], n: [0, 1, 0], w: 0 }); s.time += 2; // faces north, -z
  z = s.spawnZombie(2, m.x, m.z + 3, false); s.stepGear(); assert.equal(s.charges.length, 1, 'nothing behind it sets it off'); z.z = m.z - 3; s.stepGear(); assert.equal(s.charges.length, 0); assert.ok(z.hp < z.maxhp);
  s.handle('a', { t: 'place', k: 'claymore', a: [m.x, 0, m.z], n: [0, 1, 0], w: 0 }); s.addPlayer('b', 'B'); assert.ok(s.ev.some(([to, e]) => to === 'b' && e.t === 'place'), 'a late friend sees it'); s.removePlayer('a'); assert.equal(s.charges.length, 0);
});

test('stun freezes a crowd and thermite keeps burning', () => {
  const s = field({ nade: 'stun' }), x = s.me.x + 30, z = s.spawnZombie(1, x, s.me.z, false), b = s.spawnZombie(2, x + 2, s.me.z, false); s.handle('a', { t: 'boom', k: 'stun', a: [[x, 0, s.me.z]] }); assert.equal(z.state, ZSTATE.STUN);
  const at = [z.x, z.z]; for (let i = 0; i < 20 * 2.6; i++) s.stepZombie(z, 0.05), s.stepZombie(b, 0.05); assert.deepEqual([z.x, z.z], at); assert.notEqual(b.state, ZSTATE.STUN, 'brutes shake it off sooner'); for (let i = 0; i < 60; i++) s.stepZombie(z, 0.05); assert.notEqual(z.state, ZSTATE.STUN); assert.equal(decodeSnapshot(s.snapshot()).zombies.length, 2);
  const f = field({ nade: 'fire' }), w = f.spawnZombie(2, f.me.x + 30, f.me.z, false); f.handle('a', { t: 'boom', k: 'thermite', a: [[w.x, 0, w.z]] }); const hp = w.hp; w.state = ZSTATE.STUN; w.st = 9; for (let i = 0; i < 40; i++) f.step(); assert.ok(w.hp < hp - 30, 'still burning two seconds later'); f.time += 9; f.stepGear(); assert.equal(f.fires.length, 0);
});

test('attachments and perks change the numbers', () => {
  const base = resolveGun('rifle'), g = resolveGun('rifle', { optic: 'scope', muzzle: 'silencer', mag: 'ext', grip: 'laser' }, ['hands', 'deadeye']);
  assert.equal(g.mag, 45); assert.ok(g.scope && g.quiet && g.spread < base.spread && g.head > base.head && g.fov < base.fov);
  assert.equal(resolveGun('sniper', { optic: 'dot' }).scope, false);
});

test('a full unattended match ends and never throws', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const s = make({ difficulty }); s.addPlayer('a', 'A');
    const t0 = performance.now(); let log = '', f = s.fronts.join('');
    for (let i = 0; i < 20 * 60 * 25 && !s.over; i++) { s.step(); if (s.fronts.join('') !== f) { f = s.fronts.join(''); log += ` ${Math.round(s.time)}s:${f}`; } } const { how, nests } = s.over;
    const ms = (performance.now() - t0) / (s.time * 20);
    console.log(difficulty, how, `${nests} nests`, log, `${ms.toFixed(2)} ms/tick, zombies ${s.zombies.length}`);
    assert.ok(s.over); assert.ok(ms < 8);
  }
});
