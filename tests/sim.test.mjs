import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/shared/sim.js';
import { decodeSnapshot } from '../src/shared/protocol.js';
import { POINTS, ROSTER, CENTER, SIDES, REACH, pointAt, held, mulberry32, resolveGun } from '../src/shared/config.js';

const make = (o = {}) => { const ev = []; const s = new Sim({ emit: (to, e) => ev.push([to, e]), rng: mulberry32(3), ...o }); s.ev = ev; return s; };
const run = (s, sec) => { for (let i = 0; i < sec * 20 && !s.over; i++) s.step(); };

test('every point, post and spawn row is reachable on foot', () => {
  const s = make();
  for (const p of s.points) {
    const f = s.nav.field(p.x, p.z);
    for (const q of s.points) { const [x, z] = s.nav.nearestFree(q.x, q.z); assert.notEqual(f[s.nav.idx(x, z)], 65535, `${POINTS[q.id].name} -> ${POINTS[p.id].name}`); }
  }
  for (const o of s.layout.posts) if (o) assert.equal(s.world.overlaps(o.x - 0.35, o.y + 0.05, o.z - 0.35, o.x + 0.35, o.y + 1.8, o.z + 0.35), false, 'rooftop post is clear');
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

test('burning every nest wins, losing City Hall loses', () => {
  let s = make(); for (let i = 0; i < SIDES.length; i++) take(s, pointAt(i, 0), 1);
  s.step(); assert.equal(s.over.how, 'victory');
  s = make(); s.fronts[2] = 3; take(s, CENTER, -1);
  s.step(); assert.equal(s.over.how, 'fallen'); assert.equal(Math.round(s.saved + s.lost), 96000); s.addPlayer('a', 'A'); s.handle('a', { t: 'restart' }); assert.equal(s.over, null);
});

test('strikes cost supply, enforce ammo and kill zombies', () => {
  const s = make(); s.addPlayer('a', 'A'); const p = s.players.get('a'); p.supply = 300;
  s.handle('a', { t: 'power', k: 'a10' }); assert.equal(p.power, null, 'needs a body first');
  s.handle('a', { t: 'poss', id: 0 }); s.handle('a', { t: 'power', k: 'a10' }); assert.equal(p.supply, 60);
  for (let i = 0; i < 8; i++) s.spawnZombie(0, 40 + i * 0.7, -40, false);
  s.handle('a', { t: 'boom', k: 'agm', a: [[43, 0.2, -40]] }); assert.ok(p.kills >= 6, `kills ${p.kills}`); assert.equal(p.power.ammo.agm, 5);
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

test('attachments and perks change the numbers', () => {
  const base = resolveGun('rifle'), g = resolveGun('rifle', { optic: 'scope', muzzle: 'silencer', mag: 'ext', grip: 'laser' }, ['hands', 'deadeye']);
  assert.equal(g.mag, 45); assert.ok(g.scope && g.quiet && g.spread < base.spread && g.head > base.head && g.fov < base.fov);
  assert.equal(resolveGun('sniper', { optic: 'dot' }).scope, false);
});

test('a full unattended match ends and never throws', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const s = make({ difficulty }); s.addPlayer('a', 'A');
    const t0 = performance.now(); let log = '', f = s.fronts.join('');
    for (let i = 0; i < 20 * 60 * 25 && !s.over; i++) { s.step(); if (s.fronts.join('') !== f) { f = s.fronts.join(''); log += ` ${Math.round(s.time)}s:${f}`; } }
    const ms = (performance.now() - t0) / (s.time * 20);
    console.log(difficulty, s.over, log, `${ms.toFixed(2)} ms/tick, zombies ${s.zombies.length}`);
    assert.ok(s.over); assert.ok(ms < 8);
  }
});
