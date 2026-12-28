// Game shell: screens, input, first person play, camera flights and the frame loop.
import * as THREE from 'three';
import { WEAPONS, WEAPON_IDS, ATTACHMENTS, PERKS, PERK_SLOTS, CLASSES, POWERS, DIFFICULTY, ZTYPES, SIDES, POINTS, angDiff, defOf, pushOf, STRIKES, BLASTS, SIDEARMS, LAUNCHERS, GRENADES, GADGETS, PLAYER_HP, DEFAULT_LOADOUT, CENTER, cleanGear, resolveGun, clamp, lerp } from '../shared/config.js';
import { MAPS, MAP_IDS, cleanMap } from '../shared/maps.js';
import { buildLayout, groundH } from '../shared/layout.js';
import { CollisionWorld } from '../shared/physics.js';
import { FLAG } from '../shared/protocol.js';
import { Gfx, U } from './gfx.js';
import { buildCity, dropCity } from './city.js';
import { Weather } from './weather.js';
import { Actors, PLAYER_COLORS } from './actors.js';
import { BONE } from './horde.js';
import { Ragdoll, RagdollSystem } from './ragdoll.js';
import { buildGun, worldGuns, gunMaterial, ViewModel } from './guns.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';
import { Mover } from './player.js';
import { Powers } from './powers.js';
import { Gear } from './gear.js';
import { Recon } from './recon.js';
import { View } from './view.js';
import { HostNet, GuestNet, explain } from './net.js';
import { Touch } from './touch.js';

const $ = id => document.getElementById(id), store = { get(k, d) { try { return JSON.parse(localStorage.getItem('zb.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('zb.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const params = new URLSearchParams(location.search), fmt = n => Math.round(n).toLocaleString('en-US');
const ease = t => 1 - Math.pow(1 - t, 4), smooth = t => t * t * (3 - 2 * t);

const PICK = (slot, k, name, d, on) => `<button class="pick ${on ? 'on' : ''}" data-s="${slot}" data-k="${k}">${name}<span>${d}</span></button>`;

// How far along a ray it passes within r of the line from a to b. Infinity if it never does.
function rodHit(o, d, a, b, r) {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, wx = o.x - a.x, wy = o.y - a.y, wz = o.z - a.z, k = d.x * bx + d.y * by + d.z * bz, c = bx * bx + by * by + bz * bz, dd = d.x * wx + d.y * wy + d.z * wz, ee = bx * wx + by * wy + bz * wz, den = c - k * k;
  const u = clamp(den > 1e-4 ? (ee - k * dd) / den : 0, 0, 1), t = Math.max(0, k * u - dd); return Math.hypot(wx + d.x * t - bx * u, wy + d.y * t - by * u, wz + d.z * t - bz * u) < r ? t : Infinity;
}

class Game {
  constructor() {
    this.set = { sens: 1, fov: 90, vol: 0.7, quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'medium', name: '', diff: 'normal', aimHold: 0, assist: 1, size: 1, ...store.get('settings', {}) }; if (params.get('q')) this.set.quality = params.get('q');
    this.load = { ...DEFAULT_LOADOUT(), ...store.get('loadout', {}) }; this.sane();
    this.gfx = new Gfx($('gl'), this.set.quality); this.weather = new Weather(this.gfx); this.raise(this.roll());
    this.actors = new Actors(this.gfx.scene, worldGuns()); this.rag = new RagdollSystem(this.world, { low: 28, medium: 50, high: 70 }[this.gfx.qName]);
    this.fx = new FX(this.gfx, this.world, this.layout); this.sound = new Sound(); this.sound.vol = this.set.vol; this.mover = new Mover(this.world); this.vm = new ViewModel(this.gfx); this.gear = new Gear(this); this.powers = new Powers(this); this.view = new View();
    this.sound.weather(this.layout.city.weather); this.recon = new Recon($('map'), this.layout, { pick: i => this.pickSoldier(i), select: i => this.mapSelect(i) }); this.ov = $('ov'); this.o2 = this.ov.getContext('2d');
    this.state = 'menu'; this.time = 0; this.fov = this.set.fov; this.me = -1; this.globs = []; this.dying = []; this.keys = {}; this.inp = { dx: 0, dy: 0, fire: false, alt: false, wheel: 0 }; this.hitT = 0; this.hurtT = 0; this.dirs = []; this.touch = false; this.pad = new Touch(this);
    this.preview = new THREE.Group(); this.pvMat = gunMaterial(); this.pvBody = new THREE.Mesh(undefined, this.pvMat); this.pvGlow = new THREE.Mesh(undefined, this.vm.glowMat); this.preview.add(this.pvBody, this.pvGlow); this.preview.visible = false; this.gfx.vm.add(this.preview); this.vm.root.visible = false;
    this.ui(); this.input(); this.resize(); addEventListener('resize', () => this.resize());
    this.last = performance.now(); this.loop = this.loop.bind(this); if (!params.has('manual')) requestAnimationFrame(this.loop);
    this.curtain(false);
    const j = params.get('join'); if (j) { $('code').value = j.toUpperCase(); $('menumsg').textContent = 'You have been invited. Enter your name and press Join.'; }
  }
  // ---- cities --------------------------------------------------------------------------------
  // A random city to start in, but not the one you started in last time.
  roll() { const pick = MAP_IDS.filter(k => k !== store.get('last', '')), id = params.get('map') || pick[Math.random() * pick.length | 0], m = cleanMap({ id, seed: +params.get('seed') || 1 + Math.random() * 1e9 }); store.set('last', m.id); return m; }
  // Builds a city and tears down the one before it.
  raise(map) {
    const old = this.city; this.map = map; this.layout = buildLayout(map); this.world = new CollisionWorld(this.layout.colliders); const M = this.layout.city; this.gfx.setCity(M); this.city = buildCity(this.layout, this.gfx); if (old) dropCity(old, this.gfx);
    this.weather.set(M.weather); if (!this.fx) return; this.fx.setMap(this.world, this.layout); this.rag.world = this.mover.w = this.world; this.rag.list = []; this.rag.pile.clear(); this.dying = []; this.globs = []; this.gear.clear(); this.recon.setMap(this.layout); this.sound.weather(M.weather);
  }
  // The screen between cities.
  curtain(on, map) {
    const el = $('load'); if (!on) { el.style.opacity = 0; clearTimeout(this.curT); this.curT = setTimeout(() => { el.hidden = true; }, 500); return; }
    clearTimeout(this.curT); const M = MAPS[map.id]; el.hidden = false; el.style.opacity = 1; el.children[0].textContent = M.name; el.children[1].textContent = M.tag;
  }
  async travel(map) {
    if (map.id === this.map.id && map.seed === this.map.seed) return; this.curtain(true, map); await new Promise(ok => setTimeout(ok, 650)); // lets the screen fade in, then the browser is busy for a moment
    this.raise(map); if (!params.has('manual')) this.gfx.render(this.gfx.camera.position, false); this.curtain(false);
  }
  sane() { const d = DEFAULT_LOADOUT(), L = this.load; if (!Array.isArray(L.classes) || L.classes.length !== 4) L.classes = d.classes; L.classes.forEach((c, i) => { if (!CLASSES[i].guns.includes(c.gun)) c.gun = d.classes[i].gun; for (const s in ATTACHMENTS) if (!ATTACHMENTS[s][c[s]]) c[s] = d.classes[i][s]; }); if (!SIDEARMS.includes(L.side)) L.side = 'pistol'; L.perks = (L.perks || []).filter(p => PERKS[p]).slice(0, PERK_SLOTS); L.gear = cleanGear(L.gear); }
  save() { store.set('settings', this.set); store.set('loadout', this.load); }
  resize() { this.gfx.resize(true); const d = Math.min(2, devicePixelRatio || 1); this.ov.width = innerWidth * d; this.ov.height = innerHeight * d; this.od = d; if (this.recon.open) this.recon.resize(); }
  send(m) { this.net?.send(m); }

  // ---- screens -------------------------------------------------------------------------------
  ui() {
    const S = this.set; $('name').value = S.name; const click = (id, fn) => $(id).addEventListener('click', () => { this.sound.start(); this.sound.play('ui'); fn(); });
    const named = () => { S.name = $('name').value.trim() || 'Survivor'; this.save(); return S.name; };
    click('solo', () => { named(); this.net = new HostNet(this.cb()); this.code = null; this.openArmory(true); });
    click('host', async () => { const n = named(); $('menumsg').textContent = 'Opening a lobby'; $('host').disabled = true; this.net = new HostNet(this.cb()); try { this.code = await this.net.open(n); $('menumsg').textContent = ''; this.names = [n]; this.openArmory(true); } catch (e) { $('menumsg').textContent = explain(e); this.net.close(); this.net = null; } $('host').disabled = false; });
    $('joinform').addEventListener('submit', async e => { e.preventDefault(); this.sound.start(); const c = $('code').value.trim(); if (c.length !== 5) { $('menumsg').textContent = 'Codes are five letters or numbers.'; return; } $('menumsg').textContent = 'Connecting'; this.net = new GuestNet(this.cb()); try { await this.net.join(c, named()); this.code = c.toUpperCase(); $('menumsg').textContent = ''; if (this.state === 'menu') this.openArmory(false); } catch (err) { $('menumsg').textContent = explain(err); this.net?.close(); this.net = null; } });
    click('opts', () => this.pause(true)); click('resume', () => this.resume()); click('deploy', () => this.deploy()); click('mapback', () => this.closeMap()); click('mapdrop', () => this.pickSoldier(this.recon.hover)); click('quit', () => this.quit()); click('tomenu', () => this.quit()); click('again', () => this.send({ t: 'next' }));
    for (const [id, k] of [['sens', 'sens'], ['fov', 'fov'], ['vol', 'vol']]) { $(id).value = S[k]; $(id).addEventListener('input', () => { S[k] = +$(id).value; if (k === 'vol') this.sound.setVolume(S.vol); this.save(); }); }
    const size = () => document.body.style.setProperty('--bs', S.size); size(); $('size').value = S.size; $('size').addEventListener('input', () => { S.size = +$('size').value; size(); this.save(); }); for (const k of ['aimHold', 'assist']) { $(k).value = S[k]; $(k).addEventListener('change', () => { S[k] = +$(k).value; this.inp.alt = false; this.save(); }); }
    $('quality').value = this.gfx.qName; $('quality').addEventListener('change', () => { S.quality = $('quality').value; this.save(); this.gfx.dyn = 1; this.gfx.setQuality(S.quality); });
    $('strikes').innerHTML = STRIKES.map((k, i) => `<div class="stk" data-k="${k}"><kbd>${i + 3}</kbd>${POWERS[k].name}<small></small></div>`).join('');
    $('mapstrikes').innerHTML = STRIKES.map(k => `<button data-k="${k}">${POWERS[k].name}<small></small></button>`).join(''); $('mapstrikes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) this.callPower(b.dataset.k); });
  }
  cb() { return { onEvent: e => this.event(e), onSnap: b => this.view.push(b, performance.now() / 1000), onLobby: n => { this.names = n; this.squadUi(); }, onStart: () => { this.started = true; this.squadUi(); }, onLost: () => { if (!this.net) return; this.quit(); $('menumsg').textContent = 'Lost the connection to the host.'; } }; }
  openArmory(host) { this.isHost = host; this.started = false; this.cls = this.cls ?? 0; this.state = 'armory'; $('menu').hidden = true; $('over').hidden = true; $('armory').hidden = false; this.armory(); this.squadUi(); this.save(); }
  squadUi() {
    const el = $('squad'); if (!el || $('armory').hidden) return; el.textContent = '';
    if (this.code) { const p = document.createElement('div'); p.append('Code'); const b = document.createElement('b'); b.textContent = this.code; p.append(b); const c = document.createElement('button'); c.textContent = 'Copy invite link'; c.onclick = async () => { const u = new URL(location.href); u.search = '?join=' + this.code; const br = params.get('broker'); if (br) u.search += '&broker=' + br; try { await navigator.clipboard.writeText(u.href); c.textContent = 'Copied'; } catch { c.textContent = u.href; } }; p.append(c); const l = document.createElement('p'); l.textContent = 'Squad: ' + (this.names || []).join(', '); el.append(p, l); }
    $('diff').innerHTML = this.isHost ? Object.entries(DIFFICULTY).map(([k, d]) => `<button data-d="${k}" class="${this.set.diff === k ? 'on' : ''}">${d.name}</button>`).join('') : ''; for (const b of $('diff').children) b.onclick = () => { this.set.diff = b.dataset.d; this.save(); this.squadUi(); this.sound.play('ui'); };
    const d = $('deploy'); d.disabled = !this.isHost && !this.started; d.textContent = this.isHost ? 'Start mission' : this.started ? 'Join mission' : 'Waiting for host';
  }
  armory() {
    const L = this.load, c = L.classes[this.cls], side = this.cls === 4; if (this.cls === 5) { this.armoryGear(); return; } const id = side ? L.side : c.gun, base = side ? resolveGun(L.side) : resolveGun(c.gun, c, L.perks);
    this.armoryTabs(); const pick = PICK;
    const guns = side ? SIDEARMS : CLASSES[this.cls].guns; let h = `<h3>Weapon</h3><div class="duo">${guns.map(g => pick('gun', g, WEAPONS[g].name, WEAPONS[g].kind, g === id)).join('')}</div>`;
    if (!side) for (const [s, t] of [['optic', 'Optic'], ['muzzle', 'Barrel'], ['mag', 'Magazine'], ['grip', 'Grip']]) h += `<h3>${t}</h3><div class="duo">${Object.entries(ATTACHMENTS[s]).map(([k, a]) => pick(s, k, a.name, a.d, c[s] === k)).join('')}</div>`;
    const lo = $('loadout'), sc = lo.scrollTop; lo.innerHTML = h; lo.scrollTop = sc; for (const b of lo.querySelectorAll('.pick')) b.onclick = () => { if (b.dataset.s === 'gun') { if (side) L.side = b.dataset.k; else c.gun = b.dataset.k; } else c[b.dataset.s] = b.dataset.k; this.save(); this.armory(); this.sound.play(b.dataset.s === 'gun' ? 'mag' : 'click'); };
    this.armoryPerks();
    this.armoryStats(base.name, base.kind, [['Damage', base.dmg * base.pellets / 230, Math.round(base.dmg * base.pellets)], ['Fire rate', base.rpm / 2000, base.rpm], ['Range', base.fall[0] / 200, Math.round(base.fall[0]) + ' m'], ['Control', 1 - base.kick / 0.05, Math.round((1 - base.kick / 0.055) * 100)], ['Aim speed', 0.1 / base.ads, base.ads.toFixed(2) + ' s'], ['Reload', 1.1 / base.reload, base.reload.toFixed(1) + ' s'], ['Magazine', base.mag / 180, base.mag]]);
    this.showOff(buildGun(id, side ? {} : c));
  }
  armoryTabs() { $('classes').innerHTML = [...CLASSES.map(k => k.name), 'Sidearm', 'Gear'].map((n, i) => `<button class="${i === this.cls ? 'on' : ''}">${n}</button>`).join(''); [...$('classes').children].forEach((b, i) => { b.onclick = () => { this.cls = i; this.armory(); this.sound.play('ui'); }; }); }
  armoryPerks() {
    const L = this.load, pick = PICK; $('perkn').textContent = `${L.perks.length} of ${PERK_SLOTS}`; $('perks').innerHTML = Object.entries(PERKS).map(([k, p]) => pick('perk', k, p.name, p.d, L.perks.includes(k))).join(''); for (const b of $('perks').children) b.onclick = () => { const k = b.dataset.k; if (L.perks.includes(k)) L.perks = L.perks.filter(p => p !== k); else { if (L.perks.length >= PERK_SLOTS) L.perks.shift(); L.perks.push(k); } this.save(); this.armory(); this.sound.play('ui'); };
  }
  armoryStats(name, kind, rows) { $('guntitle').innerHTML = `${name}<span>${kind}</span>`; $('stats').innerHTML = rows.map(([n, v, t]) => `<div>${n}</div><i><b style="width:${clamp(v, 0.03, 1) * 100}%"></b></i><em>${t}</em>`).join(''); }
  // The model on show between the lists. size: how much of the space it fills.
  showOff(m, size = 0) { this.pvBody.geometry = m.body; this.pvGlow.visible = !!m.glow; if (m.glow) this.pvGlow.geometry = m.glow; m.body.computeBoundingBox(); this.pvBox = m.body.boundingBox; this.pvSpin = 0; this.pvSize = size; }
  // Grenades, launchers and gadgets are yours, whichever soldier you are in.
  armoryGear() {
    const G = this.load.gear, SETS = { nade: ['Grenade', Object.entries(GRENADES)], heavy: ['Launcher', LAUNCHERS.map(k => [k, { ...WEAPONS[k], d: WEAPONS[k].kind }])], gadget: ['Gadget', Object.entries(GADGETS)] }, on = this.gearTab ||= 'nade', k = G[on]; this.armoryTabs(); this.armoryPerks();
    const lo = $('loadout'), sc = lo.scrollTop; lo.innerHTML = Object.entries(SETS).map(([s, [t, list]]) => `<h3>${t}</h3>${list.map(([q, o]) => PICK(s, q, o.name, o.d, G[s] === q)).join('')}`).join(''); lo.scrollTop = sc; for (const b of lo.querySelectorAll('.pick')) b.onclick = () => { this.gearTab = b.dataset.s; G[b.dataset.s] = b.dataset.k; this.save(); this.armory(); this.sound.play('mag'); };
    const T = on === 'heavy' ? WEAPONS[k] : on === 'nade' ? GRENADES[k] : GADGETS[k], B = BLASTS[T.blast], rows = [['Blast', B.r / 10, B.r + ' m']]; if (!B.stun) rows.unshift(['Damage', B.dmg / 520, B.dmg]); if (B.fire) rows.push(['Burns for', B.fire / 10, B.fire + ' s']); if (B.stun) rows.push(['Stuns for', B.stun / 5, B.stun + ' s']);
    if (k === 'drone') rows.push(['Grenades', 0.5, POWERS.drone.ammo.dbomb], ['Battery', POWERS.drone.time / 60, POWERS.drone.time + ' s']); else rows.push(['You carry', (T.mag ? T.mag + T.spare : T.max) / 12, T.mag ? T.mag + T.spare : T.max]); if (T.mag) rows.push(['Reload', 1.1 / T.reload, T.reload.toFixed(1) + ' s']); rows.push([k === 'drone' ? 'Recharge' : 'One back in', 6 / T.refill, T.refill + ' s']);
    this.armoryStats(T.name, T.kind, rows); this.showOff(on === 'heavy' ? buildGun(k) : { body: this.gear.model(k === 'drone' ? 'droneWhole' : k) }, on === 'heavy' ? 0 : 0.82);
  }
  async deploy() {
    this.wide(); $('deploy').disabled = true; if (this.isHost && !this.net.running) { const m = this.played ? this.roll() : this.map; this.played = true; await this.travel(m); if (!this.net) return; }
    $('armory').hidden = true; this.save(); this.view = new View(); this.me = -1; this.want = null; if (this.isHost && !this.net.running) this.net.start(this.set.name || 'Survivor', this.set.diff, this.map); this.gear.deal(); this.send({ t: 'load', perks: this.load.perks, gear: this.load.gear });
    this.land();
  }
  // The first look at a city: from the map, with what wins and what loses.
  land() { this.intro = this.brief = true; this.openMap(`${this.layout.city.name} is surrounded. Pick a blue dot to drop into that soldier.`); }
  // What wins and what loses, once you have your feet on the ground.
  briefing() { if (!this.brief) return; this.brief = false; this.banner(`${this.layout.city.name} is surrounded`, `Win: burn all 4 nests, or hold until the last helicopter leaves. Lose ${this.layout.points[CENTER].name} and it is over.`, '#1f8dff', 7); }
  quit() { this.powers.end(false); this.gear.clear(); this.net?.close(); this.net = null; this.me = -1; this.state = 'menu'; this.code = null; this.recon.show(false); this.view = new View(); this.rag.list = []; for (const id of ['hud', 'maphead', 'air', 'touch', 'pause', 'over', 'armory']) $(id).hidden = true; $('menu').hidden = false; document.exitPointerLock?.(); this.vm.root.visible = false; }
  pause(fromMenu) { this.paused = true; $('pause').hidden = false; $('quit').hidden = !!fromMenu; $('pausetitle').textContent = fromMenu ? 'Settings' : this.net && this.names?.length > 1 ? 'Menu' : 'Paused'; $('resume').textContent = fromMenu ? 'Done' : 'Resume'; this.net?.pause(true); this.inp.fire = this.inp.alt = false; this.keys = {}; }
  resume() { this.paused = false; $('pause').hidden = true; this.net?.pause(false); if (['play', 'fly', 'power'].includes(this.state)) this.lock(); }
  lock() { if (this.touch) return; const p = $('gl').requestPointerLock?.(); p?.catch?.(() => { this.noLock = true; }); }

  // ---- input ---------------------------------------------------------------------------------
  input() {
    const live = () => !this.paused && ['play', 'power'].includes(this.state);
    addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') return; if (['Tab', 'Space', 'KeyM'].includes(e.code)) e.preventDefault(); if (e.repeat) return; this.keys[e.code] = true;
      if (e.code === 'Escape') { if (this.state === 'map') this.closeMap(); else if (this.noLock && this.net && !this.paused && this.state !== 'armory') this.pause(); else if (this.paused) this.resume(); return; }
      if (this.paused) return;
      if (e.code === 'KeyM' || e.code === 'Tab') { if (this.state === 'play') this.openMap(); else if (this.state === 'map') this.closeMap(); }
      const n = +(e.code.match(/^Digit(\d)$/)?.[1] || 0); if (this.state === 'power') { this.inp.num = n; if (e.code === 'KeyE') this.powers.home(); return; }
      if (this.state !== 'play') { if (this.state === 'map' && n >= 3 && n <= 5) this.callPower(STRIKES[n - 3]); return; }
      if (e.code === 'KeyR') this.reload(); if (e.code === 'KeyG') this.throwNade(); if (e.code === 'KeyF') this.heavy(); if (e.code === 'KeyE') this.useGadget(); if (e.code === 'KeyX') this.gear.blow(); if (e.code === 'KeyQ') this.swap(this.slot === 0 ? 1 : 0); if (n === 1 || n === 2) this.swap(n - 1); if (n >= 3 && n <= 5) this.callPower(STRIKES[n - 3]); if (e.code === 'Space') this.freshJump = true;
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; }); addEventListener('blur', () => { this.keys = {}; this.inp.fire = this.inp.alt = false; });
    addEventListener('mousemove', e => { if (live() && (document.pointerLockElement || this.noLock)) { this.inp.dx += clamp(e.movementX, -400, 400); this.inp.dy += clamp(e.movementY, -400, 400); } });
    addEventListener('mousedown', e => { if (e.target.closest?.('button, section, #map')) return; if (live() && !document.pointerLockElement && !this.noLock && !this.touch) { this.lock(); return; } if (e.button === 0) { this.inp.fire = true; this.inp.firePressed = true; } if (e.button === 2) { this.inp.alt = true; this.inp.altPressed = true; } });
    addEventListener('mouseup', e => { if (e.button === 0) this.inp.fire = false; if (e.button === 2) this.inp.alt = false; }); addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('wheel', e => { if (live()) { this.inp.wheel = Math.sign(e.deltaY); if (this.state === 'play') this.swap((this.slot + (e.deltaY > 0 ? 1 : 2)) % 3); } }, { passive: true });
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !this.noLock && !this.touch && live()) this.pause(); });
    addEventListener('beforeunload', e => { if (this.net && this.state !== 'armory' && this.state !== 'menu') e.preventDefault(); });
    // Whichever you used last, a finger or a mouse, decides the controls
    addEventListener('pointerdown', e => this.useTouch(e.pointerType !== 'mouse'), true); if (matchMedia('(hover: none) and (pointer: coarse)').matches) this.useTouch(true);
  }
  useTouch(v) {
    if (this.touch === v) return; this.touch = v; document.body.classList.toggle('touchy', v); $('touch').hidden = !v || !['play', 'power'].includes(this.state); $('senslabel').textContent = v ? 'Look speed' : 'Mouse speed'; if (!v) this.pad.reset();
    $('fulltip').hidden = !(v && /iPhone|iPod/.test(navigator.userAgent) && !navigator.standalone);
  }
  // Android can go full screen and turn sideways by itself. iPhones only do that from the Home Screen.
  async wide() { if (!this.touch || document.fullscreenElement || !document.documentElement.requestFullscreen) return; try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation.lock('landscape'); } catch { /* not allowed here */ } }

  // Help for thumbs: aiming slows down over a zombie, drifts toward it, and jumps to it when you raise the sight.
  assist(dt) {
    const m = this.mover, I = this.inp; this.snapT = Math.max(0, (this.snapT || 0) - dt); this.slow = 1; if (!this.touch || !this.set.assist) return;
    const snap = this.snapT > 0, cone = snap ? 0.16 : lerp(0.1, 0.065, this.ads); let best = null, bs = cone;
    for (const z of this.view.zombies.values()) {
      const dx = z.x - m.x, dz = z.z - m.z, d = Math.hypot(dx, dz); if (d < 1 || d > 60 || z.dead) continue; const y = angDiff(m.yaw, Math.atan2(-dx, -dz)); if (Math.abs(y) > cone + 0.4 / d) continue;
      const s = ZTYPES[z.type].scale, pit = h => Math.atan2(z.y + h * s - m.eyeY, d), p = clamp(m.pitch, pit(0.9), pit(1.62)) - m.pitch, off = Math.max(0, Math.abs(y) - 0.2 * s / d), a = Math.hypot(off, p); if (a >= bs) continue;
      if (!this.world.los(m.x, m.eyeY, m.z, z.x, z.y + 1.3 * s, z.z)) continue; bs = a; best = [y, p, a];
    }
    if (!best) return; const [y, p, a] = best, near = 1 - a / cone; this.slow = 1 - 0.45 * near;
    if (snap || I.fire || this.pad.looking || this.pad.move[0] || this.pad.move[1]) { const r = (snap ? 3.4 : I.fire ? 0.75 : 0.4) * (snap ? 1 : near) * dt; m.yaw += clamp(y, -r, r) * Math.min(1, snap ? 1 : 0.35 + a / cone); m.pitch += clamp(p, -r, r); }
  }

  // ---- map and the flight between soldiers -----------------------------------------------------
  openMap(msg) { this.powers.end(); this.state = 'map'; this.recon.view = this.view; this.recon.show(true); $('maphead').hidden = false; this.pad.reset(); if (this.touch) this.recon.select(this.suggest()); $('mapmsg').textContent = msg || 'Pick a blue dot to switch to that soldier.'; $('mapback').hidden = this.me < 0; $('hud').hidden = true; $('touch').hidden = true; this.inp.fire = this.inp.alt = false; this.keys = {}; document.exitPointerLock?.(); this.sound.play('click'); }
  // Phones pick in two steps, because thumbs are bigger than dots. It starts on someone near the weakest point.
  suggest() { const V = this.view, need = V.role.map((r, i) => i).filter(i => V.role[i] === 'def').sort((a, b) => V.points[a].prog - V.points[b].prog)[0] ?? 12, P = this.layout.points[need]; let b = -1, bd = 1e9; for (const s of V.soldiers) { if (s.hp <= 0 || s.ctrl >= 0 || s.id === this.me || !s.h.length) continue; const d = Math.hypot(s.x - P.x, s.z - P.z); if (d < bd) { bd = d; b = s.id; } } return b; }
  mapSelect(i) { const b = $('mapdrop'), s = this.view.soldiers[i]; b.hidden = !this.touch || i < 0 || this.state !== 'map'; if (b.hidden) return; b.textContent = s.ctrl >= 0 && i !== this.me ? `${this.view.roster(i)} is taken` : `${i === this.me ? 'Back to' : 'Drop in as'} ${this.view.roster(i)}`; const n = document.createElement('small'); n.textContent = `${CLASSES[this.view.cls(i)].name}${s.y > 5 ? ' on a rooftop' : ''}`; b.append(n); }
  closeMap() { if (this.me < 0) return; this.state = 'play'; this.recon.show(false); $('maphead').hidden = true; $('hud').hidden = false; $('touch').hidden = !this.touch; this.lock(); }
  pickSoldier(i) {
    const s = this.view.soldiers[i]; if (!s || s.hp <= 0 || this.want != null) return; if (i === this.me) { this.closeMap(); return; }
    if (s.ctrl >= 0) { $('mapmsg').textContent = `${this.view.roster(i)} is taken by ${this.view.name(s.ctrl)}. Pick someone else.`; this.sound.play('click'); return; }
    this.want = i; this.send({ t: 'poss', id: i }); this.lock(); clearTimeout(this.wantT); this.wantT = setTimeout(() => { this.want = null; }, 3000);
  }
  startFlight(m) { // zoom out in steps, slide across the city, zoom back in
    const cam = this.gfx.camera, from = this.me >= 0 ? new THREE.Vector3(this.mover.x, this.mover.eyeY, this.mover.z) : this.intro ? new THREE.Vector3(0, 330, 0) : cam.position.clone();
    this.me = m.id; this.want = null; this.state = 'fly'; this.recon.show(false); $('maphead').hidden = true; this.vm.root.visible = false;
    const to = new THREE.Vector3(m.x, m.y, m.z), d = Math.hypot(to.x - from.x, to.z - from.z), lv = d < 45 ? [24, 74] : [24, 84, 225], q0 = this.intro ? new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)) : cam.quaternion.clone(); this.intro = false; const down = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), K = []; let y0 = from.y;
    const f = new THREE.Vector3(from.x, 0, from.z), g = new THREE.Vector3(to.x, 0, to.z), base = Math.max(0, to.y);
    for (const h of lv) { if (h <= y0) continue; K.push({ d: 0.3, hold: 0.13, a: f, b: f, y0, y1: h, q0: K.length ? down : q0, q1: down }); y0 = h; }
    K.push({ d: 0.55 + Math.min(0.65, d / 420), hold: 0.06, a: f, b: g, y0, y1: Math.max(...lv), q0: down, q1: down, pan: true }); y0 = Math.max(...lv);
    for (const h of [...lv].reverse().slice(1)) { K.push({ d: 0.3, hold: 0.13, a: g, b: g, y0, y1: h + base, q0: down, q1: down }); y0 = h + base; }
    const face = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, m.yaw, 0, 'YXZ')), back = new THREE.Vector3(to.x + Math.sin(m.yaw) * 2.7, 0, to.z + Math.cos(m.yaw) * 2.7), h = this.world.raycast(to.x, to.y + 1.9, to.z, Math.sin(m.yaw), 0.05, Math.cos(m.yaw), 3); if (h.any) back.lerpVectors(g, back, Math.max(0.1, (h.t - 0.3) / 2.7));
    K.push({ d: 0.62, hold: 0.18, a: g, b: back, y0, y1: to.y + 2.15, q0: down, q1: face }); K.push({ d: 0.34, hold: 0, a: back, b: g, y0: to.y + 2.15, y1: to.y + 1.62, q0: face, q1: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, m.yaw, 0, 'YXZ')), soft: true });
    this.fly = { K, i: -1, t: 1e9, m }; this.mover.place(m.x, m.y, m.z, m.yaw); this.equipFor(m.id); $('hud').hidden = true;
  }
  stepFlight(dt) {
    const F = this.fly, cam = this.gfx.camera; F.t += dt; let k = F.K[F.i];
    if (!k || F.t >= k.d + k.hold) { F.i++; F.t = 0; k = F.K[F.i]; if (!k) { this.state = 'play'; this.fly = null; $('hud').hidden = false; $('touch').hidden = !this.touch; this.vm.eq = 1; this.gfx.final.uniforms.warp.value = 0; this.lock(); this.briefing(); return; } this.sound.play(k.soft ? 'click' : 'whoosh'); }
    const t = clamp(F.t / k.d, 0, 1), e = k.pan || k.soft ? smooth(t) : ease(t); cam.position.lerpVectors(k.a, k.b, e); cam.position.y = lerp(k.y0, k.y1, e); cam.quaternion.slerpQuaternions(k.q0, k.q1, Math.min(1, e * 1.05));
    this.gfx.final.uniforms.warp.value = k.pan ? 0.03 * Math.sin(t * Math.PI) : k.soft ? 0 : 0.2 * Math.pow(1 - t, 2); this.fov = lerp(k.soft ? 60 : 55, k.soft ? this.set.fov : 55, e);
  }

  // ---- strikes ---------------------------------------------------------------------------------
  supply() { return this.view.meta?.pl.find(p => p.id === this.net?.id)?.u ?? 0; }
  callPower(k) { if (this.powers.active || this.me < 0 || !['play', 'map'].includes(this.state)) { if (this.state === 'map' && this.me < 0) $('mapmsg').textContent = 'Drop into a soldier first, then call the strike.'; return; } if (this.supply() < POWERS[k].cost) { const t = `${POWERS[k].name} needs ${POWERS[k].cost} supply. Kill zombies to earn more.`; if (this.state === 'map') $('mapmsg').textContent = t; else this.hint(t); this.sound.play('click'); return; } this.send({ t: 'power', k }); }
  // Drone, C4 or claymore, whichever is in your pack.
  useGadget() {
    if (this.state !== 'play') return; const k = this.load.gear.gadget, p = this.gear.gadget; if (k !== 'drone') { this.gear.plant(); return; }
    if (p.n <= 0) { this.hint(`${p.name}: battery ready in ${this.gear.wait(p)} s`); this.sound.play('click'); return; } this.send({ t: 'power', k });
  }
  powerStart(k) { if (this.state === 'map') { this.recon.show(false); $('maphead').hidden = true; } this.state = 'power'; this.lock(); $('hud').hidden = true; $('air').hidden = false; $('touch').hidden = !this.touch; this.inp.fire = this.inp.alt = false; this.vm.root.visible = false; $('airname').textContent = POWERS[k].name; $('airhelp').textContent = { f35: 'Mouse steers, up and down moves the target\nW and S set speed\nLeft click drops a bomb on the red target', cruise: 'Mouse steers\nLeft click detonates early', gunship: 'Mouse aims, W A S D moves the orbit\nRight click or 1 2 3 changes gun\nHold Shift to zoom', drone: '' /* in its video */ }[k]; this.warp = 0.35; if (k === 'drone') this.gear.gadget.n = 0; this.powers.begin(k, this.mover.x, this.mover.z, this.mover.yaw); }
  powerDone() { $('air').hidden = true; this.gfx.final.uniforms.thermal.value = U.uHeat.value = 0; if (this.state !== 'power') return; if (this.me >= 0) { this.state = 'play'; $('hud').hidden = false; this.warp = 0.3; this.sound.play('whoosh'); this.vm.eq = 1; } }

  // ---- shooting --------------------------------------------------------------------------------
  equipFor(id) {
    const c = this.load.classes[this.view.cls(id)], P = this.load.perks; const H = this.load.gear.heavy; this.guns = [resolveGun(c.gun, c, P), resolveGun(this.load.side, {}, P), resolveGun(H, {}, P)]; this.models = [buildGun(c.gun, c), buildGun(this.load.side), buildGun(H)]; this.empty = buildGun(H, { spent: true }); this.ammo = [this.guns[0].mag, this.guns[1].mag, this.gear.heavy.loaded]; this.slot = 0; this.fireCd = 0; this.reloadT = -1; this.ads = 0; this.bloom = 0; this.recoil = 0; this.spin = 0; this.back = 0; this.vm.equip(this.guns[0], this.models[0]);
    const w = $('who'); w.textContent = this.view.roster(id); const sp = document.createElement('span'); sp.textContent = CLASSES[this.view.cls(id)].name; w.append(sp); this.hudGun();
  }
  get gun() { return this.guns[this.slot]; }
  swap(i) {
    if (this.state !== 'play' || i === this.slot) return; const H = this.gear.heavy; if (i === 2 && !this.ammo[2] && H.n <= 0) { this.hint(`${H.name}: next round in ${this.gear.wait(H)} s`); this.sound.play('click'); return; }
    if (this.slot !== 2) this.back = this.slot; this.slot = i; this.reloadT = -1; this.vm.equip(this.gun, i === 2 && !this.ammo[2] ? this.empty : this.models[i]); this.fireCd = this.gun.swap || 0.35; this.sound.play('mag'); this.hudGun();
  }
  heavy() { this.swap(this.slot === 2 ? this.back : 2); } // launcher out, and back to the gun you had
  reload() { if (this.state !== 'play' || this.reloadT >= 0 || this.ammo[this.slot] >= this.gun.mag || (this.slot === 2 && this.gear.heavy.n <= 0)) return; this.reloadT = 0; this.sound.play('mag'); setTimeout(() => this.reloadT >= 0 && this.sound.play('mag'), this.gun.reload * 650); }
  loaded() { if (this.slot !== 2) { this.ammo[this.slot] = this.gun.mag; return; } const H = this.gear.heavy, n = Math.min(this.gun.mag - this.ammo[2], H.n); H.n -= n; H.loaded = this.ammo[2] += n; this.vm.show(this.models[2]); }
  throwNade() { if (this.state !== 'play' || !this.gear.throwNade()) return; this.sound.play('jump'); this.vm.kick = 0.8; this.hudPack(); }
  // Launchers: something you can watch fly, sent to where the sights point.
  launch(o, mz, f, sp) {
    const G = this.gun, m = this.mover, a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * sp, d = new THREE.Vector3(f.x + Math.cos(m.yaw) * Math.cos(a) * r, f.y + Math.sin(a) * r, f.z - Math.sin(m.yaw) * Math.cos(a) * r).normalize(), w = this.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 160).t, t = Math.min(w, this.hitZombies(o, d, w)[0]?.t ?? w), at = [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t], near = this.world.raycast(o.x, o.y, o.z, f.x, f.y, f.z, 0.9).any;
    this.gear.heavy.loaded = this.ammo[2]; this.gear.launch(G, near ? [o.x, o.y, o.z] : mz, at); this.send({ t: 'shot', w: WEAPON_IDS.indexOf(G.id), e: at.map(v => +v.toFixed(1)) }); this.sound.play('launch', null, null, { w: G.id }); this.vm.fire(G.kick); if (!this.ammo[2]) this.vm.show(this.empty); this.fx.shake = Math.min(1, this.fx.shake + 0.35);
    if (G.shot === 'rocket') for (let i = 0; i < 12; i++) { const v = 4 + Math.random() * 9; this.fx.p({ x: m.x - f.x * 0.9, y: m.eyeY - 0.05 - f.y * 0.9, z: m.z - f.z * 0.9, vx: -f.x * v + (Math.random() - 0.5) * 3, vy: -f.y * v + (Math.random() - 0.3) * 2, vz: -f.z * v + (Math.random() - 0.5) * 3, life: 0.6 + Math.random() * 1.1, size: 0.5, grow: 2.2, type: 0, r: 0.3, g: 0.31, b: 0.34, a: 0.6, drag: 2.4 }); } // backblast
    this.fx.light(m.x + f.x, m.eyeY, m.z + f.z, 0xffb070, 40, 16, 18); this.recoil += G.kick * (1 - this.ads * 0.3); this.hudGun();
  }

  // Ray against the horde as drawn on this screen, so what you see is what you hit.
  hitZombies(o, d, max) {
    const out = [], M = this.tmpM ||= new THREE.Matrix4(), v = this.tmpV ||= new THREE.Vector3();
    for (const e of this.view.zombies.values()) {
      if (e.slot < 0 || e.dead) continue; const H = this.actors.z, s = ZTYPES[e.type].scale, cx = e.x - o.x, cy = e.y + 0.95 * s - o.y, cz = e.z - o.z, t = cx * d.x + cy * d.y + cz * d.z; if (t < -1 || t > max + 1) continue; const r = 1.35 * s; if (cx * cx + cy * cy + cz * cz - t * t > r * r) continue;
      H.read(e.slot, BONE.head, M); v.set(0, 0.17, 0).applyMatrix4(M); const hx = v.x - o.x, hy = v.y - o.y, hz = v.z - o.z, ht = hx * d.x + hy * d.y + hz * d.z, hd = hx * hx + hy * hy + hz * hz - ht * ht, hr = 0.165 * s; if (ht > 0 && hd < hr * hr && ht < max) { out.push({ e, t: ht - Math.sqrt(hr * hr - hd), head: true }); continue; }
      const w = this.tmpW ||= new THREE.Vector3(), br = 0.27 * s * (e.type === 2 ? 1.35 : 1); H.read(e.slot, BONE.chest, M); v.set(0, 0.3, 0).applyMatrix4(M); H.read(e.slot, BONE.hips, M); w.setFromMatrixPosition(M); // feet to hips, then hips to shoulders, so hunched ones are hit where you see them
      const t2 = Math.min(rodHit(o, d, w, v, br), rodHit(o, d, { x: e.x, y: e.y + 0.1, z: e.z }, w, br)); if (t2 < max) out.push({ e, t: Math.max(0.05, t2 - br * 0.7), head: false });
    }
    return out.sort((a, b) => a.t - b.t);
  }
  shoot() {
    const G = this.gun, m = this.mover; this.ammo[this.slot]--; this.fireCd += 60 / G.rpm; const o = { x: m.x, y: m.eyeY, z: m.z }, moving = clamp(m.speed / 9, 0, 1), sp = lerp(G.spread * (1 + moving * 0.7 + (m.ground ? 0 : 0.8)) + this.bloom, G.adsSpread * (1 + moving * 0.35) + this.bloom * 0.15, smooth(this.ads)) * (this.keys.ShiftLeft || this.keys.KeyC ? 0.8 : 1);
    const acc = new Map(); let end = null; const cp = Math.cos(m.pitch + this.recoil), f = { x: -Math.sin(m.yaw) * cp, y: Math.sin(m.pitch + this.recoil), z: -Math.cos(m.yaw) * cp }, rx = Math.cos(m.yaw), rz = -Math.sin(m.yaw);
    const mz = [m.x + f.x * 0.7 + rx * 0.13 * (1 - this.ads), m.eyeY + f.y * 0.7 - 0.12 * (1 - this.ads) - 0.03, m.z + f.z * 0.7 + rz * 0.13 * (1 - this.ads)];
    if (G.shot) { this.launch(o, mz, f, sp); return; }
    for (let i = 0; i < G.pellets; i++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * sp, u = Math.cos(a) * r, w = Math.sin(a) * r, d = new THREE.Vector3(f.x + rx * u, f.y + w, f.z + rz * u).normalize(), h = this.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, 400), max = h.t, any = h.any, n = [h.nx, h.ny, h.nz]; const hits = this.hitZombies(o, d, max); let left = G.pierce, stop = max, k = 1;
      for (const q of hits) { if (left-- <= 0) break; const fall = clamp(1 - (q.t - G.fall[0]) / (G.fall[1] - G.fall[0]), 0.3, 1), dmg = G.dmg * k * fall * (q.head ? G.head : 1); const c = acc.get(q.e) || { d: 0, h: false }; c.d += dmg; c.h ||= q.head; acc.set(q.e, c); k *= 0.7; const p = [o.x + d.x * q.t, o.y + d.y * q.t, o.z + d.z * q.t]; this.fx.blood(p[0], p[1], p[2], d.x, d.z, G.pellets > 1 ? 3 : 7, q.e.type === 3 || q.e.type === 4); if (left <= 0) stop = q.t; }
      if (stop === max && any) { const p = [o.x + d.x * max, o.y + d.y * max, o.z + d.z * max]; this.fx.sparks(...p, ...n, G.pellets > 1 ? 2 : 5); this.fx.decal(...p, ...n, G.dmg > 100 ? 0.3 : 0.15, 0.004, 0.005, 0.007); }
      const e = [o.x + d.x * stop, o.y + d.y * stop, o.z + d.z * stop]; end = e; if (i % 3 === 0) this.fx.tracer(mz, e, [2.4, 5.5, 12], G.dmg > 100 ? 0.035 : 0.013, G.dmg > 100 ? 600 : 300);
    }
    if (acc.size) { const h = []; let head = false; for (const [e, c] of acc) { h.push([e.id, Math.round(c.d), c.h ? 1 : 0, +f.x.toFixed(2), +f.z.toFixed(2)]); e.flash = 1; head ||= c.h; } this.send({ t: 'hit', h, w: G.id, burn: G.burn }); this.hitT = 0.16; this.hitHead = head; this.sound.play('hit', null, null, { head }); this.sound.play('squish'); }
    this.send({ t: 'shot', w: WEAPON_IDS.indexOf(G.id) | (G.quiet ? 64 : 0), e: end.map(v => +v.toFixed(1)) });
    this.sound.play('shot', null, null, { w: G.id, quiet: G.quiet }); this.vm.fire(G.kick); if (!G.quiet) this.fx.light(m.x + f.x, m.eyeY, m.z + f.z, 0xffb070, 26, 24, 15);
    const kick = G.kick * (1 - this.ads * 0.3) * (this.keys.ShiftLeft ? 0.75 : 1); this.recoil += kick; m.yaw += (Math.random() - 0.5) * kick * 0.7; this.bloom = Math.min(G.spread * 1.6, this.bloom + G.spread * 0.16); this.hudGun();
  }

  play(dt) {
    const m = this.mover, k = this.keys, I = this.inp, G = this.gun, S = this.set, cam = this.gfx.camera;
    const zoom = lerp(1, Math.tan(G.fov * Math.PI / 360) / Math.tan(S.fov * Math.PI / 360), this.ads), sens = 0.0022 * S.sens * zoom * (this.slow || 1); m.yaw -= I.dx * sens; m.pitch = clamp(m.pitch - I.dy * sens, -1.53, 1.53);
    this.assist(dt); const back = this.recoil * (1 - Math.exp(-dt * 9)); this.recoil -= back; m.pitch = clamp(m.pitch + back * 0.28, -1.53, 1.53); this.bloom *= Math.exp(-dt * 7);
    const duck = !!(k.ShiftLeft || k.ShiftRight || k.KeyC), mv = { f: clamp((k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + this.pad.move[1], -1, 1), r: clamp((k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.pad.move[0], -1, 1), jump: !!k.Space, fresh: this.freshJump, duck }; this.freshJump = false;
    const wantAds = I.alt && this.reloadT < 0; m.update(dt, mv, G.move * CLASSES[this.view.cls(this.me)].speed * (1 - this.ads * 0.28), this.load.perks, e => this.sound.play(e === 'land' ? 'step' : e));
    this.ads = clamp(this.ads + (wantAds ? dt : -dt) / G.ads, 0, 1);
    if (this.reloadT >= 0) { this.reloadT += dt; if (this.slot === 2 && this.reloadT > G.reload * 0.5) this.vm.show(this.models[2]); if (this.reloadT >= G.reload) { this.reloadT = -1; this.loaded(); this.sound.play('click'); this.hudGun(); } }
    this.fireCd = Math.max(this.fireCd - dt, I.fire && G.auto ? -dt : 0); if (G.spin) this.spin = clamp(this.spin + (I.fire || I.alt ? dt : -dt * 1.5) / G.spin, 0, 1);
    if ((G.auto || this.touch ? I.fire || I.firePressed : I.firePressed) && this.reloadT < 0 && (!G.spin || this.spin >= 1)) { let n = 0; while (this.fireCd <= 0 && this.ammo[this.slot] > 0 && n++ < 4) { this.shoot(); I.firePressed = false; if (!G.auto) break; } }
    if (this.ammo[this.slot] <= 0 && this.reloadT < 0 && this.fireCd <= 0.02) { if (this.slot === 2 && this.gear.heavy.n <= 0) this.heavy(); else this.reload(); }
    const sh = this.fx.shake; cam.position.set(m.x, m.eyeY, m.z); cam.rotation.set(m.pitch + this.recoil + (Math.random() - 0.5) * sh * 0.05, m.yaw + (Math.random() - 0.5) * sh * 0.05, (m.slide > 0 ? 0.045 : 0) + (Math.random() - 0.5) * sh * 0.04 - mv.r * 0.008, 'YXZ'); this.fov = lerp(lerp(S.fov, G.fov, smooth(this.ads)) + (m.speed > 8.5 ? Math.min(6, (m.speed - 8.5) * 1.4) : 0) * (1 - this.ads), this.fov, Math.exp(-dt * 20));
    this.vm.root.visible = true; this.vm.update({ dt, ads: smooth(this.ads), speed: m.speed, grounded: m.ground, slide: m.slide > 0, lookX: I.dx / Math.max(dt, 0.004) / 60, lookY: I.dy / Math.max(dt, 0.004) / 60, reload: this.reloadT >= 0 ? this.reloadT / G.reload : -1, time: this.time });
  }
  sendState(busy) { const m = this.mover; let f = 0; if (m.speed > 0.6) f |= FLAG.MOVING; if (m.h < 1.5 || this.powers.active?.k === 'drone') f |= FLAG.CROUCH; /* kneels over the controller */ if (!m.ground) f |= FLAG.AIR; if (this.reloadT >= 0) f |= FLAG.RELOAD; if (busy) f |= FLAG.BUSY; if (this.gun?.quiet) f |= FLAG.QUIET; this.send({ t: 'st', id: this.me, x: +m.x.toFixed(2), y: +m.y.toFixed(2), z: +m.z.toFixed(2), w: +m.yaw.toFixed(3), p: +m.pitch.toFixed(3), f, g: WEAPON_IDS.indexOf(this.gun?.id || 'rifle') }); }

  // ---- events from the simulation --------------------------------------------------------------
  event(e) {
    const V = this.view, S = this.sound, my = this.net?.id, Z = e.id != null ? V.zombies.get(e.id) : null;
    switch (e.t) {
      case 'welcome': this.idx = e.idx; this.match = e.n; this.travel(e.map).then(() => { if (this.state === 'map') this.recon.resize(); }); this.send({ t: 'load', perks: this.load.perks, gear: this.load.gear }); if (e.over) this.showOver(e.over); break;
      case 'meta': V.meta = e; V.wave = e.wave; this.hudMeta(); break;
      case 'poss': clearTimeout(this.wantT); this.startFlight(e); break;
      case 'possNo': this.want = null; $('mapmsg').textContent = 'That soldier just got taken. Pick another.'; break;
      case 'zd': {
        V.dead.add(e.id); const mine = e.p === my; if (Z) { V.zombies.delete(e.id); Z.dead = true; this.dying.push([Z, e]); }
        if (mine) { this.killT = 0.3; if (this.powers.active?.ending) this.powers.active.kills++; S.play('kill', null, null, { head: e.h }); if (e.k > 1 || e.h) this.feed(`${e.h ? 'Headshot, ' : ''}${ZTYPES[e.k].name} down`); } else if (Z && Math.random() < 0.4) S.play('squish', e.x, e.z); break; }
      case 'sd': { const s = V.soldiers[e.id]; this.dying.push([{ ...s, soldier: true }, e]); if (e.p === my) this.died(e); else { S.play('hurt', e.x, e.z); if (e.p) this.feed(`${V.meta?.pl.find(p => p.id === e.p)?.n || 'Teammate'} is down`); } break; }
      case 'af': for (const [sid, zid, hit] of e.s) { const s = V.soldiers[sid], z = V.zombies.get(zid); if (!s || !z) continue; const g = CLASSES[s.cls].gun, a = this.muzzleOf(s), j = hit ? 0.15 : 1.1, b = [z.x + (Math.random() - 0.5) * j, z.y + 1.1 + (Math.random() - 0.5) * j, z.z + (Math.random() - 0.5) * j]; s.kick = 1; this.fx.tracer(a, b, [1.6, 3.6, 8], 0.014); const near = Math.hypot(s.x - S.pos.x, s.z - S.pos.z); if (near < 60) this.fx.muzzle(...a, g === 'sniper' ? 1.5 : 0.8); if (hit) { z.flash = 0.7; if (near < 60) this.fx.blood(...b, (b[0] - a[0]) * 0.03, (b[2] - a[2]) * 0.03, 3, z.type === 3 || z.type === 4); } if (near < 130) S.play('shot', s.x, s.z, { w: g }); } break;
      case 'shot': { if (e.p === my || e.s < 0) break; const s = V.soldiers[e.s], w = WEAPON_IDS[e.w & 63] || 'rifle', a = this.muzzleOf(s); s.kick = 1; this.fx.muzzle(...a, 1, !!(e.w & 64)); if (WEAPONS[w].shot) { S.play('launch', s.x, s.z, { w }); break; } this.fx.tracer(a, e.e, [2.4, 5.5, 12], 0.016); S.play('shot', s.x, s.z, { w, quiet: !!(e.w & 64) }); break; }
      case 'throw': if (e.p !== my && Array.isArray(e.a) && Array.isArray(e.v)) if (e.k === 'jdam') this.powers.bomb(e.a, e.v); else this.gear.toss(e.k, e.a, e.v, false); break;
      case 'place': this.gear.place(e); break;
      case 'gone': this.gear.gone(e.id); break;
      case 'boom': this.powers.spent(e); this.fx.explosion(e.x, e.y, e.z, e.r, e.k, this.gfx.camera.position); if (e.k === 'stun') S.play('stun', e.x, e.z); else if (e.k === 'thermite') { this.rag.blast(e.x, e.y, e.z, e.r, 6); S.play('sizzle', e.x, e.z); } else if (e.r > 3) { this.rag.blast(e.x, e.y, e.z, e.r * 1.2, 9 + e.r); S.play('boom', e.x, e.z, { r: e.r }); } else if (Math.random() < 0.35) S.play('thump', e.x, e.z); break;
      case 'hurt': this.hurtT = Math.min(1, this.hurtT + 0.35 + e.d / 60); this.fx.shake = Math.min(1, this.fx.shake + 0.3); this.dirs.push({ x: e.x, z: e.z, t: 1 }); S.play('hurt'); this.hp = e.hp; break;
      case 'mut': if (Z) { Z.morph = 1; Z.type = e.k; Z.evo = true; } this.fx.mutate(e.x, e.y, e.z); S.play('mutate', e.x, e.z); break;
      case 'strain': setTimeout(() => this.banner(`New strain: ${ZTYPES[e.k].name}`, ZTYPES[e.k].tip, '#3dff1e', 3.6), 3800 * (this.strainQ = ((this.strainQ || 0) + 1) % 3 + 1)); break;
      case 'scream': this.fx.scream(e.x, e.z); S.play('scream', e.x, e.z); break;
      case 'spit': this.globs.push({ a: e.a, b: e.b, d: e.d, t: 0 }); S.play('spit', e.a[0], e.a[2]); break;
      case 'horde': { this.strainQ = 0; const n = e.at.map(i => SIDES[i].name.toLowerCase()); this.banner('Horde incoming', n.length > 2 ? 'From every side' : `From the ${n.join(' and the ')}`, '#3dff1e', 3.4); S.play('horde'); break; }
      case 'help': { const at = this.layout.points[e.at].name, n = e.ids.map(i => V.roster(i)); for (const i of e.ids) V.soldiers[i].fresh = 12; setTimeout(() => { if (this.net) this.banner(n.length > 1 ? 'Two operators landed' : 'An operator landed', `${n.join(' and ')} landed at ${at} and are yours to switch to`, '#1f8dff', 4); }, 4600); this.feed(`${n.join(' and ')} landed at ${at}`); break; }
      case 'cap': { const h = e.o === 1, P = this.layout.points[e.id]; this.banner(h ? `${P.name} secured` : `${P.name} lost`, h ? '' : 'Zombies are through', h ? '#1f8dff' : '#3dff1e', 2.6); S.play(h ? 'good' : 'bad'); break; }
      case 'front': { const side = SIDES[e.s].name, L = this.layout.points, P = L[e.at].name, next = L[defOf(e.s, e.f)]?.name; if (e.d < 0) this.banner(`${side} side has fallen back`, `Hold ${next}`, '#3dff1e', 4.5); else if (e.f === 0) this.banner(`${P} is burning`, `Nothing more comes from the ${side.toLowerCase()}`, '#1f8dff', 5); else this.banner(`${side} side pushed out`, `Next, ${L[pushOf(e.s, e.f)].name}`, '#1f8dff', 4.5); S.play(e.d > 0 ? 'good' : 'bad'); break; }
      case 'power': if (e.p === my) this.powerStart(e.k); else this.feed(`${V.meta?.pl.find(p => p.id === e.p)?.n || 'Teammate'} is flying the ${POWERS[e.k].name}`); break;
      case 'powerNo': this.hint('That is not ready yet.'); break;
      case 'air': if (e.p !== my) this.powers.remote(e.p, e.k, e.a); break;
      case 'powerEnd': if (e.p === my) { if (this.powers.active && !this.powers.active.ending) this.powers.end(false); } else this.powers.drop(e.p); break;
      case 'over': this.showOver(e); break;
      case 'map': { this.match = e.n; const here = this.state !== 'armory' && this.state !== 'menu'; if (here) { this.powers.end(false); this.me = -1; this.want = null; this.fly = null; this.state = 'over'; } this.travel(e.map).then(() => { $('over').hidden = true; if (!this.net) return; this.view.reset(); this.gear.deal(); if (here) this.land(); }); break; }
      case 'full': this.quit(); $('menumsg').textContent = 'That squad is full.'; break;
    }
  }
  muzzleOf(s) { const y = s.y + 1.32, c = Math.cos(s.pitch); return [s.x - Math.sin(s.yaw) * 0.9 * c + Math.cos(s.yaw) * 0.09, y + Math.sin(s.pitch) * 0.9, s.z - Math.cos(s.yaw) * 0.9 * c - Math.sin(s.yaw) * 0.09]; }
  died(e) { this.powers.end(false); this.me = -1; this.state = 'dead'; this.deadT = 0; this.deadAt = [e.x, e.y, e.z]; $('hud').hidden = true; $('touch').hidden = true; this.vm.root.visible = false; this.sound.play('bad'); }
  showOver(o) {
    this.powers.end(false); this.me = -1; this.state = 'over'; this.recon.show(false); for (const i of ['hud', 'maphead', 'touch', 'air']) $(i).hidden = true; document.exitPointerLock?.(); this.vm.root.visible = false;
    const won = o.how !== 'fallen', hold = this.layout.points[CENTER].name; $('ovt').textContent = won ? 'You won' : 'You lost'; $('ovt').className = won ? 'won' : 'lost';
    $('ovd').textContent = { victory: 'Every nest is burning. You broke out on all four sides and ended it.', evacuated: 'The last helicopter is away, and everyone you kept alive is on it.', fallen: `${hold} has fallen. ${fmt(o.saved)} people made it out because you held.` }[o.how];
    $('ovs').innerHTML = `<div><b>${fmt(o.saved)}</b>saved</div><div class="bad"><b>${fmt(o.lost)}</b>lost</div><div><b>${o.nests ?? 0}/4</b>nests burned</div><div><b>${Math.floor(o.time / 60)}:${String(o.time % 60).padStart(2, '0')}</b>held</div>`; this.nextAt = o.next ? this.time + (o.wait ?? 20) : null; $('ovn').textContent = ''; $('ovn').dataset.to = o.next ? MAPS[o.next.id].name : '';
    const t = $('ovp'); t.innerHTML = '<tr><th>Squad</th><th>Kills</th><th>Points taken</th><th>Deaths</th></tr>'; for (const p of this.view.meta?.pl || []) { const r = t.insertRow(); for (const v of [p.n, p.k, p.c, p.d]) r.insertCell().textContent = v; } $('over').hidden = false; this.sound.play(o.how === 'fallen' ? 'bad' : 'good');
  }

  // ---- HUD -------------------------------------------------------------------------------------
  banner(a, b, glow, sec) { const el = $('banner'); el.firstChild.textContent = a; el.lastChild.textContent = b; el.style.setProperty('--glow', glow); el.classList.add('show'); clearTimeout(this.banT); this.banT = setTimeout(() => el.classList.remove('show'), sec * 1000); }
  feed(t) { const d = document.createElement('div'); d.textContent = t; const f = $('feed'); f.append(d); while (f.children.length > 5) f.firstChild.remove(); setTimeout(() => d.remove(), 5000); }
  hint(t) { $('hint').textContent = t; clearTimeout(this.hintT); this.hintT = setTimeout(() => { $('hint').textContent = ''; }, 2600); }
  hudGun() { const G = this.gun, a = $('ammo'); $('gunName').textContent = G.name; a.firstChild.textContent = this.ammo[this.slot]; a.lastChild.textContent = this.slot === 2 ? this.gear.heavy.n : G.mag; a.classList.toggle('low', this.ammo[this.slot] <= G.mag * 0.25); this.hudPack(); }
  // Grenades, launcher and gadget, with the seconds until the next one when you are out.
  hudPack() { const P = this.gear; if (!P.nade || !this.guns) return; const H = P.heavy, rows = [['G', P.nade, P.nade.n], ['F', H, H.loaded + H.n], ['E', P.gadget, P.gadget.n]], box = $('nades'); if (box.children.length !== 4) box.innerHTML = '<div><span></span><b></b><kbd></kbd></div>'.repeat(4); rows.forEach(([k, p, n], i) => { const r = box.children[i]; r.children[0].textContent = p.name; r.children[1].textContent = n || (p === P.gadget && this.powers.active?.k === 'drone' ? '' : `${P.wait(p)} s`); r.children[2].textContent = k; r.classList.toggle('none', !n); }); const w = P.wired, r = box.children[3]; r.hidden = !w; r.children[0].textContent = 'Blow the C4'; r.children[1].textContent = w; r.children[2].textContent = 'X'; if (this.slot === 2) $('ammo').lastChild.textContent = H.n; this.pad.guns(); }
  hudMeta() { const V = this.view, m = V.meta; $('savedN').textContent = fmt(m.saved); $('riskN').textContent = fmt(m.pop.reduce((a, b) => a + b, 0)); $('lostN').textContent = fmt(m.lost); const w = $('wave'); w.textContent = m.surge ? `Horde ${m.wave}, ${m.st} s left` : `Next horde in ${m.st} s`; w.classList.toggle('surge', m.surge); const goal = `${V.fronts.filter(f => !f).length} of 4 nests burned, last helicopter in ${Math.floor(m.left / 60)}:${String(m.left % 60).padStart(2, '0')}`; $('goal').textContent = goal; $('mapgoal').textContent = goal; const u = this.supply(); this.pad.supply(u); for (const el of [...$('strikes').children, ...$('mapstrikes').children]) { const c = POWERS[el.dataset.k].cost; el.classList.toggle('ok', u >= c); el.lastChild.textContent = u >= c ? 'Ready' : `${u} of ${c} supply`; } }
  hudFrame() {
    const V = this.view, my = V.sideAt(this.mover.x, this.mover.z), box = $('pts'), focus = V.meta?.focus || []; $('frontName').textContent = V.fronts[my] ? `${SIDES[my].name} side` : 'City Hall'; if (box.children.length !== 5) box.innerHTML = '<div class="pt"><small></small><span></span><i><b></b></i></div>'.repeat(5);
    const chip = (n, label, id, txt, cls) => { const el = box.children[n], p = V.points[id]; el.className = `pt ${cls}${p && p.humans && p.zombies ? ' hot' : ''}`; el.children[0].textContent = label; el.children[0].dataset.s = n < 4 ? label[0] : ''; el.children[1].textContent = txt; el.children[2].firstChild.style.width = (p ? Math.abs(p.prog) : 100) + '%'; };
    SIDES.forEach((S, i) => { const id = defOf(i, V.fronts[i]), z = id >= 0 && V.points[id].prog <= 0; chip(i, S.name, id, id < 0 ? 'Nest burned' : this.layout.points[id].name, (z ? 'z ' : '') + (i === my ? 'mine ' : '') + (focus.includes(i) ? 'horde' : '')); });
    const pu = pushOf(my, V.fronts[my]); chip(4, 'Push', pu, pu < 0 ? 'All clear' : this.layout.points[pu].name, pu >= 0 && V.points[pu].prog <= 0 ? 'z' : '');
    const s = V.soldiers[this.me]; if (s) { const max = PLAYER_HP + (this.load.perks.includes('jugg') ? 50 : 0); this.hp = s.hp; $('hpbar').firstChild.style.width = s.hp * 100 + '%'; $('hpbar').firstChild.style.background = s.hp < 0.35 ? 'var(--red)' : ''; $('hpn').textContent = Math.max(0, Math.round(s.hp * max)); } this.recon.radar($('radar'), V, this.me, this.mover.x, this.mover.z, this.mover.yaw, this.time);
  }
  overlay(dt) {
    const g = this.o2, d = this.od, W = innerWidth, H = innerHeight, cam = this.gfx.camera, P = this.pv ||= new THREE.Vector3(); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); if (!['play', 'power', 'dead'].includes(this.state)) return; const V = this.view, scr = (x, y, z) => { P.set(x, y, z).project(cam); return [(P.x * 0.5 + 0.5) * W, (0.5 - P.y * 0.5) * H, P.z < 1]; };
    const air = this.state === 'power', A = this.powers.active;
    if (air && A?.k === 'drone' && !(A.ending && !(A.cut > 0))) { $('airstats').textContent = $('airname').textContent = ''; } // the drone's numbers are part of its video
    else if (air && A?.ending) { $('airname').textContent = POWERS[A.k].name; $('airstats').textContent = A.kills ? `${A.kills} down` : ''; $('airhelp').textContent = ''; } // watching it land
    else if (air && A) { // targeting overlay
      g.lineWidth = 1.3; for (const z of V.zombies.values()) { const s = ZTYPES[z.type].scale, [x, y, ok] = scr(z.x, z.y + s, z.z); if (!ok || x < 0 || y < 0 || x > W || y > H) continue; const dist = Math.hypot(z.x - cam.position.x, z.y - cam.position.y, z.z - cam.position.z), r = clamp(1100 * s / dist / (this.fov / 60), 5, A.k === 'drone' ? 15 : 40); g.strokeStyle = z.type === 2 ? '#fff' : '#5dff3a'; g.globalAlpha = 0.8; g.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + a * r, y + b * r * 0.5); g.lineTo(x + a * r, y + b * r); g.lineTo(x + a * r * 0.5, y + b * r); } g.stroke(); if ((z.type === 2 || z.evo) && A.k !== 'drone') { g.font = '500 13px Rajdhani'; g.textAlign = 'left'; g.fillStyle = g.strokeStyle; g.fillText(ZTYPES[z.type].name, x + r + 4, y + 4); } } g.globalAlpha = 1;
      for (const s of V.soldiers) { if (s.hp <= 0) continue; const [x, y, ok] = scr(s.x, s.y + 1, s.z); if (!ok) continue; g.strokeStyle = '#4db4ff'; g.beginPath(); g.arc(x, y, 9, 0, 6.3); g.stroke(); g.fillStyle = '#4db4ff'; g.fillRect(x - 1.5, y - 1.5, 3, 3); }
      let cx = W / 2, cy = H / 2; const jet = A.k === 'f35'; if (jet && A.shown) { const [x, y, ok] = scr(A.shown.x, A.shown.y, A.shown.z); if (ok) { cx = x; cy = y; } if (A.count && A.ammo.jdam > 0 && ok) { g.font = '700 17px Rajdhani'; g.textAlign = 'center'; g.fillStyle = '#ff5a4a'; g.shadowColor = '#000'; g.shadowBlur = 5; g.fillText(`${A.count} in the blast`, x, y + 58); g.shadowBlur = 0; } } g.strokeStyle = '#e8f6ff'; if (!jet) { g.lineWidth = 1.6; g.shadowColor = '#1f8dff'; g.shadowBlur = 10; g.beginPath(); g.arc(cx, cy, 22, 0, 6.3); g.moveTo(cx - 40, cy); g.lineTo(cx - 14, cy); g.moveTo(cx + 14, cy); g.lineTo(cx + 40, cy); g.moveTo(cx, cy + 14); g.lineTo(cx, cy + 40); g.moveTo(cx, cy - 14); g.lineTo(cx, cy - 40); g.stroke(); g.fillStyle = '#fff'; g.fillRect(cx - 1, cy - 1, 2, 2); }
      if (jet) { g.globalAlpha = 0.65; const x = W / 2 + clamp(A.sx || 0, -1, 1) * 90, y = H / 2 + clamp(A.sy || 0, -1, 1) * 90; g.beginPath(); g.arc(x, y, 5, 0, 6.3); g.stroke(); g.globalAlpha = 1; } g.shadowBlur = 0; if (this.hitT > 0) { /* hit pips handled below */ }
      const p = this.powers.pos; $('airstats').textContent = jet ? `Bombs ${A.ammo.jdam}\nSpeed ${Math.round(A.speed * 7.2)} km/h\nAltitude ${Math.round(p.y)} m\n${Math.max(0, Math.ceil(A.t))} s left` : A.k === 'cruise' ? `Altitude ${Math.round(p.y)} m\nSpeed ${Math.round(A.speed * 9)} km/h` : A.k === 'drone' ? `Grenades ${A.ammo.dbomb}\nBattery ${Math.max(0, Math.ceil(A.t))} s\nHeight ${Math.max(0, Math.round(p.y))} m\n${A.far > 0.8 ? 'Signal is weak, turn back' : `${Math.round(A.out)} m from you`}` : ['g25', 'g40', 'g105'].map((k, i) => `${A.sel === i ? '› ' : '  '}${['25 mm', '40 mm', '105 mm'][i]}  ${A.ammo[k]}`).join('\n') + `\n${Math.max(0, Math.ceil(A.t))} s left`; this.gfx.final.uniforms.thermal.value = U.uHeat.value = A.k === 'gunship' ? 1 : 0;
    }
    if (!air && this.state === 'play') {
      const put = [], my = V.sideAt(this.mover.x, this.mover.z); // edge labels stack instead of landing on each other or on the touch buttons
      if (!(this.vm.m?.scoped && this.ads > 0.85)) POINTS.forEach((q, i) => { if (!V.role[i] || (i !== defOf(my, V.fronts[my]) && i !== pushOf(my, V.fronts[my]) && !(V.role[i] === 'def' && V.points[i].prog < 80))) return; const L = this.layout.points[i]; let [x, y, ok] = scr(L.x, 5.5, L.z); if (!ok) { x = W - x; y = H; } g.font = '700 14px Rajdhani'; const tx = `${L.name} ${Math.round(Math.hypot(L.x - this.mover.x, L.z - this.mover.z))} m`, hw = g.measureText(tx).width / 2 + 10; x = clamp(x, hw, W - hw); if (this.touch) { const up = H > W; y = clamp(y, up ? 190 : 100, H - (x > W - 280 ? up ? 340 : 285 : x < 160 ? up ? 260 : 200 : up ? 340 : 120)); } else y = clamp(y, 120, H - 230); for (const p of put) if (Math.abs(p[0] - x) < p[2] + hw && Math.abs(p[1] - y) < 42) y = p[1] - 42; put.push([x, y, hw]); const hum = V.points[i].prog > 0, c = hum ? '#4db4ff' : '#5dff3a', hot = V.points[i].humans && V.points[i].zombies && Math.sin(this.time * 9) > 0; const mid = Math.hypot(x - W / 2, y - H / 2) < 70; g.globalAlpha = mid ? 0.25 : 0.95; g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillStyle = 'rgba(3,9,16,.75)'; g.fillRect(-8, -8, 16, 16); g.strokeStyle = hot ? '#fff' : c; g.lineWidth = 2; g.strokeRect(-8, -8, 16, 16); g.fillStyle = c; g.fillRect(-3, -3, 6, 6); g.restore(); g.textAlign = 'center'; g.fillStyle = '#e6f2ff'; g.shadowColor = '#000'; g.shadowBlur = 4; g.fillText(tx, x, y + 27); g.shadowBlur = 0; g.globalAlpha = 1; });
      for (const c of this.gear.charges.values()) { const [x, y, ok] = scr(c.a[0], c.a[1] + 0.35, c.a[2]), far = Math.hypot(c.a[0] - this.mover.x, c.a[2] - this.mover.z); if (!c.own || !ok || far > 70 || far < 2) continue; g.globalAlpha = 0.85; g.strokeStyle = '#ffb52e'; g.lineWidth = 1.6; g.strokeRect(x - 5, y - 16, 10, 10); g.font = '700 13px Rajdhani'; g.textAlign = 'center'; g.fillStyle = '#ffe2ad'; g.shadowColor = '#000'; g.shadowBlur = 4; g.fillText(c.k === 'c4' ? 'C4' : 'Mine', x, y - 21); g.shadowBlur = 0; g.globalAlpha = 1; }
      const G = this.gun, a = this.ads, scoped = this.vm.m?.scoped;
      if (scoped && a > 0.85) { const r = Math.min(W, H) * 0.42; g.fillStyle = '#010204'; g.beginPath(); g.rect(0, 0, W, H); g.moveTo(W / 2 + r, H / 2); g.arc(W / 2, H / 2, r, 0, Math.PI * 2, true); g.fill(); g.strokeStyle = '#0a121b'; g.lineWidth = 10; g.beginPath(); g.arc(W / 2, H / 2, r, 0, 6.3); g.stroke(); g.strokeStyle = 'rgba(200,232,255,.85)'; g.lineWidth = 1; g.beginPath(); g.moveTo(W / 2 - r, H / 2); g.lineTo(W / 2 - 8, H / 2); g.moveTo(W / 2 + 8, H / 2); g.lineTo(W / 2 + r, H / 2); g.moveTo(W / 2, H / 2 + 8); g.lineTo(W / 2, H / 2 + r); for (let i = 1; i < 6; i++) { g.moveTo(W / 2 - 6, H / 2 + i * r / 7); g.lineTo(W / 2 + 6, H / 2 + i * r / 7); } g.stroke(); g.fillStyle = '#4db4ff'; g.fillRect(W / 2 - 1.5, H / 2 - 1.5, 3, 3); }
      else if (a < 0.6) { const sp = (G.spread * (1 + clamp(this.mover.speed / 9, 0, 1) * 0.7 + (this.mover.ground ? 0 : 0.8)) + this.bloom) * H / 2 / Math.tan(this.fov * Math.PI / 360), r = 3 + sp * 0.8; g.globalAlpha = 1 - a / 0.6; for (const [c, w] of [['rgba(0,0,0,.55)', 4], ['#eaf6ff', 2]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(W / 2 + x * r, H / 2 + y * r); g.lineTo(W / 2 + x * (r + 8), H / 2 + y * (r + 8)); } g.stroke(); } g.globalAlpha = 1; }
      if (this.reloadT >= 0) { g.strokeStyle = '#4db4ff'; g.lineWidth = 3; g.beginPath(); g.arc(W / 2, H / 2, 26, -1.57, -1.57 + this.reloadT / G.reload * 6.28); g.stroke(); }
      if (this.hitT > 0 || this.killT > 0) { const kl = this.killT > 0, r = kl ? 9 + (0.3 - this.killT) * 26 : 7, c = kl ? '#ff5a4a' : this.hitHead ? '#ffd45a' : '#fff'; g.strokeStyle = c; g.lineWidth = kl ? 3 : 2; g.beginPath(); for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.moveTo(W / 2 + x * r, H / 2 + y * r); g.lineTo(W / 2 + x * (r + 8), H / 2 + y * (r + 8)); } g.stroke(); }
      this.dirs = this.dirs.filter(q => { q.t -= dt * 0.9; if (q.t <= 0) return false; const an = Math.atan2(q.x - this.mover.x, -(q.z - this.mover.z)) + this.mover.yaw; g.save(); g.translate(W / 2, H / 2); g.rotate(an); g.globalAlpha = q.t; g.strokeStyle = '#ff5a4a'; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, Math.min(W, H) * 0.24, -1.57 - 0.26, -1.57 + 0.26); g.stroke(); g.restore(); return true; });
    }
    if (this.state !== 'dead') for (const s of V.soldiers) { if (s.hp <= 0 || s.id === this.me || (s.ctrl < 0 && (air || Math.hypot(s.x - cam.position.x, s.z - cam.position.z) > 22))) continue; const [x, y, ok] = scr(s.x, s.y + 2.15, s.z); if (!ok) continue; g.font = `700 ${s.ctrl >= 0 ? 16 : 13}px Rajdhani`; g.textAlign = 'center'; g.shadowColor = '#000'; g.shadowBlur = 4; g.fillStyle = s.ctrl >= 0 ? '#' + PLAYER_COLORS[s.ctrl % 6].toString(16).padStart(6, '0') : '#8fcbff'; g.fillText(s.ctrl >= 0 ? V.name(s.ctrl) : V.roster(s.id), x, y); g.shadowBlur = 0; }
    this.hitT -= dt; this.killT = Math.max(0, (this.killT || 0) - dt);
  }

  // ---- frame -----------------------------------------------------------------------------------
  loop(now) { requestAnimationFrame(this.loop); const ms = now - this.last; this.last = now; this.gfx.adapt(ms); this.frame(Math.min(0.05, ms / 1000), now / 1000); }
  frame(dt, now, draw = true) {
    this.time += dt; U.uTime.value = this.time; const cam = this.gfx.camera, V = this.view, F = this.gfx.final.uniforms; V.update(now, dt, this.powers.slow); U.uReach.value.fromArray(V.reach);
    this.warp = Math.max(0, (this.warp || 0) - dt * 0.6); if (this.state !== 'fly') F.warp.value = this.warp; F.gray.value = lerp(F.gray.value, this.state === 'dead' ? 0.8 : 0, Math.min(1, dt * 4));
    const I = this.inp; let vm = false, focus = cam.position;
    if (this.state === 'menu' || this.state === 'armory' || this.state === 'over') { const t = this.time * 0.035 + 0.6, r = 105; cam.position.set(Math.sin(t) * r, 40 + Math.sin(t * 1.7) * 6, Math.cos(t) * r); cam.up.set(0, 1, 0); cam.lookAt(0, 8, 0); this.fov = 60; focus = new THREE.Vector3(0, 0, 0); this.vm.root.visible = false; if (this.state === 'armory') { cam.position.set(0, 160, 0); cam.lookAt(60, 215, -50); } }
    else if (this.state === 'fly') this.stepFlight(dt); else if (this.state === 'power') { if (!this.paused) this.powers.update(dt, { ...I, ...(this.touch ? this.pad.flight(this.powers.active?.k) : { u: (this.keys.Space ? 1 : 0) - (this.keys.ShiftLeft || this.keys.KeyC ? 1 : 0), f: (this.keys.KeyW ? 1 : 0) - (this.keys.KeyS ? 1 : 0), r: (this.keys.KeyD ? 1 : 0) - (this.keys.KeyA ? 1 : 0), p: 0, zoom: this.keys.ShiftLeft }) }); }
    else if (this.state === 'play') { if (!this.paused) this.play(dt); vm = true; }
    else if (this.state === 'dead') { this.deadT += dt; const [x, y, z] = this.deadAt; cam.position.lerp(new THREE.Vector3(x + 2.5, y + 4 + this.deadT * 1.5, z + 4), Math.min(1, dt * 2.5)); cam.lookAt(x, y + 0.5, z); this.fov = lerp(this.fov, 65, dt * 4); if (this.deadT > 2.1) this.openMap('You were killed. Pick another soldier.'); }
    if (this.touch) { this.pad.frame(); if (this.state === 'map' && (this.recon.tap ?? -1) < 0) this.recon.select(this.suggest()); }
    I.dx = I.dy = 0; I.wheel = 0; I.num = 0; I.firePressed = I.altPressed = false; this.preview.visible = this.state === 'armory';
    if (this.state === 'armory') { this.pvSpin += dt; const p = this.preview, a = $('guntitle').getBoundingClientRect(), b = $('stats').getBoundingClientRect(), B = this.pvBox; // fit the gun between its name and its numbers
      this.gfx.vmCamera.fov = 40; const D = 2, vh = 2 * D * Math.tan(20 * Math.PI / 180), u = vh / innerHeight, top = a.bottom + 14, bot = b.top - 14, len = this.pvSize ? Math.hypot(B.max.z - B.min.z, B.max.x - B.min.x) : B.max.z - B.min.z, tall = B.max.y - B.min.y;
      p.scale.setScalar(Math.min(b.width * u * 0.94 / len, Math.max(60, bot - top) * u * 0.94 / tall, this.pvSize ? 1e3 : 2.6) * (this.pvSize || 1)); p.position.set((b.left + b.width / 2 - innerWidth / 2) * u, (innerHeight / 2 - (top + bot) / 2) * u, -D); if (this.pvSize) p.rotation.set(0.32, 0.5 + this.pvSpin * 0.5, 0); else p.rotation.set(0.1 + Math.sin(this.pvSpin * 0.5) * 0.06, Math.PI / 2 + Math.sin(this.pvSpin * 0.55) * 0.5, 0);
      for (const m of [this.pvBody, this.pvGlow]) m.position.set(0, -(B.max.y + B.min.y) / 2, -(B.max.z + B.min.z) / 2); vm = true; } else this.gfx.vmCamera.fov = 55; this.gfx.rim.intensity = this.state === 'armory' ? 26 : 0; this.gfx.key.intensity = this.state === 'armory' ? 20 : 0; this.gfx.vmCamera.updateProjectionMatrix();
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
    if (this.net && this.me >= 0) { this.stT = (this.stT || 0) - dt; if (this.stT <= 0 && !(this.paused && this.isHost && !this.net.guests?.size)) { this.stT = 0.05; this.sendState(this.state !== 'play'); } }
    this.simulate(dt, cam); this.sound.pos = { x: cam.position.x, z: cam.position.z, yaw: Math.atan2(-cam.matrixWorld.elements[8] * -1, cam.matrixWorld.elements[10]) };
    if (this.state === 'over' && this.nextAt != null) { const n = Math.max(0, Math.ceil(this.nextAt - this.time)), t = `Next city: ${$('ovn').dataset.to}${n ? `, in ${n} s` : ''}`; if ($('ovn').textContent !== t) $('ovn').textContent = t; }
    if (this.state === 'map') { this.recon.draw(V, this.me, this.time, dt); return; }
    F.hurt.value = this.hurtT = Math.max(0, this.hurtT - dt * 1.6); F.low.value = this.state === 'play' && this.hp < 0.35 ? 1 - this.hp / 0.35 : 0; U.uAlt.value = clamp((cam.position.y - 22) / 160, 0, 1);
    if (this.state === 'play') { this.hudAcc = (this.hudAcc || 0) + dt; if (this.hudAcc > 0.05) { this.hudAcc = 0; this.hudFrame(); } } this.overlay(dt);
    if (cam.position.y > 30 && focus === cam.position) { const d = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); focus = d.y < -0.1 ? cam.position.clone().addScaledVector(d, Math.min(160, cam.position.y / -d.y)) : cam.position.clone().setY(0); }
    if (draw) this.gfx.render(focus, vm);
  }

  // Bodies, grenades, globs: everything that moves but is not the camera.
  simulate(dt, cam) {
    const A = this.actors, V = this.view; A.begin(dt);
    for (const [e, k] of this.dying) { // pose once more, then hand the joints to physics
      const sol = e.soldier, slot = sol ? A.soldier({ ...e, gun: -1 }) : A.zombie(e); if (slot < 0) continue; if (!sol && k.k === 4) { this.fx.blood(e.x, e.y + 1, e.z, 0, 0, 26, true); continue; }
      const f = k.b ? 7.5 * k.b : sol ? 2 : 3.4 + Math.random() * 2.2, s = sol ? 1 : ZTYPES[e.type].scale * (e.evo ? 1.06 : 1); const headless = !sol && k.h && Math.random() < 0.6;
      this.rag.add(new Ragdoll(A.capture(slot, sol), [e.vx || 0, 0, e.vz || 0], { dx: k.dx || 0, dz: k.dz || 0, force: f / Math.sqrt(s), boom: !!k.b }, s, { kind: sol ? 's' : 'z', type: e.type, id: e.id, cls: e.cls, evo: e.evo, headless }));
      if (!sol) { this.fx.blood(e.x, e.y + 1.2, e.z, k.dx || 0, k.dz || 0, headless ? 20 : 8, e.type === 3); if (e.y < 1) this.fx.decal(e.x + (k.dx || 0), groundH(e.x, e.z), e.z + (k.dz || 0), 0, 1, 0, 1 + Math.random(), 0.05, 0.003, 0.003); }
    }
    if (this.dying.length) { A.z.begin(); A.s.n = 0; this.dying = []; }
    if (!this.paused || this.net?.guests?.size) this.rag.update(dt, this.powers.slow);
    // Nearest first (they get shadows and full detail), nothing behind the camera
    const cd = this.camD ||= new THREE.Vector3(); cam.getWorldDirection(cd); const Q = []; for (const e of V.zombies.values()) { const dx = e.x - cam.position.x, dz = e.z - cam.position.z; e.d = Math.hypot(dx, e.y - cam.position.y, dz); e.slot = -1; if (e.d < 9 || dx * cd.x + (e.y + 1 - cam.position.y) * cd.y + dz * cd.z > 0) Q.push(e); } Q.sort((a, b) => a.d - b.d); const nearD = { low: 20, medium: 34, high: 50 }[this.gfx.qName]; for (const r of this.rag.list) if (!r.asleep || r.age < 3) A.ragdoll(r, true);
    for (const e of Q) { e.far = e.d > nearD; e.slot = A.zombie(e, e.far); }
    for (const e of V.zombies.values()) {
      const d = Math.hypot(e.x - cam.position.x, e.z - cam.position.z); if (e.fresh) { e.fresh = false; if (e.state === 3) this.fx.dirt(e.x, e.z); }
      if (d < 26 && Math.random() < dt * 0.11) this.sound.play('growl', e.x, e.z, { big: e.type === 2 }); if (e.burn && d < 70 && Math.random() < dt * 22) this.fx.burn(e.x, e.y + 0.5 + Math.random(), e.z, 1.2); if (e.state === 3 && Math.random() < dt * 12) this.fx.dirt(e.x, e.z);
    }
    for (const s of V.soldiers) { if (s.hp <= 0 || !s.h.length || (s.id === this.me && ['play', 'power', 'map'].includes(this.state) && this.powers.active?.k !== 'drone')) continue; if (s.id === this.me && this.fly && this.fly.i === this.fly.K.length - 1) continue; A.soldier({ ...s, gun: s.ctrl >= 0 ? s.weapon : WEAPON_IDS.indexOf(CLASSES[s.cls].gun), tint: s.ctrl >= 0 ? new THREE.Color(PLAYER_COLORS[s.ctrl % 6]) : null }); }
    for (const r of this.rag.list) if (r.asleep && r.age >= 3) A.ragdoll(r, false); A.end();
    this.weather.update(cam.position, this.time); V.points.forEach((p, i) => this.fx.setPoint(i, p.prog || -100, !!V.role[i], p.humans && p.zombies));
    this.gear.update(dt); if (this.net && !(this.paused && !this.net.guests?.size)) this.gear.refill(dt);
    this.globs = this.globs.filter(q => { q.t += dt; const k = Math.min(1, q.t / q.d), x = lerp(q.a[0], q.b[0], k), z = lerp(q.a[2], q.b[2], k), y = lerp(q.a[1], q.b[1], k) + Math.sin(k * Math.PI) * 2.4; this.fx.p({ x, y, z, life: 0.24, size: 0.34, grow: -0.6, type: 2, r: 0.5, g: 4, b: 0.2, add: 0.6 }); if (k < 1) return true; this.fx.acid(...q.b); return false; });
    this.powers.tick(dt); this.fx.update(dt * this.powers.fireSlow, cam.position);
  }
}
document.fonts.load('400 20px Michroma').then(() => Promise.all([document.fonts.load('700 20px Rajdhani'), document.fonts.load('500 20px Rajdhani')])).catch(() => {}).then(() => { try { window.game = new Game(); } catch (e) { console.error(e); const l = $('load'); l.lastChild.textContent = /webgl/i.test(e.message) ? 'This browser has 3D graphics turned off. Turn on hardware acceleration, or try Chrome or Edge.' : 'Something broke while loading. Refresh to try again.'; } });
