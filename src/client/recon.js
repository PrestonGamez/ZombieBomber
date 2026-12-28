// The recon map, north up: black city, electric blue edges, survey lines through every objective.
// Blue dots are people, green marks are zombies, and each strain has its own mark.
import { SIDES, POINTS, ZTYPES, CLASSES, PX, PZ, clamp } from '../shared/config.js';
import { BOUND_X as BX, BOUND_Z as BZ } from '../shared/layout.js';
import { PLAYER_COLORS } from './actors.js';

const BL = '#4db4ff', GR = '#5dff3a', TAU = Math.PI * 2;
const css = n => '#' + n.toString(16).padStart(6, '0');
const spr = (hex, r) => { const c = document.createElement('canvas'); c.width = c.height = r * 2; const g = c.getContext('2d'), q = g.createRadialGradient(r, r, 0, r, r, r); q.addColorStop(0, hex + 'ff'); q.addColorStop(0.18, hex + 'b0'); q.addColorStop(0.45, hex + '38'); q.addColorStop(1, hex + '00'); g.fillStyle = q; g.fillRect(0, 0, r * 2, r * 2); return c; };

export class Recon {
  constructor(canvas, layout, on) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.L = layout; this.on = on; this.open = false; this.hover = -1; this.mouse = [-1, -1]; this.gb = spr(BL, 32); this.gg = spr(GR, 32); this.gw = spr('#ffffff', 32); this.pc = PLAYER_COLORS.map(c => spr(css(c), 32)); this.intro = 0;
    canvas.addEventListener('pointermove', e => { this.mouse = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerdown', e => { this.mouse = [e.clientX, e.clientY]; if (e.pointerType !== 'mouse') { const was = this.tap; this.tap = null; this.pick(44); this.select(this.hover < 0 ? was ?? -1 : this.hover); return; } this.tap = null; this.pick(); if (this.hover >= 0) this.on.pick(this.hover); });
    this.mini = this.paint(BX * 3, BZ * 3, true, 1.5);
  }
  setMap(layout) { this.L = layout; this.mini = this.paint(BX * 3, BZ * 3, true, 1.5); if (this.open) this.resize(); }
  show(v) { this.open = v; this.c.style.display = v ? 'block' : 'none'; if (v) { this.intro = 0; this.resize(); } }
  resize() {
    const d = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight; this.c.width = W * d; this.c.height = H * d; this.d = d; this.W = W; this.H = H;
    this.port = H > W * 1.05; const low = H < 520, top = this.port ? 128 : low ? 74 : 112, bot = this.port ? 178 : low ? 22 : 34; // the strain key sits beside the map, or under it on a phone held upright
    const w = W - (this.port ? 24 : 420), h = H - top - bot; this.k = Math.min(w / (BX * 2), h / (BZ * 2)); this.ox = W / 2 - (low && W < 760 ? 24 : 0); this.oy = top + h / 2;
    this.base = this.paint(W * d, H * d, false, this.k * d);
  }
  px(x, z) { return [this.ox + x * this.k, this.oy + z * this.k]; }

  paint(w, h, mini, k) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), d = mini ? 1 : this.d;
    const T = (x, z) => mini ? [w / 2 + x * k, h / 2 + z * k] : this.px(x, z).map(v => v * d), rect = (x0, z0, x1, z1) => { const a = T(x0, z0), b = T(x1, z1); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]; };
    if (!mini) {
      const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#15181c'); bg.addColorStop(0.55, '#0a0c10'); bg.addColorStop(1, '#020304'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
      for (let i = 0; i < w / 3; i++) { const x = Math.random() * w; g.fillStyle = `rgba(${Math.random() < 0.3 ? '90,170,240' : '200,215,230'},${Math.random() * 0.028})`; g.fillRect(x, 0, d, h); } // scan streaks
      const [a, b] = T(0, 0), gl = g.createRadialGradient(a, b, 0, a, b, 260 * k); gl.addColorStop(0, 'rgba(20,95,170,.34)'); gl.addColorStop(1, 'rgba(20,95,170,0)'); g.fillStyle = gl; g.fillRect(0, 0, w, h);
    }
    const land = rect(-BX, -BZ, BX, BZ); g.fillStyle = mini ? '#081422' : 'rgba(10,26,44,.62)'; g.fillRect(...land);
    // Buildings: black shapes, glowing outline, like coastlines on the reference
    const shapes = [...this.L.buildings.map(b => rect(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2))];
    g.lineJoin = 'round';
    if (!mini) { g.shadowColor = '#1f8dff'; g.shadowBlur = 9 * d; g.strokeStyle = 'rgba(110,190,255,.85)'; g.lineWidth = 1.5 * d; for (const s of shapes) g.strokeRect(...s); g.shadowBlur = 0; }
    g.fillStyle = mini ? '#17395c' : '#020407'; for (const s of shapes) g.fillRect(...s);
    if (!mini) { g.strokeStyle = 'rgba(168,218,255,.8)'; g.lineWidth = d; for (const s of shapes) g.strokeRect(s[0] + 0.5, s[1] + 0.5, s[2] - 1, s[3] - 1); g.fillStyle = 'rgba(80,170,255,.05)'; for (const s of shapes) for (let x = 0; x < s[2]; x += 5 * d) if (Math.random() < 0.45) g.fillRect(s[0] + x, s[1], d, s[3]); }
    g.fillStyle = mini ? '#2a5680' : 'rgba(70,140,205,.42)'; for (const p of this.L.colliders) { if (p[1] > 1 || p[4] < 0.8 || p[4] > 6 || p[3] - p[0] > 60 || p[5] - p[2] > 60) continue; g.fillRect(...rect(p[0], p[2], p[3], p[5])); }
    if (!mini) { g.shadowColor = '#3aa2ff'; g.shadowBlur = 14 * d; g.strokeStyle = 'rgba(190,226,255,.9)'; g.lineWidth = 1.4 * d; g.strokeRect(...land); g.shadowBlur = 0; }
    return c;
  }

  select(i) { this.tap = i; this.hover = i; this.on.select(i); }
  pick(reach = 26) { // nearest soldier to the pointer, or the one a finger chose
    if (this.tap != null) { const s = this.view.soldiers[this.tap]; if (this.tap >= 0 && s.hp <= 0) this.select(-1); this.hover = this.tap; return; }
    let best = reach, h = -1; for (const s of this.view.soldiers) { if (s.hp <= 0) continue; const [x, y] = this.px(s.x, s.z), d = Math.hypot(x - this.mouse[0], y - this.mouse[1]); if (d < best) { best = d; h = s.id; } } this.hover = h;
  }

  burst(g, x, y, s, col, t) { // survey flare from the reference image
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = -16; i <= 16; i++) { const o = i / 16, f = Math.pow(1 - Math.abs(o), 2), n = 0.5 + 0.5 * Math.sin(i * 12.9 + t * (2 + (i & 3))); g.fillStyle = col; g.globalAlpha = f * n * 0.75; const h = s * f * (0.35 + n * 0.65); g.fillRect(x + o * s * 1.6, y - h / 2, 1.3, h); }
    g.globalAlpha = 0.9; const l = g.createLinearGradient(x - s * 2, 0, x + s * 2, 0); l.addColorStop(0, 'transparent'); l.addColorStop(0.5, '#fff'); l.addColorStop(1, 'transparent'); g.fillStyle = l; g.fillRect(x - s * 2, y - 0.8, s * 4, 1.6); g.restore();
  }

  // Zombie marks. Everything green; the shape names the strain, a white core means it mutated.
  mark(g, x, y, z, t, k = 1) {
    const T = z.type, gl = (T === 2 ? 15 : 9) * k; g.globalCompositeOperation = 'lighter'; g.drawImage(this.gg, x - gl, y - gl, gl * 2, gl * 2); g.globalCompositeOperation = 'source-over'; g.fillStyle = g.strokeStyle = GR; g.lineWidth = 1.4 * k;
    const hx = -Math.sin(z.yaw), hy = -Math.cos(z.yaw), dot = r => { g.beginPath(); g.arc(x, y, r * k, 0, 6.3); g.fill(); }, ring = r => { g.beginPath(); g.arc(x, y, r * k, 0, 6.3); g.stroke(); };
    if (T === 0) dot(2);
    else if (T === 1) { dot(1.9); g.beginPath(); g.moveTo(x - hx * 2 * k, y - hy * 2 * k); g.lineTo(x - hx * 9 * k, y - hy * 9 * k); g.stroke(); }
    else if (T === 2) { dot(4.4); ring(8); }
    else if (T === 3) { for (let i = 0; i < 3; i++) { const a = i * 2.094 + t * 1.5; g.beginPath(); g.arc(x + Math.cos(a) * 4 * k, y + Math.sin(a) * 4 * k, 1.6 * k, 0, 6.3); g.fill(); } }
    else if (T === 4) { dot(2.6); const p = (t * 1.3 + z.id * 0.37) % 1; g.globalAlpha = 1 - p; ring(3 + p * 9); g.globalAlpha = 1; }
    else if (T === 5) { g.beginPath(); g.moveTo(x + hx * 7 * k, y + hy * 7 * k); g.lineTo(x - hx * 5 * k - hy * 4.5 * k, y - hy * 5 * k + hx * 4.5 * k); g.lineTo(x - hx * 1.5 * k, y - hy * 1.5 * k); g.lineTo(x - hx * 5 * k + hy * 4.5 * k, y - hy * 5 * k - hx * 4.5 * k); g.fill(); }
    else { dot(1.8); for (const r of [4.5, 7.5]) { g.beginPath(); g.arc(x, y, r * k, -0.7 + Math.PI * 0, 0.7); g.stroke(); g.beginPath(); g.arc(x, y, r * k, Math.PI - 0.7, Math.PI + 0.7); g.stroke(); } }
    if (z.evo) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 1.5 * k, 0, 6.3); g.fill(); g.globalAlpha = 0.8; g.fillRect(x - 10 * k, y - 0.5, 20 * k, 1); g.fillRect(x - 0.5, y - 10 * k, 1, 20 * k); g.globalAlpha = 1; }
  }

  // The line between held and infected ground, as a closed loop on screen. Same shape as held() in config.js.
  front(reach) {
    const p = new Path2D(); for (let i = 0; i <= 120; i++) {
      const a = i / 120 * TAU, c = Math.cos(a), s = Math.sin(a), u = Math.abs(c), v = Math.abs(s), q = clamp(((u - v) / (u + v) + 0.3) / 0.6, 0, 1), k = q * q * (3 - 2 * q), R = (s > 0 ? reach[2] : reach[0]) * (1 - k) + (c > 0 ? reach[1] : reach[3]) * k, d = R / Math.pow(u ** 4 + v ** 4, 0.25);
      const [x, y] = this.px(clamp(c * d * PX, -BX, BX), clamp(s * d * PZ, -BZ, BZ)); if (i) p.lineTo(x, y); else p.moveTo(x, y);
    }
    return p;
  }

  draw(view, me, t, dt) {
    if (!this.open) return; this.view = view; this.intro = Math.min(1, this.intro + dt * 3.2);
    const g = this.g, d = this.d, W = this.W, H = this.H; g.setTransform(d, 0, 0, d, 0, 0); g.globalAlpha = 1; g.drawImage(this.base, 0, 0, W, H); this.pick();
    // Infected ground: green haze everywhere outside the front line
    const [lx, ly] = this.px(-BX, -BZ), lw = BX * 2 * this.k, lh = BZ * 2 * this.k, loop = this.front(view.reach), haze = new Path2D(); haze.rect(lx, ly, lw, lh); haze.addPath(loop);
    const q = g.createRadialGradient(this.ox, this.oy, 40 * this.k, this.ox, this.oy, BX * 1.3 * this.k); q.addColorStop(0, 'rgba(90,255,60,.24)'); q.addColorStop(1, 'rgba(50,170,30,.24)'); g.fillStyle = q; g.fill(haze, 'evenodd');
    const line = (x0, y0, x1, y1, col, al, bl) => { g.save(); g.globalAlpha = al; g.strokeStyle = col; g.shadowColor = '#3aa2ff'; g.shadowBlur = bl; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.restore(); };
    // Survey lines from each point someone has to hold out to the edge of the page, front line in white
    POINTS.forEach((P, i) => { if (view.role[i] !== 'def') return; const [x, y] = this.px(this.L.points[i].x, this.L.points[i].z), S = SIDES[P.side] || { x: 1, z: 0 }; if (S.x) line(x, y, x + S.x * W * this.intro, y, '#bfe2ff', 0.5, 8); else line(x, y, x, y + S.z * H * this.intro, '#bfe2ff', 0.5, 8); });
    g.save(); g.strokeStyle = '#fff'; g.shadowColor = GR; g.shadowBlur = 14; g.lineWidth = 2; g.setLineDash([10, 6]); g.lineDashOffset = -t * 14; g.stroke(loop); g.restore();
    const hot = view.meta?.focus || []; g.font = '11px Michroma'; g.textAlign = 'center'; SIDES.forEach((S, i) => { const [x, y] = this.px(S.x * BX, S.z * BZ), on = hot.includes(i), safe = !view.fronts[i]; g.save(); g.translate(x + S.x * 16, y + S.z * 13 + (S.z ? 4 : 0)); if (S.x) g.rotate(S.x * Math.PI / 2); g.fillStyle = on ? GR : safe ? BL : 'rgba(190,215,235,.7)'; g.globalAlpha = on ? 0.65 + 0.35 * Math.sin(t * 6) : 1; g.fillText(S.name.toUpperCase() + (on ? ', HORDE' : safe ? ', SAFE' : ''), 0, 0); g.restore(); });
    // Objectives
    const put = []; // names already on the map, so two never land on each other
    view.points.forEach((p, i) => {
      const P = this.L.points[i], act = !!view.role[i], [x, y] = this.px(this.L.points[i].x, this.L.points[i].z), hum = p.prog > 0, col = hum ? BL : GR, r = 11 * this.k, sm = this.k < 1.6, tiny = this.k < 1.2; if (act) this.burst(g, x, y, 34, col, t + i);
      g.strokeStyle = col; g.lineWidth = act ? 2.4 : 1.2; g.globalAlpha = act ? 1 : 0.4; g.beginPath(); g.arc(x, y, r, 0, 6.3); g.globalAlpha *= 0.3; g.stroke(); g.globalAlpha = act ? 1 : 0.4; g.beginPath(); g.arc(x, y, r, -1.57, -1.57 + Math.abs(p.prog) / 100 * 6.283); g.stroke();
      if (p.humans && p.zombies && act) { g.globalAlpha = 0.4 + 0.4 * Math.sin(t * 9); g.beginPath(); g.arc(x, y, r + 5, 0, 6.3); g.stroke(); }
      g.globalAlpha = act ? 1 : 0.5; g.font = `${act ? sm ? 8 : 10.5 : sm ? 7 : 9}px Michroma`; g.textAlign = 'center'; g.fillStyle = hum ? '#9fd4ff' : '#a6ff8c'; g.shadowColor = '#000'; g.shadowBlur = 5; if (act || !sm) { const hw = g.measureText(P.name).width * 0.62 + 4; const tx = clamp(x, lx + hw, lx + lw - hw); const ty = [y - r - 6, y + r + (act && !tiny ? 26 : 13)].find(v => !put.some(q => Math.abs(q[0] - tx) < q[2] + hw && Math.abs(q[1] - v) < 14)) ?? (act ? y - r - 6 : -99); put.push([tx, ty, hw]); g.fillText(P.name.toUpperCase(), tx, ty); } if (act && !tiny) { g.font = `700 ${sm ? 11 : 13}px Rajdhani`; g.fillStyle = '#e6f2ff'; g.fillText(view.role[i] === 'def' ? (hum ? 'Defend' : 'Retake') : 'Push', x, y + r + 13); } g.shadowBlur = 0; g.globalAlpha = 1;
    });
    for (const z of view.zombies.values()) { const [x, y] = this.px(z.x, z.z); this.mark(g, x, y, z, t); }
    // People
    for (const s of view.soldiers) {
      if (s.hp <= 0) continue; const [x, y] = this.px(s.x, s.z), pl = s.ctrl >= 0, hv = s.id === this.hover, mine = me === s.id, R = (hv ? 26 : pl ? 20 : 15) + Math.sin(t * 3 + s.id) * 1.6;
      g.globalCompositeOperation = 'lighter'; g.drawImage(pl ? this.pc[s.ctrl % 6] : this.gb, x - R, y - R, R * 2, R * 2); g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, pl ? 3.8 : 3, 0, 6.3); g.fill(); g.strokeStyle = pl ? css(PLAYER_COLORS[s.ctrl % 6]) : BL; g.lineWidth = 1.6; g.beginPath(); g.arc(x, y, pl ? 7 : 5.6, 0, 6.3); g.stroke();
      if (s.fresh > 0) { const w = (t * 0.9 + s.id * 0.4) % 1; g.strokeStyle = '#fff'; g.globalAlpha = (1 - w) * Math.min(1, s.fresh); g.beginPath(); g.arc(x, y, 7 + w * 22, 0, 6.3); g.stroke(); g.globalAlpha = 1; } // just landed
      if (s.hp < 0.45) { g.strokeStyle = '#ff5a4a'; g.beginPath(); g.arc(x, y, 9, -1.57, -1.57 + s.hp * 6.28); g.stroke(); }
      if (pl) { g.font = '700 13px Rajdhani'; g.textAlign = 'center'; g.fillStyle = css(PLAYER_COLORS[s.ctrl % 6]); g.fillText(mine ? 'You' : view.name(s.ctrl), x, y - 13); }
    }
    if (this.hover >= 0) { const s = view.soldiers[this.hover], finger = this.tap != null, [x, y] = this.px(s.x, s.z), taken = s.ctrl >= 0 && me !== s.id; line(0, y, W, y, '#fff', 0.8, 10); line(x, 0, x, H, '#fff', 0.8, 10); this.burst(g, x, y, 46, BL, t * 3);
      if (!finger) { const w = 214, bx = clamp(x + 18, 8, W - w - 8), by = clamp(y + 18, 8, H - 92); g.fillStyle = 'rgba(3,8,14,.93)'; g.fillRect(bx, by, w, 72); g.strokeStyle = 'rgba(120,195,255,.8)'; g.lineWidth = 1; g.strokeRect(bx + 0.5, by + 0.5, w - 1, 71); g.textAlign = 'left'; g.font = '13px Michroma'; g.fillStyle = '#eaf5ff'; g.fillText(view.roster(s.id), bx + 12, by + 22);
      g.font = '500 15px Rajdhani'; g.fillStyle = '#9fc6e6'; g.fillText(`${CLASSES[view.cls(s.id)].name}${s.y > 5 ? ', rooftop' : ''}`, bx + 12, by + 41); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(bx + 12, by + 51, 120, 5); g.fillStyle = s.hp < 0.45 ? '#ff5a4a' : BL; g.fillRect(bx + 12, by + 51, 120 * s.hp, 5); g.font = '700 14px Rajdhani'; g.textAlign = 'right'; g.fillStyle = taken ? '#ffb52e' : '#fff'; g.fillText(taken ? 'Taken' : 'Drop in', bx + w - 12, by + 58); } }
    this.c.style.cursor = this.hover >= 0 ? 'pointer' : 'crosshair';
    // Strain key with live counts
    const cnt = new Array(ZTYPES.length).fill(0); let evo = 0; for (const z of view.zombies.values()) { cnt[z.type]++; if (z.evo) evo++; }
    const seen = ZTYPES.map((T, i) => i).filter(i => ZTYPES[i].from <= view.wave || cnt[i]).map(i => [{ type: i, yaw: 0, id: 0 }, `${ZTYPES[i].name} ${cnt[i]}`]); if (evo) seen.push([{ type: 0, yaw: 0, evo: true }, `Mutated ${evo}`]);
    const cw = Math.min(118, (W - 40) / 3), x0 = this.port ? W / 2 - cw * 1.5 + 16 : Math.max(30, this.ox - lw / 2 - 170), y0 = this.port ? H - 150 : this.oy - seen.length * 13;
    seen.forEach(([z, label], n) => { const x = x0 + (this.port ? n % 3 * cw : 0), y = y0 + (this.port ? Math.floor(n / 3) * 24 : n * 28); this.mark(g, x, y, z, t, 1.1); g.font = '500 15px Rajdhani'; g.textAlign = 'left'; g.fillStyle = '#c9f5bd'; g.fillText(label, x + 16, y + 5); });
  }

  // Corner radar, turned to face where you look.
  radar(c, view, me, x, z, yaw, t) {
    const g = c.getContext('2d'), S = c.width, k = S / 92, m = 1.5; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, 6.3); g.clip(); g.fillStyle = 'rgba(3,9,16,.82)'; g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2); g.rotate(yaw); g.scale(k / m, k / m); g.globalAlpha = 0.85; g.drawImage(this.mini, -(BX + x) * m, -(BZ + z) * m); g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0);
    const co = Math.cos(yaw), si = Math.sin(yaw), P = (wx, wz) => { const dx = wx - x, dz = wz - z; return [S / 2 + (dx * co - dz * si) * k, S / 2 + (dx * si + dz * co) * k]; };
    this.L.points.forEach((p, i) => { if (!view.role[i]) return; const [a, b] = P(p.x, p.z); g.strokeStyle = view.points[i].prog > 0 ? BL : GR; g.lineWidth = 2.5; g.beginPath(); g.arc(a, b, 11 * k, 0, 6.3); g.stroke(); });
    for (const q of view.zombies.values()) { const [a, b] = P(q.x, q.z); if (Math.hypot(a - S / 2, b - S / 2) > S / 2) continue; this.mark(g, a, b, { type: q.type, evo: q.evo, id: q.id, yaw: q.yaw - yaw }, t, 1.35); }
    for (const s of view.soldiers) { if (s.hp <= 0 || s.id === me) continue; const [a, b] = P(s.x, s.z); g.fillStyle = s.ctrl >= 0 ? css(PLAYER_COLORS[s.ctrl % 6]) : BL; g.beginPath(); g.arc(a, b, 4, 0, 6.3); g.fill(); }
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(S / 2, S / 2 - 9); g.lineTo(S / 2 + 6, S / 2 + 7); g.lineTo(S / 2, S / 2 + 3); g.lineTo(S / 2 - 6, S / 2 + 7); g.fill(); g.restore(); g.strokeStyle = 'rgba(140,205,255,.75)'; g.lineWidth = 2; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, 6.3); g.stroke();
  }
}
