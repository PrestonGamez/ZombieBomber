// Authoritative game simulation. Runs in a Web Worker on the host's machine; solo play uses the same path.
import {
  TICK, POINT_RADIUS, PLAYER_HP, SOLDIER_HP, ZTYPES, ZSTATE, CLASSES, ROSTER, POWERS, BLASTS, MUTATIONS, PERKS, PERK_SLOTS, DIFFICULTY, REINFORCE, RESERVES, MAX_ZOMBIES, MAX_PLAYERS, EVAC_RATE, MATCH_BREAK, AWAY, NEST_BURN,
  SIDES, POINTS, CENTER, START_FRONT, REACH, pointAt, defOf, pushOf, sideOf, held, WEAPON_IDS, GADGETS, DEFAULT_LOADOUT, cleanGear, packOf, clamp, angDiff,
} from './config.js';
import { cleanMap, newDeck } from './maps.js';
import { buildLayout, groundH, PX, PZ, BOUND_X, BOUND_Z } from './layout.js';
import { CollisionWorld } from './physics.js';
import { Nav } from './nav.js';
import { encodeSnapshot, FLAG } from './protocol.js';

const D = [0, 0], LX = BOUND_X - 1, LZ = BOUND_Z - 1;

export class Sim {
  // emit(playerId | null, event): null means everyone.
  constructor({ emit, difficulty = 'normal', rng = Math.random, wave = 0, map }) {
    this.emit = emit; this.rng = rng;
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.normal; this.help = REINFORCE[difficulty] || REINFORCE.normal;
    this.players = new Map(); this.match = 1; this.wins = 0;
    this.load(cleanMap(map)); this.deck = newDeck(rng).filter(k => k !== this.map.id); this.wave = wave;
  }
  // Puts everyone in a new city, with a fresh match.
  load(map) {
    this.map = map; this.layout = buildLayout(map);
    this.world = new CollisionWorld(this.layout.colliders);
    this.nav = new Nav(this.layout.colliders);
    this.reset();
  }
  // On to the next city in the deck, for everybody.
  advance() { const next = this.over?.next || this.deal(); this.match++; this.load(next); this.emit(null, { t: 'map', map: next, n: this.match }); this.sendMeta(); }
  // Every city gets a turn before any comes back, and never the same one twice in a row.
  deal() { if (!this.deck.length) { this.deck = newDeck(this.rng); if (this.deck.at(-1) === this.map.id) this.deck.unshift(this.deck.pop()); } return { id: this.deck.pop(), seed: 1 + (this.rng() * 1e9 | 0) }; }

  reset() {
    this.time = 0; this.fronts = SIDES.map(() => START_FRONT); this.over = null;
    this.points = POINTS.map((p, i) => ({ id: i, line: p.line, x: this.layout.points[i].x, z: this.layout.points[i].z, side: p.side, owner: p.line >= START_FRONT ? 1 : -1, prog: p.line >= START_FRONT ? 100 : -100, humans: 0, zombies: 0 }));
    this.pop = POINTS.map(p => p.pop);
    this.saved = 0; this.lost = 0;
    this.zombies = []; this.zid = 1; this.byId = new Map();
    this.spawnAcc = 0; this.wave = 0; this.surge = false; this.surgeT = 24; this.grace = SIDES.map(() => 0); this.metaT = 0; this.focus = [0];
    this.timers = []; this.mutCd = 0; this.fires = []; this.charges = []; this.chargeId = 1;
    this.soldiers = ROSTER.map((r, id) => this.recruit(r, id));
    this.assignPosts();
    for (const s of this.soldiers) this.placeAt(s, s.post.x, s.post.y, s.post.z);
    for (const p of this.players.values()) { p.soldier = null; p.supply = 120; p.kills = 0; p.deaths = 0; p.caps = 0; p.power = null; p.bag = {}; }
  }

  recruit([name, cls], id) { return { id, name, cls, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hp: SOLDIER_HP, maxhp: SOLDIER_HP, dead: false, respawnAt: 0, ctrl: null, ctrlIdx: 0, flags: 0, weapon: 0, post: null, tgt: null, face: 0, look: 0, fireT: 0, lastHurt: -99, vy: 0, busyUntil: 0, base: null, out: false }; }

  // ---- players -------------------------------------------------------------------------------
  addPlayer(id, name) {
    if (this.players.size >= MAX_PLAYERS && !this.players.has(id)) return false;
    const used = new Set([...this.players.values()].map(p => p.idx));
    let idx = 0; while (used.has(idx)) idx++;
    this.players.set(id, { id, idx, name: String(name || 'Survivor').slice(0, 16), soldier: null, supply: 120, kills: 0, deaths: 0, caps: 0, perks: [], gear: DEFAULT_LOADOUT().gear, bag: {}, power: null });
    this.emit(id, { t: 'welcome', idx, map: this.map, n: this.match, over: this.over && { ...this.over, wait: Math.ceil(this.breakT) } }); for (const c of this.charges) this.emit(id, this.chargeMsg(c));
    this.sendMeta();
    return true;
  }
  removePlayer(id) {
    const p = this.players.get(id); if (!p) return;
    this.release(p); this.players.delete(id); for (const c of this.charges.filter(q => q.p === id)) this.lift(c); this.sendMeta();
  }
  release(p) {
    if (!p.soldier) return;
    const s = p.soldier; s.ctrl = null; s.flags = 0; s.busyUntil = 0;
    s.hp = Math.max(1, s.hp / s.maxhp * SOLDIER_HP); s.maxhp = SOLDIER_HP; s.weapon = WEAPON_IDS.indexOf(CLASSES[s.cls].gun);
    p.soldier = null;
  }

  handle(id, m) {
    const p = this.players.get(id); if (!p || !m) return;
    const s = p.soldier, num = Number.isFinite;
    switch (m.t) {
      case 'poss': {
        const n = this.soldiers[m.id];
        if (!n || n.dead || (n.ctrl != null && n.ctrl !== id) || this.over) { this.emit(id, { t: 'possNo', id: m.id }); return; }
        if (n !== s) this.release(p);
        p.soldier = n; n.ctrl = id; n.ctrlIdx = p.idx; const max = PLAYER_HP + (p.perks.includes('jugg') ? 50 : 0); n.hp = n.hp / n.maxhp * max; n.maxhp = max; n.tgt = null;
        n.busyUntil = this.time + 6; // safe while the camera flies over
        this.emit(id, { t: 'poss', id: n.id, x: n.x, y: n.y, z: n.z, yaw: n.yaw });
        break;
      }
      case 'st':
        if (!s || s.id !== m.id || ![m.x, m.y, m.z, m.w, m.p].every(num)) return;
        s.x = clamp(m.x, -LX, LX); s.y = clamp(m.y, 0, 80); s.z = clamp(m.z, -LZ, LZ); s.yaw = m.w; s.pitch = clamp(m.p, -1.55, 1.55); s.flags = m.f | 0; s.weapon = clamp(m.g | 0, 0, WEAPON_IDS.length - 1);
        if (!(s.flags & FLAG.BUSY) && !p.power) s.busyUntil = 0;
        break;
      case 'hit':
        if (!Array.isArray(m.h)) return;
        for (const [zid, dmg, head, dx, dz] of m.h.slice(0, 24)) { const q = this.byId.get(zid); if (q && m.burn) { q.burnT = 3; q.burnBy = id; } const z = this.byId.get(zid); if (z && num(dmg)) this.damageZombie(z, clamp(dmg, 0, 700), { pid: id, head: !!head, dx: dx || 0, dz: dz || 0, w: m.w }); }
        break;
      case 'shot': this.emit(null, { t: 'shot', p: id, s: s ? s.id : -1, w: m.w, e: m.e }); break;
      case 'throw': this.emit(null, { t: 'throw', p: id, k: m.k, a: m.a, v: m.v }); break;
      case 'load': if (Array.isArray(m.perks)) p.perks = m.perks.filter(k => PERKS[k]).slice(0, PERK_SLOTS); p.gear = cleanGear(m.gear); break;
      case 'boom': { // grenades, rockets and everything fired from a strike
        const list = Array.isArray(m.a) ? m.a.slice(0, 12) : [];
        for (const a of list) {
          if (!Array.isArray(a) || !a.slice(0, 3).every(num) || !BLASTS[m.k]) continue;
          if (BLASTS[m.k].gear) { if (m.k === 'c4' || m.k === 'claymore' || !this.take(p, m.k)) continue; } else { if (!p.power || !(p.power.ammo[m.k] > 0)) continue; p.power.ammo[m.k]--; }
          this.explode(a[0], a[1], a[2], m.k, id);
        }
        break;
      }
      case 'place': { // C4 and claymores stay on the host, so they still work if the player is busy flying
        if (!GADGETS[m.k] || m.k !== p.gear.gadget || m.k === 'drone' || !Array.isArray(m.a) || !Array.isArray(m.n) || ![...m.a.slice(0, 3), ...m.n.slice(0, 3), m.w].every(num) || !s || Math.hypot(m.a[0] - s.x, m.a[2] - s.z) > 40 || !this.take(p, m.k)) return;
        const mine = this.charges.filter(c => c.p === id); if (mine.length >= 6) this.lift(mine[0]);
        const c = { id: this.chargeId++, p: id, k: m.k, x: m.a[0], y: m.a[1], z: m.a[2], n: m.n.slice(0, 3), w: m.w, arm: this.time + 0.8 }; this.charges.push(c); this.emit(null, this.chargeMsg(c)); break;
      }
      case 'det': this.charges.filter(c => c.p === id && c.k === 'c4').forEach((c, i) => this.after(i * 0.13, () => this.setOff(c))); break;
      case 'power': {
        const k = POWERS[m.k];
        if (!k || !s || p.power || p.supply < k.cost || this.over || (k.gadget && (p.gear.gadget !== m.k || !this.take(p, GADGETS[m.k].blast)))) { this.emit(id, { t: 'powerNo' }); return; }
        p.supply -= k.cost; p.power = { k: m.k, ammo: { ...k.ammo }, until: this.time + k.time + 5 };
        s.busyUntil = p.power.until; // your body is covered while you fly
        this.emit(null, { t: 'power', p: id, k: m.k, x: s.x, z: s.z }); this.sendMeta(); break;
      }
      case 'air': if (p.power) this.emit(null, { t: 'air', p: id, k: p.power.k, a: m.a }); break;
      case 'powerEnd': if (p.power) { p.power = null; if (s) s.busyUntil = this.time + 1.5; this.emit(null, { t: 'powerEnd', p: id }); } break;
      case 'next': if (this.over) this.advance(); break;
    }
  }

  // One item out of a player's pack, if there is one. It refills on its own, and one spare allows for lag.
  take(p, blast) {
    const G = packOf(p.gear, p.perks)[blast]; if (!G) return false;
    const b = p.bag[blast] ||= { n: G.max + 1, t: this.time }; b.n = Math.min(G.max + 1, b.n + (this.time - b.t) / G.refill); b.t = this.time;
    if (b.n < 0.9) return false; b.n--; return true;
  }
  chargeMsg(c) { return { t: 'place', id: c.id, p: c.p, k: c.k, a: [c.x, c.y, c.z], n: c.n, w: c.w }; }
  lift(c) { this.charges = this.charges.filter(q => q !== c); this.emit(null, { t: 'gone', id: c.id }); }
  setOff(c) {
    if (!this.charges.includes(c)) return; this.lift(c);
    const f = c.k === 'claymore' ? 1.6 : 0.3; this.explode(c.x - Math.sin(c.w) * (c.k === 'claymore' ? f : 0) + c.n[0] * 0.3, c.y + 0.4, c.z - Math.cos(c.w) * (c.k === 'claymore' ? f : 0) + c.n[2] * 0.3, c.k, c.p);
  }
  // Claymores watch the ground in front of them. Thermite burns whoever walks through it.
  stepGear() {
    for (const c of this.charges) if (c.k === 'claymore' && c.arm < this.time) for (const z of this.zombies) {
      const dx = z.x - c.x, dz = z.z - c.z, d = Math.hypot(dx, dz); if (z.dead || d > 4.2 || Math.abs(z.y - c.y) > 2.5) continue;
      if (d < 0.8 || (-Math.sin(c.w) * dx - Math.cos(c.w) * dz) / d > 0.45) { this.setOff(c); break; }
    }
    this.fires = this.fires.filter(f => f.until > this.time);
    for (const f of this.fires) for (const z of this.zombies) if (!z.dead && Math.hypot(z.x - f.x, z.z - f.z) < f.r && Math.abs(z.y - f.y) < 3) { z.burnT = Math.max(z.burnT, 1.2); z.burnBy = f.pid; }
  }

  after(d, fn) { this.timers.push({ at: this.time + d, fn }); }

  explode(x, y, z, kind, pid) {
    const B = BLASTS[kind], dmg = B.dmg, r = B.r * (B.gear && this.players.get(pid)?.perks.includes('bombs') ? 1.25 : 1);
    this.emit(null, { t: 'boom', x, y, z, r, k: kind });
    if (B.fire) this.fires.push({ x, y: Math.max(0, y - 1), z, r, until: this.time + B.fire, pid });
    for (const q of [...this.zombies]) {
      if (q.dead) continue;
      const d = Math.hypot(q.x - x, q.z - z, q.y + 1 - y);
      if (d < r && B.stun && q.state !== ZSTATE.LEAP && q.state !== ZSTATE.RISE) { q.state = ZSTATE.STUN; q.st = B.stun * (q.type === 2 ? 0.5 : 1) * (0.85 + this.rng() * 0.3); }
      if (d < r) this.damageZombie(q, dmg * (1 - (d / r) ** 2 * 0.75), { pid, dx: (q.x - x) / (d + 0.1), dz: (q.z - z) / (d + 0.1), boom: Math.min(2.2, 0.6 + r / 9) });
    }
  }

  // A zombie turns into something worse, on the spot.
  mutate(z, to) {
    const opts = MUTATIONS[z.type].filter(k => ZTYPES[k].from <= this.wave + 1);
    const k = to ?? opts[this.rng() * opts.length | 0]; if (k == null) return;
    const T = ZTYPES[k], hp = T.hp * this.hpScale() * 1.3;
    z.type = k; z.evo = true; z.maxhp = hp; z.hp = hp; z.speed = T.speed * 1.08; z.state = ZSTATE.IDLE; z.think = 0.6; z.cd = 0.8; this.mutCd = 2.6;
    this.emit(null, { t: 'mut', id: z.id, k, x: z.x, y: z.y, z: z.z });
  }
  hpScale() { return this.diff.hp * (1 + (this.players.size - 1) * 0.12 + Math.min(0.5, this.time / 1500)); }

  damageZombie(z, dmg, src) {
    if (z.dead) return;
    z.hp -= dmg;
    if (src.sid != null) { const s = this.soldiers[src.sid]; if (!z.tgt && this.rng() < 0.4) z.tgt = s; }
    if (z.hp > 0) return;
    z.dead = true; this.byId.delete(z.id);
    this.emit(null, { t: 'zd', id: z.id, x: z.x, y: z.y, z: z.z, p: src.pid ?? null, s: src.sid ?? null, h: src.head ? 1 : 0, b: src.boom || 0, dx: src.dx || 0, dz: src.dz || 0, k: z.type });
    const p = src.pid != null && this.players.get(src.pid);
    if (p) { p.kills++; p.supply = Math.min(999, p.supply + (ZTYPES[z.type].reward + (src.head ? 3 : 0) + (z.evo ? 5 : 0)) * (p.power && !POWERS[p.power.k].gadget ? 0.35 : 1) * (p.perks.includes('supply') ? 1.4 : 1)); }
    if (z.type === 4) this.after(0.05, () => { this.explode(z.x, z.y + 0.9, z.z, 'bomber', src.pid ?? null); this.burst(z); });
  }

  burst(z) { for (const o of this.soldiers) if (!o.dead) { const d = Math.hypot(o.x - z.x, o.y - z.y, o.z - z.z); if (d < 4.8) this.damageSoldier(o, ZTYPES[4].dmg * (1 - d / 6), z.x, z.z); } }

  // A soldier whose player is flying something, or still dropping in, is left alone: nothing hunts it and nothing hurts it.
  covered(s) { return s.ctrl != null && s.busyUntil > this.time; }
  damageSoldier(s, dmg, fx, fz, by) {
    if (s.dead || this.covered(s)) return;
    dmg *= s.ctrl != null ? this.diff.dmg * (s.flags & FLAG.BUSY ? 0.35 : 1) : 0.62; // AI squadmates are a bit tougher than they look
    s.hp -= dmg; s.lastHurt = this.time;
    if (s.ctrl != null) this.emit(s.ctrl, { t: 'hurt', d: dmg, x: fx, z: fz, hp: Math.max(0, s.hp / s.maxhp) });
    if (s.hp > 0) return;
    s.dead = true; s.hp = 0; s.respawnAt = s.out ? Infinity : this.time + 13; // out: came with a base that has been lost
    if (by && !by.dead && this.zombies.includes(by)) this.mutate(by); // a kill feeds the mutation
    const pid = s.ctrl;
    this.emit(null, { t: 'sd', id: s.id, p: pid, x: s.x, y: s.y, z: s.z });
    if (pid != null) { const p = this.players.get(pid); if (p) { p.soldier = null; p.deaths++; if (p.power) { p.power = null; this.emit(null, { t: 'powerEnd', p: pid }); } } s.ctrl = null; s.flags = 0; }
  }

  // ---- squads --------------------------------------------------------------------------------
  sideOpen(i) { return this.fronts[i] > 0; }
  // Two hold, one waits to push, one covers from a roof. Squads whose side is safe back up the worst one.
  assignPosts() {
    const open = SIDES.map((_, i) => i).filter(i => this.sideOpen(i)).sort((a, b) => this.fronts[b] - this.fronts[a]); let spare = 0;
    this.soldiers.forEach((s, i) => {
      const extra = s.base != null, center = !extra && i >= SIDES.length * 4, home = extra ? this.points[s.base].side : i >> 2, side = center ? open[(i - 16) % Math.max(1, open.length)] ?? 0 : this.sideOpen(home) ? home : open[spare++ % Math.max(1, open.length)] ?? home, S = SIDES[side], f = this.fronts[side], job = center ? 0 : extra ? i % 2 : i % 4;
      const out = Math.atan2(S.z, S.x), d = this.points[center || !f ? CENTER : defOf(side, f)]; s.face = Math.atan2(-S.x, -S.z);
      const around = (a, r) => { const [x, z] = this.nav.nearestFree(d.x + Math.cos(a) * r, d.z + Math.sin(a) * r); return { x, y: 0, z, pt: d.id, kind: 'hold' }; };
      if (job === 3 && f) { const o = this.layout.posts[Math.min(f, 2) + side * 3]; s.post = { x: o.x, y: o.y, z: o.z, pt: d.id, kind: 'roof' }; }
      else if (job === 2 && f) { // wait at the street corner on the way to the next point out
        const p = this.points[pushOf(side, f)], [x, z] = this.nav.nearestFree(d.x + clamp(p.x - d.x, -PX / 2, PX / 2) + (s.id % 2 ? 1.5 : -1.5), d.z + clamp(p.z - d.z, -PZ / 2, PZ / 2)); s.post = { x, y: 0, z, pt: p.id, kind: 'attack', field: true };
      } else s.post = around(out + (center ? Math.PI : (job ? 0.55 : -0.55) * (extra ? 2.7 : 1) + (home !== side ? 1.6 : 0)), extra ? 5.5 : 7);
    });
  }
  // Fresh operators land on a base you just took. They fight like the rest, but stop coming back if the base is lost.
  reinforce(pt) {
    const want = this.help[this.points[pt].line === 0 ? 'nest' : 'base'], here = this.soldiers.filter(s => s.base === pt && !(s.out && s.dead)), come = []; for (const s of here) s.out = false;
    for (let k = 0; k < RESERVES.length && here.length + come.length < want; k++) {
      const id = ROSTER.length + k, old = this.soldiers[id]; if (old && !(old.out && old.dead)) continue;
      const s = this.soldiers[id] = this.recruit(RESERVES[k], id); s.base = pt; come.push(s);
    }
    return come;
  }
  placeAt(s, x, y, z) { s.x = x; s.y = y || groundH(x, z); s.z = z; s.yaw = s.face; s.pitch = 0; s.weapon = WEAPON_IDS.indexOf(CLASSES[s.cls].gun); }

  respawn(s) {
    s.dead = false; s.hp = s.maxhp = SOLDIER_HP; s.tgt = null; s.ctrl = null; s.flags = 0;
    if (s.post.kind === 'roof') return this.placeAt(s, s.post.x, s.post.y, s.post.z);
    const side = this.points[s.post.pt].side, f = side < 0 ? 3 : this.fronts[side], back = this.points[side < 0 ? CENTER : pointAt(side, f + 1)]; // walk in from one district behind
    let x = back.x, z = back.z; for (let k = 0; k < 8; k++) { [x, z] = this.nav.nearestFree(back.x + (this.rng() - 0.5) * 22, back.z + (this.rng() - 0.5) * 22); if (!this.zombies.some(q => Math.hypot(q.x - x, q.z - z) < 9)) break; }
    this.placeAt(s, x, 0, z);
  }

  stepSoldier(s, dt) {
    if (s.dead) { if (!s.out && this.time > s.respawnAt) this.respawn(s); return; }
    if (this.time - s.lastHurt > 5 && s.hp < s.maxhp) s.hp = Math.min(s.maxhp, s.hp + dt * (s.ctrl != null ? 22 : 9));
    if (s.hp < s.maxhp) for (const p of this.players.values()) if (p.soldier && p.soldier !== s && p.perks.includes('medic') && Math.hypot(p.soldier.x - s.x, p.soldier.z - s.z) < 14) s.hp = Math.min(s.maxhp, s.hp + dt * 14);
    if (s.ctrl != null) return;
    const cls = CLASSES[s.cls], onRoof = s.y > 5;
    // Overwatch redeploys to the new line by zipline; nobody is left on a stale rooftop.
    if (s.post.kind === 'roof' && Math.hypot(s.x - s.post.x, s.z - s.post.z) > 20 && this.time - s.lastHurt > 3) { this.placeAt(s, s.post.x, s.post.y, s.post.z); return; }
    if (onRoof && s.post.kind !== 'roof') { s.y = Math.max(groundH(s.x, s.z), s.y - dt * 8); }
    s.look -= dt;
    if (s.look <= 0) {
      s.look = 0.35 + this.rng() * 0.25; s.tgt = null;
      let best = cls.range * cls.range;
      for (const z of this.zombies) {
        if (z.dead) continue;
        const d = (z.x - s.x) ** 2 + (z.z - s.z) ** 2;
        if (d < best && this.world.los(s.x, s.y + 1.6, s.z, z.x, z.y + 1.4, z.z)) { best = d; s.tgt = z; }
      }
    }
    if (s.tgt && s.tgt.dead) s.tgt = null;
    let mx = 0, mz = 0, sp = 0;
    if (s.post.kind !== 'roof') {
      let { x: tx, z: tz } = s.post, useField = s.post.field;
      if (s.post.kind === 'attack') { // assault squads push only behind a player
        const pt = this.points[s.post.pt];
        for (const p of this.players.values()) if (p.soldier && Math.hypot(p.soldier.x - pt.x, p.soldier.z - pt.z) < 44) { [tx, tz] = this.nav.nearestFree(pt.x + (s.id % 2 ? 4.5 : -4.5), pt.z + 5); useField = false; break; }
      }
      const dist = Math.hypot(tx - s.x, tz - s.z), near = s.tgt ? Math.hypot(s.tgt.x - s.x, s.tgt.z - s.z) : 99;
      if (near < 3.2) { mx = (s.x - s.tgt.x) / near; mz = (s.z - s.tgt.z) / near; sp = 3; }
      else if (dist > 1.2 && !(near < 16 && dist < 25)) {
        if (dist < 22 && this.nav.walkable(s.x, s.z, tx, tz)) { mx = (tx - s.x) / dist; mz = (tz - s.z) / dist; }
        else { const pt = this.points[s.post.pt]; const f = useField ? this.nav.field(tx, tz) : this.nav.field(dist < 22 ? tx : pt.x, dist < 22 ? tz : pt.z); this.nav.dir(f, s.x, s.z, D); mx = D[0]; mz = D[1]; }
        sp = (s.tgt ? 3.4 : 5.4) * cls.speed;
      }
      this.move(s, mx * sp * dt, mz * sp * dt);
      s.y = groundH(s.x, s.z);
    }
    s.flags = sp > 0 ? FLAG.MOVING | (sp > 4.5 ? FLAG.SPRINT : 0) : 0;
    if (s.tgt) {
      const dx = s.tgt.x - s.x, dz = s.tgt.z - s.z, d = Math.hypot(dx, dz);
      s.yaw += clamp(angDiff(s.yaw, Math.atan2(-dx, -dz)), -9 * dt, 9 * dt); s.pitch = Math.atan2(s.tgt.y + 1.3 - s.y - 1.55, d);
      s.fireT -= dt;
      if (s.fireT <= 0 && Math.abs(angDiff(s.yaw, Math.atan2(-dx, -dz))) < 0.25) {
        s.burst = (s.burst || 0) + 1;
        s.fireT = cls.aiRate * (0.85 + this.rng() * 0.3) + (cls.aiRate < 0.3 && s.burst % 6 === 0 ? 0.6 : 0);
        s.flags |= FLAG.FIRING;
        const hit = this.rng() < cls.aiHit;
        this.shots.push([s.id, s.tgt.id, hit ? 1 : 0]);
        if (hit) this.damageZombie(s.tgt, cls.aiDmg, { sid: s.id, dx: dx / d, dz: dz / d });
      }
    } else if (sp) { s.yaw += clamp(angDiff(s.yaw, Math.atan2(-mx, -mz)), -7 * dt, 7 * dt); s.pitch *= 0.9; }
    else { s.yaw += clamp(angDiff(s.yaw, s.face + Math.sin(this.time * 0.3 + s.id) * 0.7), -2 * dt, 2 * dt); s.pitch *= 0.9; }
  }

  move(e, dx, dz) {
    const stuck = this.nav.isBlocked(e.x, e.z);
    if (stuck || !this.nav.isBlocked(e.x + dx, e.z)) e.x += dx;
    if (stuck || !this.nav.isBlocked(e.x, e.z + dz)) e.z += dz;
    e.x = clamp(e.x, -LX, LX); e.z = clamp(e.z, -LZ, LZ);
  }

  // ---- zombies -------------------------------------------------------------------------------
  pickGoal(z) {
    if (!this.sideOpen(z.side)) { // its nest is gone: join the closest side still fighting
      const open = SIDES.map((_, i) => i).filter(i => this.sideOpen(i)); if (!open.length) return;
      z.side = open.reduce((a, b) => (z.x * SIDES[b].x / PX + z.z * SIDES[b].z / PZ > z.x * SIDES[a].x / PX + z.z * SIDES[a].z / PZ ? b : a)); z.guard = false;
    }
    const f = this.fronts[z.side]; z.goal = z.guard ? pushOf(z.side, f) : defOf(z.side, f);
  }

  spawnZombie(type, x, z, rise) {
    const T = ZTYPES[type], hp = T.hp * this.hpScale();
    const q = { id: this.zid = (this.zid % 65000) + 1, type, x, y: groundH(x, z), z, yaw: this.rng() * 6.28, born: this.time, evo: false, burnT: 0, burnBy: null, haste: 0, hp, maxhp: hp, state: rise ? ZSTATE.RISE : ZSTATE.MOVE, st: rise ? 1.4 : 0, think: this.rng() * 0.4, tgt: null, goal: 0, guard: false, speed: T.speed * (0.85 + this.rng() * 0.35), wx: 0, wz: 0, cd: 0, dead: false, detour: 0, side: sideOf(x, z) };
    const guards = this.zombies.filter(o => o.guard && !o.dead && o.side === q.side).length;
    q.guard = guards < 5 && this.rng() < 0.3;
    this.pickGoal(q);
    this.zombies.push(q); this.byId.set(q.id, q);
    return q;
  }

  pickType() {
    const w = this.wave, W = [1, 0.32 + w * 0.05, 0.02 + w * 0.006, 0.09 + w * 0.01, 0.09 + w * 0.012, 0.05 + w * 0.012, 0.03];
    let sum = 0; W.forEach((v, i) => { if (ZTYPES[i].from <= w) sum += v; });
    let r = this.rng() * sum;
    for (let i = 0; i < W.length; i++) { if (ZTYPES[i].from > w) continue; r -= W[i]; if (r <= 0) return i; }
    return 0;
  }

  spawner(dt) {
    this.surgeT -= dt; this.grace.forEach((g, i) => { this.grace[i] = g - dt; });
    if (this.surgeT <= 0) {
      this.surge = !this.surge; this.surgeT = this.surge ? 28 : 48;
      if (this.surge) { this.wave++; ZTYPES.forEach((T, i) => { if (T.from === this.wave) this.emit(null, { t: 'strain', k: i }); }); this.pickFocus(); this.emit(null, { t: 'horde', n: this.wave, at: this.focus }); }
    }
    const n = Math.max(1, this.players.size);
    const cap = Math.min(MAX_ZOMBIES, (26 + n * 13 + this.time / 40 + (this.surge ? 34 + this.wave * 3 : 0)) * this.diff.count);
    if (this.zombies.length >= cap) return;
    this.spawnAcc += dt * (this.surge ? 8 : 2.6) * (0.7 + n * 0.3) * this.diff.count;
    while (this.spawnAcc > 1) {
      this.spawnAcc--;
      const type = this.pickType();
      const open = SIDES.map((_, i) => i).filter(i => this.sideOpen(i) && this.grace[i] <= 0); if (!open.length) return;
      const hot = this.focus.filter(i => open.includes(i)), siege = open.filter(i => { const p = this.points[pushOf(i, this.fronts[i])]; return p.line === 0 && p.prog > -85 && p.humans; }), side = siege.length && this.rng() < 0.4 + 0.1 * (SIDES.length - open.length) ? siege[this.rng() * siege.length | 0] /* a nest under attack calls for help */ : this.surge && hot.length && this.rng() < 0.75 ? hot[this.rng() * hot.length | 0] : open[this.rng() * open.length | 0], S = SIDES[side], reach = REACH[this.fronts[side]];
      if (this.players.size && this.rng() > AWAY && ![...this.players.values()].some(p => p.soldier && sideOf(p.soldier.x, p.soldier.z) === side)) continue; // nobody is there to fight back, so it comes slower
      for (let k = 0; k < 14; k++) {
        const close = this.rng() < 0.35; // some claw up near the line so the fight never goes quiet
        const d = Math.min(3.62, reach + (close ? 0.3 + this.rng() * 0.6 : 0.9 + this.rng() * 1.1)), u = (this.rng() * 2 - 1) * d * 0.96;
        const x = (S.x ? S.x * d : u) * PX, z = (S.z ? S.z * d : u) * PZ;
        if (this.nav.isBlocked(x, z) || held(x, z, this.fronts.map(f => REACH[f])) > -6) continue;
        if (this.soldiers.some(s => !s.dead && (Math.hypot(s.x - x, s.z - z) < 20 || (s.ctrl != null && Math.hypot(s.x - x, s.z - z) < 48 && this.world.los(s.x, s.y + 1.6, s.z, x, 1.5, z))))) continue;
        if (this.nav.field(this.points[CENTER].x, this.points[CENTER].z)[this.nav.idx(x, z)] === 65535) continue; // sealed courtyard
        this.spawnZombie(type, x, z, close); break;
      }
    }
  }
  // Early hordes hit one side, later ones two, and in the end all of them at once.
  pickFocus() {
    const open = SIDES.map((_, i) => i).filter(i => this.sideOpen(i)), n = this.wave < 3 ? 1 : this.wave < 7 ? 2 : 4; this.focus = [];
    while (this.focus.length < n && open.length) this.focus.push(open.splice(this.rng() * open.length | 0, 1)[0]);
    this.focus.sort();
  }

  stepZombie(z, dt) {
    const T = ZTYPES[z.type];
    z.cd -= dt; z.haste -= dt;
    if (z.burnT > 0) { z.burnT -= dt; this.damageZombie(z, 26 * dt, { pid: z.burnBy }); if (z.dead) return; }
    if (z.state === ZSTATE.LEAP) {
      z.st -= dt; const k = clamp(1 - z.st / z.dur, 0, 1), J = z.leap;
      z.x = J[0] + (J[3] - J[0]) * k; z.z = J[2] + (J[5] - J[2]) * k; z.y = J[1] + (J[4] - J[1]) * k + Math.sin(k * Math.PI) * J[6];
      if (z.st <= 0) { z.state = ZSTATE.MOVE; z.y = J[4]; } return;
    }
    if (z.state === ZSTATE.RISE || z.state === ZSTATE.STUN) { z.st -= dt; if (z.st <= 0) z.state = ZSTATE.MOVE; return; }
    z.think -= dt;
    if (z.think <= 0) {
      z.think = 0.3 + this.rng() * 0.25;
      let best = null, bd = 26 * 26;
      for (const s of this.soldiers) {
        if (s.dead || this.covered(s) || (s.y > 4 && z.type !== 3 && z.type !== 5)) continue;
        let d = (s.x - z.x) ** 2 + (s.z - z.z) ** 2;
        if (s.y > 4) d *= 0.5; if (s.flags & FLAG.QUIET) d *= 2.6;
        if (d < bd && (d < 36 || this.world.los(z.x, 1.6, z.z, s.x, s.y + 1.4, s.z))) { bd = d; best = s; }
      }
      z.tgt = best;
      z.direct = !!best && this.nav.walkable(z.x, z.z, best.x, best.z);
      // Old zombies mutate, faster where the infection has taken hold.
      if (this.mutCd <= 0 && !z.evo && this.wave > 0 && this.time - z.born > 18 && this.rng() < 0.004 * (1 + this.wave * 0.5) * (this.points[z.goal].owner === -1 ? 2.5 : 1)) { this.mutate(z); return; }
      const f = this.fronts[z.side], ok = f > 0 && z.goal === (z.guard ? pushOf(z.side, f) : defOf(z.side, f));
      if (!ok) { z.guard = z.guard && this.rng() < 0.5; this.pickGoal(z); }
      // Anything that has not moved for a while sidesteps.
      if (z.state === ZSTATE.MOVE && Math.hypot(z.x - (z.px ?? 1e9), z.z - (z.pz ?? 1e9)) < 0.12) z.detour = 0.7;
      z.px = z.x; z.pz = z.z;
    }
    const s = z.tgt && !z.tgt.dead && !this.covered(z.tgt) ? z.tgt : null;
    let mx = 0, mz = 0, sp = z.speed * (z.haste > 0 ? 1.5 : 1);
    if (z.state === ZSTATE.ATTACK || z.state === ZSTATE.SPIT || z.state === ZSTATE.SCREAM) {
      z.st -= dt;
      if (s) z.yaw += clamp(angDiff(z.yaw, Math.atan2(-(s.x - z.x), -(s.z - z.z))), -6 * dt, 6 * dt);
      if (!z.done && z.st < z.dur * 0.5) {
        z.done = true;
        if (z.state === ZSTATE.SCREAM) { this.emit(null, { t: 'scream', x: z.x, z: z.z }); for (const o of this.zombies) if (Math.hypot(o.x - z.x, o.z - z.z) < 24) o.haste = 6; }
        else if (z.type === 4 && s) { this.damageZombie(z, 1e6, {}); return; } // Bombers go off in your face
        else if (s && z.state === ZSTATE.ATTACK) { if (Math.hypot(s.x - z.x, s.z - z.z) < T.reach + 0.75 && Math.abs(s.y - z.y) < 2.6 * T.scale) this.damageSoldier(s, T.dmg * (z.evo ? 1.2 : 1), z.x, z.z, z); }
        else if (s) {
          const d = Math.hypot(s.x - z.x, s.z - z.z), fl = clamp(d / 17, 0.5, 1.6), bx = s.x + (this.rng() - 0.5), by = s.y, bz = s.z + (this.rng() - 0.5);
          this.emit(null, { t: 'spit', a: [z.x, 1.7, z.z], b: [bx, by, bz], d: fl });
          this.after(fl, () => { for (const o of this.soldiers) if (!o.dead && Math.hypot(o.x - bx, o.y - by, o.z - bz) < 2.3) this.damageSoldier(o, T.dmg * 1.2, bx, bz); });
        }
      }
      if (z.st <= 0) z.state = ZSTATE.MOVE;
      return;
    }
    if (s) {
      const dx = s.x - z.x, dz = s.z - z.z, d = Math.hypot(dx, dz) || 0.01;
      if (d < T.reach && Math.abs(s.y - z.y) < 2.6 * T.scale && z.cd <= 0) { z.state = ZSTATE.ATTACK; z.st = z.dur = T.swing * 0.75; z.done = false; z.cd = T.swing; return; }
      if (z.type === 3 && d > 6 && d < 26 && z.cd <= 0) { z.state = ZSTATE.SPIT; z.st = z.dur = 1.2; z.done = false; z.cd = 3.6 + this.rng() * 2; return; }
      if (z.type === 6 && d < 30 && z.cd <= 0) { z.state = ZSTATE.SCREAM; z.st = z.dur = 1.6; z.done = false; z.cd = 10; return; }
      if (z.type === 5 && z.cd <= 0 && (s.y - z.y > 3 ? d < 24 : d > 5 && d < 11 && z.direct)) { // leap, up to a rooftop if it must
        const up = s.y - z.y > 3, k = Math.max(0, d - 1) / d, tx = up ? s.x - dx / d * 0.9 : z.x + dx * k, tz = up ? s.z - dz / d * 0.9 : z.z + dz * k;
        z.leap = [z.x, z.y, z.z, tx, up ? s.y : groundH(tx, tz), tz, up ? 4 : 1.8]; z.state = ZSTATE.LEAP; z.st = z.dur = up ? 1.25 : 0.6; z.cd = 2.4; z.yaw = Math.atan2(-dx, -dz); return;
      }
      if (z.y > 4) { if (d > 1.2) { z.x += dx / d * 3 * dt; z.z += dz / d * 3 * dt; z.yaw = Math.atan2(-dx, -dz); } return; }
      if (z.direct) { if (d > T.reach * 0.75) { mx = dx / d; mz = dz / d; } sp *= 1.15; }
      else { this.nav.dir(this.nav.field(this.points[z.goal].x, this.points[z.goal].z), z.x, z.z, D); mx = D[0]; mz = D[1]; }
    } else if (z.y > 4) { // nobody left up here: jump back down to the street
      const [tx, tz] = this.nav.nearestFree(z.x, z.z, 30);
      z.leap = [z.x, z.y, z.z, tx, groundH(tx, tz), tz, 2]; z.state = ZSTATE.LEAP; z.st = z.dur = 1.1; z.cd = 2; return;
    } else {
      const g = this.points[z.goal], d = Math.hypot(g.x - z.x, g.z - z.z);
      if (d < POINT_RADIUS - 1) { // mill about on the point
        if (Math.hypot(z.wx - z.x, z.wz - z.z) < 1 || this.rng() < dt * 0.25) { const a = this.rng() * 6.283, r = this.rng() * (POINT_RADIUS - 2); z.wx = g.x + Math.cos(a) * r; z.wz = g.z + Math.sin(a) * r; }
        const l = Math.hypot(z.wx - z.x, z.wz - z.z) || 1; mx = (z.wx - z.x) / l; mz = (z.wz - z.z) / l; sp = 1.1;
      } else { this.nav.dir(this.nav.field(g.x, g.z), z.x, z.z, D); mx = D[0]; mz = D[1]; }
    }
    if (z.detour > 0) { z.detour -= dt; const k = z.id & 1 ? 1 : -1; [mx, mz] = [mx * 0.3 - mz * k, mz * 0.3 + mx * k]; }
    if (mx || mz) { this.move(z, mx * sp * dt, mz * sp * dt); z.yaw += clamp(angDiff(z.yaw, Math.atan2(-mx, -mz)), -8 * dt, 8 * dt); z.state = ZSTATE.MOVE; z.y = groundH(z.x, z.z); }
    else z.state = ZSTATE.IDLE;
  }

  separate() {
    const cells = new Map(), key = (x, z) => ((x + 200) >> 1) * 512 + ((z + 200) >> 1);
    for (const z of this.zombies) { const k = key(z.x, z.z); const c = cells.get(k); if (c) c.push(z); else cells.set(k, [z]); }
    for (const a of this.zombies) {
      if (a.state === ZSTATE.RISE || a.state === ZSTATE.LEAP || a.y > 4) continue;
      let px = 0, pz = 0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of cells.get(key(a.x + i * 2, a.z + j * 2)) || []) {
        if (a === b) continue;
        const r = 0.42 * (ZTYPES[a.type].scale + ZTYPES[b.type].scale), dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz);
        if (d < r) { const w = b.type === 2 ? 0.8 : a.type === 2 ? 0.08 : 0.4, l = d || 0.01; px += dx / l * (r - d) * w; pz += (dz || 0.01) / l * (r - d) * w; }
      }
      if (px || pz) this.move(a, clamp(px, -0.3, 0.3), clamp(pz, -0.3, 0.3));
    }
  }

  // ---- the front line ------------------------------------------------------------------------
  stepPoints(dt) {
    const live = new Set(); this.fronts.forEach((f, i) => { if (f) live.add(defOf(i, f)).add(pushOf(i, f)); });
    const burned = this.fronts.filter(f => !f).length;
    for (const p of this.points) {
      p.humans = 0; p.zombies = 0; let zw = 0, pw = 0;
      for (const s of this.soldiers) if (!s.dead && s.y < 4.5 && Math.hypot(s.x - p.x, s.z - p.z) < POINT_RADIUS) { p.humans++; pw += s.ctrl != null && !this.covered(s) ? 3 : 1; }
      for (const z of this.zombies) if (z.y < 4 && Math.hypot(z.x - p.x, z.z - p.z) < POINT_RADIUS) { p.zombies++; zw += ZTYPES[z.type].weight; }
      if (!live.has(p.id)) continue;
      let v = pw - zw * 0.42; if (p.line === 0 && v > 0) v *= NEST_BURN[burned] / (1 + Math.max(0, this.players.size - 1) * 0.25); // nests take longer to burn out, each one longer than the last, and longer still for a bigger squad
      if (!p.humans && !p.zombies) v = p.owner * 0.8;
      v = clamp(v, -4.5, 4.5) * 1.35 * dt;
      p.prog = clamp(p.prog + v, -100, 100);
      const was = p.owner;
      if (p.prog >= 100) p.owner = 1; else if (p.prog <= -100) p.owner = -1;
      if (was !== p.owner) {
        this.emit(null, { t: 'cap', id: p.id, o: p.owner });
        if (p.owner === 1) for (const q of this.players.values()) if (q.soldier && Math.hypot(q.soldier.x - p.x, q.soldier.z - p.z) < POINT_RADIUS + 6) { q.supply = Math.min(999, q.supply + 100); q.caps++; }
      }
    }
    for (let i = 0; i < SIDES.length; i++) {
      const f = this.fronts[i]; if (!f) continue; const d = this.points[defOf(i, f)], p = this.points[pushOf(i, f)];
      if (d.owner === -1) {
        this.lost += this.pop[d.id]; this.pop[d.id] = 0; if (d.id === CENTER) { this.finish('fallen'); return; }
        this.fronts[i]++; this.shift(-1, i, d.id);
      } else if (p.owner === 1) { this.fronts[i]--; if (this.fronts.every(q => q === 0)) { this.finish('victory'); return; } this.shift(1, i, p.id); }
    }
  }
  // A side fell back (dir -1) or pushed out (dir 1) past point pt.
  shift(dir, side, pt) {
    this.grace[side] = dir > 0 ? 10 : 7; const f = this.fronts[side];
    if (f) { const d = this.points[defOf(side, f)], p = this.points[pushOf(side, f)]; if (dir < 0 && d.id !== CENTER) { d.owner = 1; d.prog = 100; } if (dir > 0) { p.owner = -1; p.prog = -100; } }
    if (dir < 0) for (const s of this.soldiers) if (s.base === pt) { s.out = true; if (s.dead) s.respawnAt = Infinity; }
    const come = dir > 0 ? this.reinforce(pt) : []; this.assignPosts(); for (const z of this.zombies) if (z.side === side) { z.guard = false; this.pickGoal(z); }
    come.forEach((s, i) => { const P = this.points[pt], [x, z] = this.nav.nearestFree(P.x + (i ? 3 : -3), P.z + (i ? -2 : 2)); this.placeAt(s, x, 0, z); }); if (come.length) this.emit(null, { t: 'help', at: pt, ids: come.map(s => s.id) });
    this.emit(null, { t: 'front', s: side, f, d: dir, at: pt });
  }
  finish(how) {
    if (how !== 'fallen') { this.saved += this.pop.reduce((a, b) => a + b, 0); this.pop.fill(0); } else { this.lost += this.pop.reduce((a, b) => a + b, 0); this.pop.fill(0); }
    const won = how !== 'fallen'; if (won) this.wins++; this.breakT = MATCH_BREAK;
    this.over = { how, won, saved: Math.round(this.saved), lost: Math.round(this.lost), time: Math.round(this.time), nests: this.fronts.filter(f => !f).length, n: this.match, wins: this.wins, next: this.deal(), wait: MATCH_BREAK };
    this.sendMeta(); this.emit(null, { t: 'over', ...this.over });
  }

  evacuate(dt) {
    // Helicopters lift people out of the center, outer districts first. Overrun districts lose people instead.
    for (let i = 0; i < SIDES.length; i++) { const id = defOf(i, this.fronts[i]), p = this.points[id]; if (p && p.prog < 55 && p.zombies && this.pop[id] > 0) { const d = Math.min(this.pop[id], 30 * dt); this.pop[id] -= d; this.lost += d; } }
    let rate = EVAC_RATE * dt;
    for (let l = 1; l <= 3 && rate > 1e-6; l++) { const ids = POINTS.map((_, i) => i).filter(i => POINTS[i].line === l && this.pop[i] > 0); for (const i of ids) { const d = Math.min(this.pop[i], rate / ids.length); this.pop[i] -= d; this.saved += d; } if (ids.length) rate = 0; }
    if (this.pop.reduce((a, b) => a + b, 0) <= 0.5) this.finish('evacuated');
  }

  sendMeta() {
    this.emit(null, { t: 'meta', pop: this.pop.map(Math.round), focus: this.surge ? this.focus : [], saved: Math.round(this.saved), lost: Math.round(this.lost), left: Math.ceil(this.pop.reduce((a, b) => a + b, 0) / EVAC_RATE), surge: this.surge, st: Math.round(this.surgeT), wave: this.wave, pl: [...this.players.values()].map(p => ({ id: p.id, i: p.idx, n: p.name, s: p.soldier ? p.soldier.id : -1, k: p.kills, d: p.deaths, c: p.caps, u: Math.round(p.supply) })) });
  }

  step(dt = TICK) {
    if (this.over) { this.breakT -= dt; if (this.breakT <= 0) this.advance(); return; }
    this.time += dt; this.shots = [];
    if (this.timers.length) { const due = this.timers.filter(t => t.at <= this.time); if (due.length) { this.timers = this.timers.filter(t => t.at > this.time); for (const t of due) t.fn(); } }
    this.mutCd -= dt;
    for (const p of this.players.values()) if (p.power && p.power.until < this.time) { p.power = null; this.emit(null, { t: 'powerEnd', p: p.id }); }
    this.spawner(dt);
    for (const z of this.zombies) if (!z.dead) this.stepZombie(z, dt);
    this.stepGear(); this.separate();
    for (const s of this.soldiers) this.stepSoldier(s, dt);
    this.zombies = this.zombies.filter(z => !z.dead);
    this.stepPoints(dt);
    if (!this.over) this.evacuate(dt);
    if (this.shots.length) this.emit(null, { t: 'af', s: this.shots });
    this.metaT -= dt; if (this.metaT <= 0) { this.metaT = 0.4; this.sendMeta(); }
  }
  snapshot() { return encodeSnapshot(this); }
}
