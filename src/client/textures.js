// Every texture is painted at load time, so the repo ships no image files.
import * as THREE from 'three';
import { mulberry32 } from '../shared/config.js';

const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
// Paint big, then shrink: hard texels up close, clean mips far away.
const PIXEL = 8;
function shrink(c, k = PIXEL) { const [o, g] = cv(c.width / k, c.height / k); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; }
const tex = (src, srgb, aniso = 8) => { const c = src.small || shrink(src), t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };

function normalFrom(big, strength) {
  const hc = shrink(big);
  const w = hc.width, h = hc.height, s = hc.getContext('2d').getImageData(0, 0, w, h).data, [c, g] = cv(w, h), o = g.createImageData(w, h), d = o.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = s[(y * w + (x + w - 1) % w) * 4], r = s[(y * w + (x + 1) % w) * 4], u = s[((y + h - 1) % h * w + x) * 4], b = s[((y + 1) % h * w + x) * 4];
    const nx = (l - r) / 255 * strength, ny = (b - u) / 255 * strength, k = 1 / Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
    d[i] = (nx * k * 0.5 + 0.5) * 255; d[i + 1] = (ny * k * 0.5 + 0.5) * 255; d[i + 2] = (k * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(o, 0, 0); c.small = c; return tex(c, false);
}
function speckle(g, w, h, n, rnd, a, sz = 2) { for (let i = 0; i < n; i++) { const v = rnd() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${rnd() * a})`; const s = 1 + rnd() * sz; g.fillRect(rnd() * w, rnd() * h, s, s); } }

// One tile is 4 x 4 windows. Map = colour, orm = R window mask, G roughness, B metalness.
export function facade(style) {
  const S = 1024, N = 4, q = S / N, rnd = mulberry32(100 + style * 17);
  const [c, g] = cv(S), [hc, h] = cv(S), [oc, o] = cv(S);
  const walls = ['#8a5140', '#a39a8c', '#b9b7b1', '#5b6672', '#c0ab88'], frames = ['#2f2b29', '#d9d4c8', '#5b6066', '#22272d', '#efe6d2'];
  g.fillStyle = walls[style]; g.fillRect(0, 0, S, S); h.fillStyle = '#909090'; h.fillRect(0, 0, S, S); o.fillStyle = 'rgb(0,225,0)'; o.fillRect(0, 0, S, S);
  if (style === 0) for (let y = 0; y < 64; y++) for (let x = 0; x < 34; x++) { // brick courses
    const bx = x * 32 - (y % 2 ? 16 : 0), by = y * 16, v = rnd() * 0.32; g.fillStyle = `rgba(${rnd() < 0.5 ? '35,12,8' : '190,120,95'},${v})`; g.fillRect(bx + 1, by + 1, 30, 14); h.fillStyle = `rgb(${150 + rnd() * 30 | 0},0,0)`; h.fillRect(bx + 2, by + 2, 28, 12);
  } else if (style === 3) for (let i = 0; i < N; i++) { // curtain wall
    g.fillStyle = '#39414a'; g.fillRect(0, i * q + q * 0.84, S, q * 0.16); h.fillStyle = '#b0b0b0'; h.fillRect(0, i * q + q * 0.84, S, q * 0.16);
  } else for (let y = 0; y < 8; y++) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, y * 128, S, 3); h.fillStyle = '#505050'; h.fillRect(0, y * 128, S, 4); if (style !== 1) for (let x = 0; x < 8; x++) { g.fillRect(x * 128, y * 128, 3, 128); h.fillRect(x * 128, y * 128, 4, 128); } }
  speckle(g, S, S, 3500, rnd, 0.16, 9);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const big = style === 3, mx = big ? 8 : style === 2 ? 26 : 58, my = big ? 10 : 42, ww = q - mx * 2, wh = big ? q * 0.8 : q - my * 2 - 12, x = i * q + mx, y = j * q + my;
    if (!big) { // surround, sill, lintel
      g.fillStyle = frames[style]; g.fillRect(x - 11, y - 11, ww + 22, wh + 22); h.fillStyle = '#d8d8d8'; h.fillRect(x - 11, y - 11, ww + 22, wh + 22);
      g.fillStyle = style === 0 ? '#b7aa98' : '#d3cdc0'; g.fillRect(x - 20, y + wh + 9, ww + 40, 15); h.fillStyle = '#ffffff'; h.fillRect(x - 20, y + wh + 9, ww + 40, 15);
      const st = g.createLinearGradient(0, y + wh + 24, 0, y + wh + 100); st.addColorStop(0, 'rgba(20,16,12,.42)'); st.addColorStop(1, 'rgba(20,16,12,0)'); g.fillStyle = st; g.fillRect(x - 12, y + wh + 24, ww + 24, 76);
    }
    h.fillStyle = '#181818'; h.fillRect(x, y, ww, wh);
    const gr = g.createLinearGradient(x, y, x + ww * 0.5, y + wh); gr.addColorStop(0, '#26323d'); gr.addColorStop(1, '#10161c'); g.fillStyle = gr; g.fillRect(x, y, ww, wh);
    if (rnd() < 0.5) { g.fillStyle = `rgba(${rnd() < 0.5 ? '150,135,110' : '90,100,110'},.55)`; g.fillRect(x, y, ww, wh * (0.15 + rnd() * 0.5)); } // blinds
    o.fillStyle = 'rgb(255,28,90)'; o.fillRect(x, y, ww, wh);
    g.fillStyle = frames[style]; h.fillStyle = '#a0a0a0'; o.fillStyle = 'rgb(0,150,40)';
    for (const G of [g, h, o]) { G.fillRect(x + ww / 2 - 5, y, 10, wh); if (!big) G.fillRect(x, y + wh * 0.42, ww, 9); else G.fillRect(x - 8, y, 9, wh); }
  }
  return { map: tex(c, true), normalMap: normalFrom(hc, 3), orm: tex(oc, false) };
}

// Ground floors: shop fronts, shutters, doors. Four bays per tile, one storey tall.
export function shops() {
  const W = 2048, H = 512, rnd = mulberry32(5), [c, g] = cv(W, H), [hc, h] = cv(W, H), [oc, o] = cv(W, H);
  g.fillStyle = '#4c4844'; g.fillRect(0, 0, W, H); h.fillStyle = '#a0a0a0'; h.fillRect(0, 0, W, H); o.fillStyle = 'rgb(0,215,0)'; o.fillRect(0, 0, W, H);
  const names = ['DINER', 'PHARMACY', 'PAWN & LOAN', 'LAUNDRY'], cols = ['#a8322a', '#1f6b52', '#c08a24', '#2a5a92'];
  for (let i = 0; i < 4; i++) {
    const x = i * 512; g.fillStyle = '#6a645c'; g.fillRect(x, 0, 26, H); h.fillStyle = '#e8e8e8'; h.fillRect(x, 0, 26, H);
    g.fillStyle = cols[i]; g.fillRect(x + 40, 30, 458, 92); h.fillStyle = '#f0f0f0'; h.fillRect(x + 40, 30, 458, 92);
    g.fillStyle = '#f4ead2'; g.font = '700 62px Rajdhani, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(names[i], x + 269, 80);
    o.fillStyle = 'rgb(150,150,0)'; o.font = g.font; o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText(names[i], x + 269, 80);
    if (i % 2) { // steel shutter with graffiti
      for (let k = 0; k < 22; k++) { g.fillStyle = k % 2 ? '#7d8186' : '#686c72'; g.fillRect(x + 48, 140 + k * 16.4, 440, 16.4); h.fillStyle = k % 2 ? '#808080' : '#404040'; h.fillRect(x + 48, 140 + k * 16.4, 440, 9); }
      o.fillStyle = 'rgb(0,120,190)'; o.fillRect(x + 48, 140, 440, 360);
      g.save(); g.translate(x + 268, 330); g.rotate(-0.09); g.font = '400 92px Michroma, sans-serif'; g.fillStyle = i === 1 ? 'rgba(214,60,40,.88)' : 'rgba(240,190,60,.85)'; g.fillText(i === 1 ? 'STAY OUT' : 'NO FOOD', 0, 0); g.restore();
    } else {
      g.fillStyle = '#131b20'; g.fillRect(x + 48, 140, 290, 280); g.fillRect(x + 366, 140, 122, 372); h.fillStyle = '#202020'; h.fillRect(x + 48, 140, 290, 280); h.fillRect(x + 366, 140, 122, 372);
      o.fillStyle = 'rgb(255,30,90)'; o.fillRect(x + 48, 140, 290, 280); o.fillRect(x + 380, 154, 94, 240);
      g.fillStyle = 'rgba(120,150,150,.13)'; g.beginPath(); g.moveTo(x + 90, 140); g.lineTo(x + 160, 140); g.lineTo(x + 100, 420); g.lineTo(x + 48, 420); g.fill();
      if (i === 2) { g.strokeStyle = '#7b5a3a'; g.lineWidth = 34; for (const [a, b] of [[180, 260], [270, 230], [360, 390]]) { g.beginPath(); g.moveTo(x + 40, a); g.lineTo(x + 346, b); g.stroke(); } }
      g.fillStyle = '#2e2b29'; g.fillRect(x + 48, 420, 290, 92);
    }
  }
  speckle(g, W, H, 9000, rnd, 0.1, 3);
  const st = g.createLinearGradient(0, H - 130, 0, H); st.addColorStop(0, 'rgba(15,12,10,0)'); st.addColorStop(1, 'rgba(15,12,10,.6)'); g.fillStyle = st; g.fillRect(0, H - 130, W, 130);
  return { map: tex(c, true), normalMap: normalFrom(hc, 2.4), orm: tex(oc, false) };
}

export function asphalt() {
  const S = 1024, rnd = mulberry32(9), [c, g] = cv(S), [hc, h] = cv(S);
  g.fillStyle = '#4b4b4e'; g.fillRect(0, 0, S, S); h.fillStyle = '#808080'; h.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) { const r = 60 + rnd() * 160, x = rnd() * S, y = rnd() * S; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); const v = rnd() < 0.5 ? '20,20,22' : '110,106,100'; gr.addColorStop(0, `rgba(${v},.13)`); gr.addColorStop(1, `rgba(${v},0)`); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); } }
  speckle(g, S, S, 9000, rnd, 0.34, 9); speckle(h, S, S, 9000, rnd, 0.5, 9);
  g.fillStyle = 'rgba(22,22,25,.5)'; for (let i = 0; i < 4; i++) g.fillRect(60 + rnd() * 760, 60 + rnd() * 760, 70 + rnd() * 130, 60 + rnd() * 100);
  for (let i = 0; i < 13; i++) { let x = 80 + rnd() * 860, y = 80 + rnd() * 860, a = rnd() * 6.28; g.strokeStyle = 'rgba(12,12,14,.8)'; h.strokeStyle = 'rgba(0,0,0,.9)'; g.lineWidth = h.lineWidth = 1.5 + rnd() * 2; g.beginPath(); h.beginPath(); g.moveTo(x, y); h.moveTo(x, y); for (let k = 0; k < 16; k++) { a += (rnd() - 0.5) * 1.3; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); h.lineTo(x, y); } g.stroke(); h.stroke(); }
  return { map: tex(c, true, 12), normalMap: normalFrom(hc, 1.5) };
}
export function paving() {
  const S = 512, rnd = mulberry32(21), [c, g] = cv(S), [hc, h] = cv(S);
  g.fillStyle = '#5e5b57'; g.fillRect(0, 0, S, S); h.fillStyle = '#303030'; h.fillRect(0, 0, S, S);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = 118 + rnd() * 30 | 0; g.fillStyle = `rgb(${v},${v - 4},${v - 10})`; g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124); const t = 165 + rnd() * 40 | 0; h.fillStyle = `rgb(${t},${t},${t})`; h.fillRect(x * 128 + 3, y * 128 + 3, 122, 122); }
  speckle(g, S, S, 3000, rnd, 0.25, 9); speckle(h, S, S, 2500, rnd, 0.3, 9);
  return { map: tex(c, true, 12), normalMap: normalFrom(hc, 1.6) };
}

// City-wide shade map: contact shadow around everything that stands on the ground, plus stains.
export function shadeMap(colliders, bx, bz) {
  const k = 4, [c, g] = cv(Math.round(bx * 2 * k), Math.round(bz * 2 * k)), rnd = mulberry32(4);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 260; i++) { const r = 5 + rnd() * 26, x = rnd() * c.width, y = rnd() * c.height, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(60,45,40,.4)'); gr.addColorStop(1, 'rgba(60,45,40,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  g.fillStyle = '#000'; g.shadowColor = '#000';
  for (const b of colliders) { if (b[1] > 1 || b[3] - b[0] > 150 || b[5] - b[2] > 150) continue; const tall = b[4] > 6; g.shadowBlur = tall ? 22 : 7; g.globalAlpha = tall ? 0.85 : 0.6; g.fillRect((b[0] + bx) * k, (b[2] + bz) * k, (b[3] - b[0]) * k, (b[5] - b[2]) * k); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; return t;
}

// 2 x 2 atlas for particles: smoke, glow, spark, splat.
export function particleAtlas() {
  const S = 256, H = S / 2, [c, g] = cv(S), rnd = mulberry32(31); // shrunk to 32 px sprites at the end
  const blob = (x, y, r, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 34; i++) { const a = rnd() * 6.28, d = rnd() * 30; blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 14 + rnd() * 18, 0.2); }
  blob(H + 64, 64, 60, 0.8); blob(H + 64, 64, 28, 0.9);
  blob(64, H + 64, 26, 1); blob(64, H + 64, 14, 1);
  g.fillStyle = '#fff'; for (let i = 0; i < 26; i++) { const a = rnd() * 6.28, d = rnd() * rnd() * 52; g.beginPath(); g.arc(H + 64 + Math.cos(a) * d, H + 64 + Math.sin(a) * d, 2 + rnd() * 11 * (1 - d / 60), 0, 6.3); g.fill(); }
  const t = new THREE.CanvasTexture(shrink(c, 4)); t.flipY = false; t.magFilter = THREE.NearestFilter; return t;
}
