import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/shared/sim.js';
import { decodeSnapshot } from '../src/shared/protocol.js';
import { POINTS, ROSTER, mulberry32, resolveGun } from '../src/shared/config.js';

const make = (o = {}) => { const ev = []; const s = new Sim({ emit: (to, e) => ev.push([to, e]), rng: mulberry32(3), ...o }); s.ev = ev; return s; };
const run = (s, sec) => { for (let i = 0; i < sec * 20 && !s.over; i++) s.step(); };

test('every point, post and spawn row is reachable on foot', () => {
  const s = make();
  for (const p of s.points) {
    const f = s.nav.field(p.x, p.z);
    for (const q of s.points) { const [x, z] = s.nav.nearestFree(q.x, q.z); assert.notEqual(f[s.nav.idx(x, z)], 65535, `${POINTS[q.id].name} -> ${POINTS[p.id].name}`); }
  }
  for (const o of s.layout.posts) assert.equal(s.world.overlaps(o.x - 0.35, o.y + 0.05, o.z - 0.35, o.x + 0.35, o.y + 1.8, o.z + 0.35), false, 'rooftop post is clear');
});

test('snapshot round trips', () => {
  const s = make(); s.addPlayer('a', 'A'); run(s, 20);
  const d = decodeSnapshot(s.snapshot());
  assert.equal(d.zombies.length, s.zombies.length); assert.ok(d.zombies.length > 10);
  assert.equal(d.soldiers.length, ROSTER.length); assert.equal(d.front, s.front);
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

test('losing a district moves the front back, taking one moves it forward', () => {
  const s = make(); s.addPlayer('a', 'A');
  for (const p of s.linePoints(2)) { p.prog = -100; p.owner = -1; }
  s.step(); assert.equal(s.front, 3); assert.ok(s.lost > 20000);
  assert.ok(s.soldiers[0].post.pt === s.linePoints(3)[0].id);
  for (const p of s.linePoints(2)) { p.prog = 100; p.owner = 1; }
  s.step(); assert.equal(s.front, 2);
});

test('the hive falling wins, the civic center falling loses', () => {
  let s = make(); s.front = 1; for (const p of s.linePoints(1)) { p.prog = 100; p.owner = 1; } for (const p of s.linePoints(0)) { p.prog = 100; p.owner = 1; }
  s.step(); assert.equal(s.over.how, 'victory');
  s = make(); s.front = 4; for (const p of s.linePoints(4)) { p.prog = -100; p.owner = -1; }
  s.step(); assert.equal(s.over.how, 'fallen'); s.addPlayer('a', 'A'); s.handle('a', { t: 'restart' }); assert.equal(s.over, null);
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
  const post = s.layout.posts[4], [gx, gz] = s.nav.nearestFree(post.x - 12, post.z, 20);
  s.zombies = []; const k = s.spawnZombie(5, gx, gz, false); k.think = 9; k.cd = 0; k.tgt = s.soldiers[10]; let top = 0;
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
    const t0 = performance.now(); let log = '', f = s.front;
    for (let i = 0; i < 20 * 60 * 25 && !s.over; i++) { s.step(); if (s.front !== f) { f = s.front; log += ` ${Math.round(s.time)}s:front${f}`; } }
    const ms = (performance.now() - t0) / (s.time * 20);
    console.log(difficulty, s.over, log, `${ms.toFixed(2)} ms/tick, zombies ${s.zombies.length}`);
    assert.ok(s.over); assert.ok(ms < 8);
  }
});
