// The drone's video feed: a low resolution analog picture with a wide lens, static, and flight numbers burned in.
import * as THREE from 'three';

// FEED: change these to restyle the picture.
export const FEED = {
  lines: 260,     // picture height in pixels. Lower is chunkier
  lens: 0.55,     // how much the wide lens bends the edges
  color: 0.72,    // 0 is black and white, 1 is full color
  grain: 0.09,    // static when the signal is perfect
  scan: 0.16,     // how dark the gaps between lines are
};

// 5 by 7 letters, one byte per column, top bit first.
const GLYPHS = Object.fromEntries(('0 3E5149453E,1 00427F4000,2 4261514946,3 2141454B31,4 1814127F10,5 2745454539,6 3C4A494930,7 0171090503,8 3649494936,9 064949291E,A 7E1111117E,B 7F49494936,C 3E41414122,D 7F4141221C,E 7F49494941,F 7F09090901,G 3E4149497A,H 7F0808087F,'
  + 'I 00417F4100,J 2040413F01,K 7F08142241,L 7F40404040,M 7F020C027F,N 7F0408107F,O 3E4141413E,P 7F09090906,Q 3E4151215E,R 7F09192946,S 4649494931,T 01017F0101,U 3F4040403F,V 1F2040201F,W 3F4038403F,X 6314081463,Y 0708700807,Z 6151494543,. 0060600000,: 0036360000,% 2313086462,/ 2010080402,- 0808080808')
  .split(',').map(s => [s[0], s.slice(2).match(/../g).map(h => parseInt(h, 16))]));

const FRAG = /* glsl */`
  varying vec2 vUv; uniform sampler2D t, osd; uniform vec2 res; uniform float time, noise, cut;
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 lens(vec2 uv) { vec2 q = (uv - 0.5) * vec2(res.x / res.y, 1.0); float m = 0.25 * (1.0 + res.x * res.x / (res.y * res.y)); return 0.5 + (uv - 0.5) * (1.0 + LENS * dot(q, q)) / (1.0 + LENS * m); }
  void main() {
    vec2 id = floor(vUv * res), px = 1.0 / res; float f = floor(time * 30.0), row = id.y;
    float bad = clamp(noise + cut, 0.0, 1.0);
    // lines slip sideways when the signal is poor, worst inside a band that rolls through the picture
    float band = smoothstep(0.16, 0.0, abs(fract(vUv.y + time * 0.37) - 0.5)), slip = (hash(vec2(row, f)) - 0.5) * (0.6 + bad * bad * 16.0) + band * bad * bad * 26.0 * (hash(vec2(floor(row / 7.0), f + 3.0)) - 0.35) + cut * 40.0 * sin(row * 0.05 + time * 40.0);
    vec2 uv = (id + 0.5) * px; uv.x += floor(slip + 0.5) * px.x; vec2 s = lens(uv);
    vec3 c = texture2D(t, s).rgb, l = texture2D(t, s - vec2(px.x, 0.0)).rgb, k = c; for (int i = 1; i < 5; i++) k += texture2D(t, s - vec2(px.x * float(i) * 1.6, 0.0)).rgb; k /= 5.0;
    const vec3 Y = vec3(0.299, 0.587, 0.114); float y = dot(c, Y), y0 = dot(k, Y); y += (y - dot(l, Y)) * 0.35; // hard edges, smeared color
    y = 0.05 + pow(clamp(y, 0.0, 1.0), 0.72) * 1.02; vec3 v = vec3(y) + (k - y0) * COLOR * 1.5 * (1.0 - bad * 0.6);
    vec4 o = texture2D(osd, vec2(uv.x, uv.y)); v = mix(v, o.rgb, o.a);
    float g = hash(vec2(floor(id.x * 0.5) + f * 17.0, row + f * 31.0)) - 0.5, d = hash(vec2(id.x + f * 7.0, row * 3.0 + f * 13.0));
    v += g * (GRAIN + bad * 0.75); v = mix(v, vec3(step(0.5, d)), step(1.0 - bad * bad * 0.22, hash(vec2(id.x * 1.7 + f, row + f * 5.0)))); // grain and snow
    float st = hash(vec2(row, f * 1.3)), x0 = hash(vec2(row + 9.0, f)); v += step(st, bad * 0.09 + 0.0015) * smoothstep(0.0, 0.01, vUv.x - x0) * smoothstep(0.05 + bad * 0.3, 0.0, vUv.x - x0) * 0.8; // bright streaks
    v += 0.022 * sin((vUv.y - time * 0.21) * 6.283); // slow brightness roll
    vec3 snow = vec3(0.1 + 0.75 * d * (0.55 + 0.45 * sin(vUv.y * 9.0 + time * 23.0))); v = mix(v, snow, cut);
    v *= 1.0 - SCAN * step(0.62, fract(vUv.y * res.y)); gl_FragColor = vec4(clamp(v, 0.0, 1.0), 1.0);
  }`;

export class Feed {
  constructor() {
    this.cv = document.createElement('canvas'); this.g = this.cv.getContext('2d'); this.tex = new THREE.CanvasTexture(this.cv); this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter; this.tex.generateMipmaps = false;
    this.rt = null; this.w = this.h = 0; this.noise = 0; this.cut = 0; this.t = 0;
    this.mat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG, depthTest: false, depthWrite: false, defines: Object.fromEntries(['lens', 'color', 'grain', 'scan'].map(k => [k.toUpperCase(), FEED[k].toFixed(3)])),
      uniforms: { t: { value: null }, osd: { value: this.tex }, res: { value: new THREE.Vector2() }, time: { value: 0 }, noise: { value: 0 }, cut: { value: 0 } } });
  }
  size(aspect) {
    const h = FEED.lines, w = Math.round(h * aspect); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.rt?.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.cv.width = w; this.cv.height = h; this.tex.dispose(); this.mat.uniforms.res.value.set(w, h); this.mat.uniforms.t.value = this.rt.texture;
  }
  // Where a point of the straight picture (0 to 1) ends up after the lens bends it.
  bend(x, y) { const a = this.w / this.h, qx = (x - 0.5) * a, qy = y - 0.5, r = Math.hypot(qx, qy), C = 1 + FEED.lens * 0.25 * (1 + a * a); let o = r; for (let i = 0; i < 6; i++) o = r * C / (1 + FEED.lens * o * o); const k = r ? o / r : 1; return [0.5 + (x - 0.5) * k, 0.5 + qy * k]; }

  text(s, x, y, { k = 1, right = false, mid = false, color = '#fff' } = {}) {
    const g = this.g, w = s.length * 6 * k - k; if (right) x -= w; if (mid) x -= w / 2; x = Math.round(x);
    for (const [c, o] of [['#000', 1], [color, 0]]) { g.fillStyle = c; for (let i = 0; i < s.length; i++) { const G = GLYPHS[s[i]]; if (!G) continue; for (let u = 0; u < 5; u++) for (let v = 0; v < 7; v++) if (G[u] >> v & 1) g.fillRect(x + (i * 6 + u) * k - o, y + v * k - o, k + o * 2, k + o * 2); } }
  }
  dash(x, y, w, h = 1) { const g = this.g; x = Math.round(x); y = Math.round(y); g.fillStyle = '#000'; g.fillRect(x - 1, y - 1, w + 2, h + 2); g.fillStyle = '#fff'; g.fillRect(x, y, w, h); }

  // s: { t, volts, left, alt, speed, home, dist, link, bombs, ram, roll, pitch, fov, help, marks }
  draw(s, dt) {
    this.t -= dt; if (this.t > 0 || !this.w) return; this.t = 0.045; const { g, w, h } = this, cx = w >> 1, cy = h >> 1, m = Math.round(w * 0.055), top = Math.round(h * 0.07), bot = h - top - 7, blink = s.t % 0.5 < 0.32; g.clearRect(0, 0, w, h);
    for (const [x, y] of s.marks) { g.fillStyle = '#000'; g.fillRect(x - 2, y - 2, 5, 5); g.fillStyle = '#4db4ff'; g.fillRect(x - 1, y - 1, 3, 3); } // squad
    const v = (this.bend(0.5, 0.5 + Math.tan(s.pitch) / Math.tan(s.fov / 2) / 2)[1] - 0.5) * h, c = Math.cos(s.roll), n = Math.sin(s.roll); if (!s.ram && Math.abs(v) < h * 0.33) for (let i = -4; i <= 4; i++) { if (Math.abs(i) < 2) continue; const u = i * w * 0.042; this.dash(cx + u * c - v * n - 3, cy + u * n + v * c, 7); } // horizon
    this.dash(cx - 9, cy, 6); this.dash(cx + 4, cy, 6); this.dash(cx, cy - 1, 1, 3); // crosshair
    const mm = Math.floor(s.t / 60), ss = Math.floor(s.t % 60); this.text(`LQ ${s.link}%`, m, top); this.text(`${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`, w - m, top, { right: true });
    this.text(`${s.speed} KMH`, m, cy - 4); this.text(`${s.alt} M`, w - m, cy - 4, { right: true });
    this.text(`GRENADES ${s.bombs}`, w - m, bot, { right: true }); this.text(`HOME ${s.dist} M`, w - m, bot - 11, { right: true }); this.text(`${s.volts.toFixed(1)} V`, m, bot - 11); if (s.left > 10 || blink) this.text(`BATTERY ${s.left} S`, m, bot);
    const warn = s.link < 45 ? 'SIGNAL IS WEAK' : s.left <= 10 && !s.ram ? 'LAND NOW' : ''; if (warn && blink) this.text(warn, cx, Math.round(h * 0.24), { k: 2, mid: true });
    s.help.forEach((q, i) => this.text(q, cx, bot - (s.help.length - 1 - i) * 11, { mid: true })); this.tex.needsUpdate = true;
  }
  // Called by the renderer once the picture is in this.rt.
  ready(time) { const u = this.mat.uniforms; u.time.value = time % 600; u.noise.value = this.noise; u.cut.value = this.cut; return this.mat; }
}
