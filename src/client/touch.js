// Phone and tablet controls. The left thumb moves, the right thumb looks, and you can keep looking while you hold any button.
import { POWERS, STRIKES, GEAR_LABEL } from '../shared/config.js';

const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const REACH = 46; // how far the thumb travels for full speed
// What the round buttons do while you fly. Buttons left out are hidden.
const AIR = { a10: { fire: 'Cannon', aim: 'Missile', jump: 'Faster', duck: 'Slower' }, cruise: { fire: 'Detonate' }, gunship: { fire: 'Fire', aim: 'Next gun', duck: 'Zoom' }, drone: { fire: 'Drop', aim: 'Ram', jump: 'Up', duck: 'Down', reload: 'Return' } };
const HELP = { a10: 'Left stick steers. Hold Cannon, tap Missile.', cruise: 'Left stick steers into the horde.', gunship: 'Drag to aim. Left stick moves the orbit.', drone: 'Drag to look, left stick flies. The ring shows where a grenade lands.' };

export class Touch {
  constructor(game) {
    this.g = game; this.el = $('touch'); this.stick = $('stick'); this.knob = this.stick.firstElementChild; this.fingers = new Map(); this.move = [0, 0]; this.tray = $('tray'); this.label = {};
    for (const b of this.el.querySelectorAll('#tpad button')) this.label[b.dataset.t] = b.firstElementChild.textContent;
    this.tray.innerHTML = STRIKES.map(k => `<button data-t="strike" data-k="${k}">${POWERS[k].name}<small></small></button>`).join('');
    const on = (n, f) => this.el.addEventListener(n, e => { if (e.cancelable) e.preventDefault(); for (const t of e.changedTouches) f.call(this, t); }, { passive: false });
    on('touchstart', this.down); on('touchmove', this.drag); on('touchend', this.up); on('touchcancel', this.up);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) return; this.reset(); if (game.touch && ['play', 'power'].includes(game.state) && !game.paused) game.pause(); });
  }
  get looking() { for (const f of this.fingers.values()) if (f.look) return true; return false; }

  down(t) {
    const b = t.target.closest?.('button'), f = { x: t.clientX, y: t.clientY, at: performance.now() };
    if (b) { f.b = b; f.look = !!b.closest('#tpad'); b.classList.add('held'); this.press(b.dataset.t, true, b); if (b.dataset.t !== 'strikes' && b.dataset.t !== 'strike') this.tray.hidden = true; }
    else {
      this.tray.hidden = true; const left = t.clientX < innerWidth * 0.44 && t.clientY > innerHeight * 0.3 && ![...this.fingers.values()].some(q => q.stick);
      if (left) { f.stick = true; const r = 62; f.x = clamp(f.x, r, innerWidth); f.y = clamp(f.y, r, innerHeight - r * 0.8); this.place(f.x, f.y); this.steer(f, t); } else f.look = true;
    }
    this.fingers.set(t.identifier, f);
  }
  drag(t) {
    const f = this.fingers.get(t.identifier); if (!f) return; if (f.stick) { this.steer(f, t); return; } if (!f.look) return;
    const dx = t.clientX - f.x, dy = t.clientY - f.y, now = performance.now(), v = Math.hypot(dx, dy) / Math.max(4, now - f.at), k = 2.7 * (1 + clamp((v - 0.5) / 1.6, 0, 1) * 0.8); // slow drags are precise, flicks turn you around
    this.g.inp.dx += dx * k; this.g.inp.dy += dy * k; f.x = t.clientX; f.y = t.clientY; f.at = now;
  }
  up(t) {
    const f = this.fingers.get(t.identifier); if (!f) return; this.fingers.delete(t.identifier);
    if (f.b) { f.b.classList.remove('held'); this.press(f.b.dataset.t, false, f.b); } if (f.stick) { this.move = [0, 0]; this.place(); }
  }
  // The stick appears under your thumb and follows it if you slide too far.
  place(x, y) { const s = this.stick.style; if (x == null) { s.left = s.top = s.bottom = ''; this.knob.style.transform = ''; this.stick.classList.remove('held'); } else { s.left = x - 58 + 'px'; s.top = y - 58 + 'px'; s.bottom = 'auto'; this.stick.classList.add('held'); } }
  steer(f, t) {
    let x = t.clientX - f.x, y = t.clientY - f.y; const l = Math.hypot(x, y);
    if (l > REACH * 1.5) { f.x += x * (1 - REACH * 1.5 / l); f.y += y * (1 - REACH * 1.5 / l); this.place(f.x, f.y); x = t.clientX - f.x; y = t.clientY - f.y; }
    const m = Math.hypot(x, y) || 1, k = clamp((m - 6) / (REACH - 6), 0, 1); this.move = [x / m * k, -y / m * k]; const s = Math.min(m, REACH) / m; this.knob.style.transform = `translate(${x * s}px,${y * s}px)`;
  }

  press(a, v, b) {
    const g = this.g, I = g.inp, air = g.state === 'power' ? g.powers.active?.k : null;
    if (a === 'fire') { I.fire = v; if (v) I.firePressed = true; }
    else if (a === 'aim') { if (air) { I.alt = v; if (v) I.altPressed = true; } else if (g.set.aimHold) I.alt = v; else if (v) I.alt = !I.alt; if (I.alt && v && !air) g.snapT = 0.2; }
    else if (a === 'jump') { g.keys.Space = v; if (v) g.freshJump = true; }
    else if (a === 'duck') { if (air === 'gunship') { if (v) g.keys.ShiftLeft = !g.keys.ShiftLeft; } else g.keys.ShiftLeft = v; }
    else if (!v) return;
    else if (a === 'reload') { if (air) g.powers.home(); else g.reload(); } else if (a === 'nade') g.throwNade(); else if (a === 'gadget') g.useGadget(); else if (a === 'blow') g.gear.blow();
    else if (a === 'gun') { const n = +b.dataset.n; if (n === 2) g.heavy(); else g.swap(n); }
    else if (a === 'map') { if (g.state === 'play') g.openMap(); } else if (a === 'pause') g.pause();
    else if (a === 'strikes') this.tray.hidden = !this.tray.hidden;
    else if (a === 'strike') { this.tray.hidden = true; g.callPower(b.dataset.k); }
  }
  reset() { for (const f of this.fingers.values()) f.b?.classList.remove('held'); this.fingers.clear(); this.move = [0, 0]; this.place(); this.g.inp.fire = this.g.inp.alt = false; this.g.keys = {}; this.tray.hidden = true; }

  // Flying uses the stick to steer, so speed moves to buttons.
  flight(k) { const wing = k !== 'gunship', K = this.g.keys, [x, y] = this.move; if (k === 'drone') return { r: x, f: y, u: (K.Space ? 1 : 0) - (K.ShiftLeft ? 1 : 0), p: 0 }; return { r: x, f: wing ? (K.Space ? 1 : 0) - (K.ShiftLeft ? 1 : 0) : y, p: wing ? -y : 0, zoom: !wing && !!K.ShiftLeft }; }

  // Keeps labels and lit buttons in step with the game. Called every frame, writes only on change.
  frame() {
    const g = this.g, air = g.state === 'power' ? g.powers.active?.k : null, aim = !air && g.inp.alt, b = document.body;
    if (this.air !== air) {
      this.air = air; b.classList.toggle('flying', !!air); this.move = [0, 0]; if (air) { this.reset(); $('airhelp').textContent = HELP[air]; }
      for (const q of this.el.querySelectorAll('#tpad button')) { const t = q.dataset.t, n = air ? AIR[air][t] : this.label[t]; q.hidden = !n; if (n) q.firstElementChild.textContent = n; }
    }
    if (this.aim !== aim) { this.aim = aim; b.classList.toggle('aiming', aim); $('taim').classList.toggle('lit', aim); }
    const zoom = air === 'gunship' && !!g.keys.ShiftLeft; if (this.zoom !== zoom) { this.zoom = zoom; $('tduck').classList.toggle('lit', zoom); }
  }
  guns() {
    const g = this.g, P = g.gear; g.guns.forEach((G, i) => { const b = $('tguns').children[i], n = i === 2 ? P.heavy.loaded + P.heavy.n : g.ammo[i]; b.classList.toggle('on', i === g.slot); b.classList.toggle('low', i === 2 ? !n : n <= G.mag * 0.25); b.children[0].textContent = G.name; b.children[1].textContent = n || (i === 2 ? `${P.wait(P.heavy)} s` : 0); });
    for (const [id, t, name, p] of [['tnade', 'nade', GEAR_LABEL[g.load.gear.nade], P.nade], ['tgadget', 'gadget', GEAR_LABEL[g.load.gear.gadget], P.gadget]]) { const b = $(id); this.label[t] = name; if (!this.air) { b.firstElementChild.textContent = name; b.hidden = false; } b.lastElementChild.textContent = p.n || `${P.wait(p)} s`; b.classList.toggle('none', !p.n); }
    this.label.blow = P.wired ? 'Blow' : ''; if (!this.air) $('tblow').hidden = !P.wired;
  }
  supply(u) { let any = false; for (const el of this.tray.children) { const c = POWERS[el.dataset.k].cost, ok = u >= c; any ||= ok; el.classList.toggle('ok', ok); el.lastChild.textContent = ok ? 'Ready' : `${u} of ${c} supply`; } $('tstrikes').classList.toggle('ok', any); }
}
