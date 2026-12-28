// All sound is synthesised. Nothing to download.
export class Sound {
  constructor() { this.ctx = null; this.vol = 0.7; this.pos = { x: 0, z: 0, yaw: 0 }; this.voices = 0; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const c = this.ctx = new A(); this.out = c.createGain(); this.out.gain.value = this.vol; const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; this.out.connect(comp).connect(c.destination);
    const n = c.sampleRate * 2, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // Night ambience: low wind plus a distant city hum
    const w = c.createBufferSource(); w.buffer = b; w.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 190; const g = c.createGain(); g.gain.value = 0.13; const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 0.09; lg.gain.value = 0.05; l.connect(lg).connect(g.gain); l.start(); w.connect(f).connect(g).connect(this.out); w.start();
    const o = c.createOscillator(), og = c.createGain(); o.type = 'sine'; o.frequency.value = 46; og.gain.value = 0.05; o.connect(og).connect(this.out); o.start(); if (this.sky) this.weather(this.sky);
  }
  // What the weather sounds like, under everything else.
  weather(kind) {
    this.sky = kind; if (!this.ctx) return; const c = this.ctx; this.skyG?.gain.setTargetAtTime(0, c.currentTime, 0.4); this.skyS?.stop(c.currentTime + 3); this.skyG = this.skyS = null; const K = { rain: ['highpass', 1500, 0.035], snow: ['bandpass', 420, 0.1], dust: ['bandpass', 300, 0.09] }[kind]; if (!K) return;
    const s = this.skyS = c.createBufferSource(), f = c.createBiquadFilter(), g = this.skyG = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = K[0]; f.frequency.value = K[1]; g.gain.value = 0; g.gain.setTargetAtTime(K[2], c.currentTime, 0.8); s.connect(f).connect(g).connect(this.out); s.start();
  }
  setVolume(v) { this.vol = v; if (this.out) this.out.gain.value = v; }
  // Your drone's rotors: one steady hum that follows the throttle. v 0 turns it off.
  hum(v, f = 1) {
    if (!this.ctx) return; const c = this.ctx; if (!this.rotor) { if (!v) return; const g = c.createGain(), lp = c.createBiquadFilter(); g.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 1100; lp.connect(g).connect(this.out); this.rotor = { g, os: [176, 181, 264].map(h => { const o = c.createOscillator(); o.type = 'sawtooth'; o.connect(lp); o.start(); return [o, h]; }) }; }
    this.rotor.g.gain.setTargetAtTime(v * 0.05, c.currentTime, 0.08); for (const [o, h] of this.rotor.os) o.frequency.setTargetAtTime(h * f, c.currentTime, 0.07);
  }
  // Distance gain and stereo pan for a world position. null = in your head.
  bus(x, z, ref = 12, gain = 1) {
    const c = this.ctx, g = c.createGain(); let v = gain, pan = 0;
    if (x != null) { const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz); v *= ref / (ref + d); if (d > 0.5) pan = (dx * Math.cos(this.pos.yaw) - dz * Math.sin(this.pos.yaw)) / d * 0.8; }
    g.gain.value = v; if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(this.out); } else g.connect(this.out); return v < 0.012 ? null : g;
  }
  burst(bus, { t = 0, dur = 0.2, f0 = 3000, f1 = 300, type = 'lowpass', q = 0.8, g = 1, a = 0.001 }) { if (!bus) return; const c = this.ctx, n = c.currentTime + t, s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, n); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), n + dur); const e = c.createGain(); e.gain.setValueAtTime(0.0001, n); e.gain.linearRampToValueAtTime(g, n + a); e.gain.exponentialRampToValueAtTime(0.0008, n + dur); s.connect(f).connect(e).connect(bus); s.start(n, Math.random()); s.stop(n + dur + 0.02); this.voices++; s.onended = () => this.voices--; }
  tone(bus, { t = 0, dur = 0.15, f0 = 200, f1 = 60, type = 'sine', g = 1, a = 0.002 }) { if (!bus) return; const c = this.ctx, n = c.currentTime + t, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), n + dur); const e = c.createGain(); e.gain.setValueAtTime(0.0001, n); e.gain.linearRampToValueAtTime(g, n + a); e.gain.exponentialRampToValueAtTime(0.0008, n + dur); o.connect(e).connect(bus); o.start(n); o.stop(n + dur + 0.02); }
  play(name, x = null, z = null, o = {}) {
    if (!this.ctx || (this.voices > 44 && x != null)) return; const B = (ref, g) => this.bus(x, z, ref, g); let b;
    switch (name) {
      case 'shot': {
        const K = { rifle: [2600, 0.17, 150, 0.8], smg: [3400, 0.11, 190, 0.6], shotgun: [1700, 0.34, 95, 1.2], auto12: [1900, 0.24, 105, 1], sniper: [2100, 0.6, 80, 1.4], dmr: [2300, 0.3, 110, 1], lmg: [2200, 0.17, 125, 0.85], minigun: [2700, 0.1, 150, 0.6], pistol: [3000, 0.14, 170, 0.7], revolver: [2000, 0.32, 100, 1.1] }[o.w] || [2600, 0.17, 150, 0.8];
        b = B(16, (x == null ? 0.5 : 0.75) * K[3] * (o.quiet ? 0.35 : 1)); if (!b) return; const pi = 0.94 + Math.random() * 0.12;
        this.burst(b, { f0: (o.quiet ? 900 : K[0]) * pi, f1: 220, dur: K[1], g: 0.9 }); if (!o.quiet) this.burst(b, { f0: 6000, f1: 2500, dur: 0.03, g: 0.5, type: 'highpass' }); this.tone(b, { f0: K[2] * pi, f1: 42, dur: K[1] * 0.7, g: 0.9 });
        if (x == null && !o.quiet) this.burst(b, { t: 0.05, f0: 700, f1: 160, dur: 0.45, g: 0.13 }); break; }
      case 'boom': { b = B(38, 1.1 * Math.min(1.3, (o.r || 7) / 8)); if (!b) return; this.burst(b, { f0: 1500, f1: 60, dur: 1.5, g: 1.1 }); this.tone(b, { f0: 110, f1: 24, dur: 0.9, g: 1.2 }); this.burst(b, { f0: 5000, f1: 900, dur: 0.09, g: 0.7 }); break; }
      case 'launch': b = B(20, x == null ? 0.7 : 0.9); if (!b) return; if (o.w === 'mgl') { this.tone(b, { f0: 190, f1: 60, dur: 0.16, g: 1.1 }); this.burst(b, { f0: 1100, f1: 220, dur: 0.14, g: 0.9 }); break; } this.burst(b, { f0: 3800, f1: 260, dur: 0.75, g: 1.1 }); this.tone(b, { f0: 130, f1: 38, dur: 0.4, g: 1 }); this.burst(b, { t: 0.08, f0: 1400, f1: 500, dur: 1.1, g: 0.4, type: 'bandpass', q: 1.4 }); break;
      case 'stun': b = B(30, 0.9); if (!b) return; this.burst(b, { f0: 7000, f1: 900, dur: 0.16, g: 1.2 }); this.tone(b, { f0: 210, f1: 60, dur: 0.18, g: 0.9 }); this.tone(b, { t: 0.05, f0: 3100, f1: 3000, dur: 1.3, g: 0.09 }); break;
      case 'sizzle': b = B(20, 0.7); if (!b) return; this.burst(b, { f0: 6500, f1: 2600, dur: 1.6, g: 0.6, type: 'highpass' }); this.burst(b, { f0: 900, f1: 200, dur: 0.6, g: 0.9 }); break;
      case 'stick': b = B(8, 0.5); if (!b) return; this.burst(b, { f0: 900, f1: 260, dur: 0.07, g: 1 }); this.tone(b, { t: 0.12, f0: 2300, f1: 2280, dur: 0.05, g: 0.35, type: 'square' }); break;
      case 'beep': b = B(1, 0.2); for (const t of [0, 0.09]) this.tone(b, { t, f0: 2600, f1: 2580, dur: 0.05, g: 0.6, type: 'square' }); break;
      case 'static': b = B(1, 0.3); this.burst(b, { f0: 5200, f1: 3600, dur: 0.5, g: 0.8, type: 'highpass' }); this.tone(b, { f0: 118, f1: 116, dur: 0.4, g: 0.3, type: 'sawtooth' }); break;
      case 'buzz': b = B(7, 0.35); if (b) for (const f of [188, 251]) this.tone(b, { f0: f, f1: f * 1.02, dur: 0.24, g: 0.3, type: 'sawtooth', a: 0.06 }); break;
      case 'brrt': b = this.bus(null, null, 1, 0.34); this.burst(b, { f0: 900, f1: 380, dur: 0.12, g: 1 }); this.tone(b, { f0: 74, f1: 62, dur: 0.12, g: 0.7, type: 'sawtooth' }); break;
      case 'thump': b = B(60, 0.5); if (b) { this.tone(b, { f0: 95, f1: 40, dur: 0.16, g: 1 }); this.burst(b, { f0: 1200, f1: 200, dur: 0.12, g: 0.6 }); } break;
      case 'hit': b = B(1, 0.22); this.tone(b, { f0: o.head ? 1900 : 1150, f1: o.head ? 1500 : 900, dur: 0.05, g: 0.8, type: 'triangle' }); break;
      case 'kill': b = B(1, 0.24); this.tone(b, { f0: 760, f1: 740, dur: 0.07, g: 0.8, type: 'triangle' }); this.tone(b, { t: 0.055, f0: o.head ? 1520 : 1140, f1: o.head ? 1500 : 1120, dur: 0.12, g: 0.7, type: 'triangle' }); break;
      case 'squish': b = B(7, 0.4); if (b) this.burst(b, { f0: 800, f1: 180, dur: 0.11, g: 0.9, q: 3 }); break;
      case 'growl': { b = B(7, 0.5); if (!b) return; const f = (o.big ? 46 : 82) + Math.random() * 40; this.tone(b, { f0: f * 1.25, f1: f * 0.7, dur: 0.75 + Math.random() * 0.5, g: 0.35, type: 'sawtooth', a: 0.12 }); this.burst(b, { f0: 620, f1: 300, dur: 0.7, g: 0.42, q: 5, type: 'bandpass', a: 0.1 }); break; }
      case 'scream': b = B(34, 0.55); if (b) { for (const d of [0, 7, 19]) this.tone(b, { f0: 780 + d * 9, f1: 1500 + d * 11, dur: 1.2, g: 0.2, type: 'sawtooth', a: 0.15 }); this.burst(b, { f0: 2600, f1: 1800, dur: 1.2, g: 0.4, type: 'bandpass', q: 2, a: 0.1 }); } break;
      case 'mutate': b = B(12, 0.6); if (b) { this.burst(b, { f0: 300, f1: 1900, dur: 0.7, g: 0.6, q: 6, type: 'bandpass', a: 0.2 }); this.tone(b, { f0: 60, f1: 190, dur: 0.7, g: 0.5, type: 'sawtooth', a: 0.2 }); } break;
      case 'spit': b = B(9, 0.5); if (b) this.burst(b, { f0: 1500, f1: 400, dur: 0.25, g: 0.8, q: 4, type: 'bandpass' }); break;
      case 'hurt': b = B(1, 0.55); this.burst(b, { f0: 500, f1: 90, dur: 0.22, g: 1 }); this.tone(b, { f0: 130, f1: 50, dur: 0.2, g: 0.8 }); break;
      case 'click': b = B(1, 0.2); this.burst(b, { f0: 5200, f1: 2000, dur: 0.025, g: 0.9, type: 'bandpass', q: 2 }); break;
      case 'ui': b = B(1, 0.12); this.tone(b, { f0: 1480, f1: 1420, dur: 0.045, g: 0.7, type: 'square' }); break;
      case 'mag': b = B(1, 0.32); this.burst(b, { f0: 2600, f1: 900, dur: 0.05, g: 0.9, type: 'bandpass', q: 1.5 }); this.burst(b, { t: 0.07, f0: 3600, f1: 1500, dur: 0.035, g: 0.6, type: 'bandpass', q: 2 }); break;
      case 'step': b = B(1, 0.09); this.burst(b, { f0: 700 + Math.random() * 300, f1: 160, dur: 0.07, g: 0.9 }); break;
      case 'jump': b = B(1, 0.12); this.burst(b, { f0: 900, f1: 300, dur: 0.12, g: 0.8 }); break;
      case 'jet': b = B(1, 0.22); this.burst(b, { f0: 500, f1: 1800, dur: 0.24, g: 0.7, type: 'bandpass', q: 1.2 }); break;
      case 'slide': b = B(1, 0.2); this.burst(b, { f0: 1500, f1: 400, dur: 0.45, g: 0.6 }); break;
      case 'whoosh': b = B(1, 0.55); this.burst(b, { f0: 160, f1: 2400, dur: 0.24, g: 0.8, type: 'bandpass', q: 1, a: 0.12 }); this.burst(b, { t: 0.2, f0: 2200, f1: 140, dur: 0.4, g: 0.6, type: 'bandpass', q: 1 }); this.tone(b, { f0: 70, f1: 34, dur: 0.4, g: 0.9 }); break;
      case 'flyby': b = B(1, 0.7); this.burst(b, { f0: 300, f1: 1500, dur: 1.3, g: 0.8, type: 'bandpass', q: 0.8, a: 0.8 }); this.burst(b, { t: 1.2, f0: 1100, f1: 100, dur: 1.8, g: 0.8, q: 0.8 }); break;
      case 'horde': b = B(1, 0.34); for (let i = 0; i < 3; i++) { this.tone(b, { t: i * 0.95, f0: 300, f1: 560, dur: 0.5, g: 0.5, type: 'sawtooth', a: 0.12 }); this.tone(b, { t: i * 0.95 + 0.45, f0: 560, f1: 290, dur: 0.5, g: 0.5, type: 'sawtooth', a: 0.02 }); } break;
      case 'good': b = B(1, 0.26); [523, 659, 784, 1047].forEach((f, i) => this.tone(b, { t: i * 0.09, f0: f, f1: f, dur: 0.3, g: 0.6, type: 'triangle' })); break;
      case 'bad': b = B(1, 0.32); [330, 277, 220, 165].forEach((f, i) => this.tone(b, { t: i * 0.14, f0: f, f1: f * 0.97, dur: 0.4, g: 0.5, type: 'sawtooth' })); break;
    }
  }
}
