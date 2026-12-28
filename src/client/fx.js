// Particles, tracers, decals, short lived lights, capture point markers.
import * as THREE from 'three';
import { U, HUMAN, INFECTED } from './gfx.js';
import { particleAtlas } from './textures.js';
import { groundH } from '../shared/layout.js';
import { POINT_RADIUS, BLASTS } from '../shared/config.js';

const R = Math.random, rr = (a, b) => a + R() * (b - a);
const SMOKE = 0, GLOW = 1, DOT = 2, SPLAT = 3;

export class FX {
  constructor(gfx, world, layout) {
    this.gfx = gfx; this.world = world; this.max = gfx.q.parts; this.n = 0; this.shake = 0; this.layout = layout;
    this.P = Array.from({ length: this.max }, () => ({ life: 0 })); this.head = 0;
    const atlas = particleAtlas(); this.atlas = atlas;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.aP = at('iP', 3); this.aC = at('iC', 4); this.aS = at('iS', 4); this.geo = g;
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U, map: { value: atlas } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec3 iP; attribute vec4 iC, iS; varying vec4 vC; varying vec2 vU; varying float vA; void main(){ vC = iC; vA = iS.w; float c = cos(iS.y), s = sin(iS.y); vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * iS.x; float t = iS.z; vU = (position.xy + 0.5) * 0.5 + vec2(mod(t, 2.0), floor(t * 0.5)) * 0.5; vec4 v = viewMatrix * vec4(iP, 1.0); float near = clamp(iS.x * 0.55 / max(0.1, -v.z), 0.0, 0.7) * step(0.9, iS.x); v.xyz *= 1.0 - near; q *= 1.0 - near; /* big puffs slide toward the camera so the street does not slice them */ vC.a *= smoothstep(0.15, 0.7, -v.z) * exp(v.z * 0.0035); v.xy += q; gl_Position = projectionMatrix * v; }',
      fragmentShader: 'uniform sampler2D map; varying vec4 vC; varying vec2 vU; varying float vA; void main(){ float a = texture2D(map, vU).a * vC.a; if (a < 0.004) discard; a = floor(a * 10.0 + 0.5) / 10.0; gl_FragColor = vec4(vC.rgb * a, a * (1.0 - vA)); }',
    });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; gfx.scene.add(this.mesh);

    this.tr = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 128); this.tr.frustumCulled = false; this.tr.count = 0; this.tr.setColorAt(0, new THREE.Color()); gfx.scene.add(this.tr); this.tracers = [];
    const dg = new THREE.PlaneGeometry(1, 1), u = dg.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, u.getX(i) * 0.5 + 0.5, u.getY(i) * 0.5 + 0.5);
    this.dec = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ map: atlas, transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 220); this.dec.count = 0; this.dec.frustumCulled = false; this.dec.receiveShadow = true; this.dec.setColorAt(0, new THREE.Color()); this.decI = 0; gfx.scene.add(this.dec);

    this.lights = Array.from({ length: gfx.q.lights }, () => { const l = new THREE.PointLight(0xffffff, 0, 30, 1.8); l.decayK = 10; gfx.scene.add(l); return l; });
    this.fires = layout.fires; this.fireT = 0; this.spots = []; // spots: fires that burn out, { x, y, z, s, t }
    this.markers = layout.points.map(p => this.marker(p));
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.c = new THREE.Color(); this.zf = new THREE.Vector3(0, 0, 1);
  }

  // A new city: its walls, its fires and its points.
  setMap(world, layout) {
    this.world = world; this.layout = layout; this.fires = layout.fires; this.spots = []; this.tracers = []; for (const s of this.P) s.life = 0; this.dec.count = this.decI = 0; for (const l of this.lights) l.intensity = 0;
    layout.points.forEach((p, i) => { const m = this.markers[i]; m.ring.position.set(p.x, 0.19, p.z); m.beam.position.set(p.x, 0.2, p.z); });
  }

  marker(p) {
    const uni = { uTime: U.uTime, col: { value: new THREE.Color() }, prog: { value: 1 }, on: { value: 1 } };
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(POINT_RADIUS * 2.2, POINT_RADIUS * 2.2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime, prog, on; uniform vec3 col; varying vec2 vP; void main(){ vec2 p = floor(vP * 12.0) / 12.0; float r = length(p), a = atan(p.y, p.x); float ring = step(abs(r - ${POINT_RADIUS.toFixed(1)}), 0.10); float arc = step(abs(r - ${(POINT_RADIUS - 0.5).toFixed(1)}), 0.17) * step((a + 3.14159) / 6.28318, prog); float dash = step(abs(r - ${(POINT_RADIUS - 1.1).toFixed(1)}), 0.06) * step(0.5, fract(a * 9.549 + uTime * 0.35)); float sweep = pow(fract(a / 6.28318 - uTime * 0.12), 9.0) * step(r, ${POINT_RADIUS.toFixed(1)}) * 0.10; gl_FragColor = vec4(col * (ring * 0.9 + arc * 1.8 + dash * 0.6 + sweep) * on, 1.0); }` }));
    ring.position.set(p.x, 0.19, p.z);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 90, 14, 1, true).translate(0, 45, 0), new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float vH; varying vec3 vN, vV; void main(){ vH = position.y / 90.0; vec4 v = modelViewMatrix * vec4(position,1.0); vN = normalMatrix * normal; vV = v.xyz; gl_Position = projectionMatrix * v; }', fragmentShader: 'uniform vec3 col; uniform float on, uTime; varying float vH; varying vec3 vN, vV; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(col * on * pow(f, 2.0) * pow(1.0 - vH, 1.6) * (0.5 + 0.12 * sin(vH * 120.0 - uTime * 5.0)), 1.0); }' }));
    beam.position.set(p.x, 0.2, p.z); this.gfx.scene.add(ring, beam); return { ring, beam, uni };
  }
  setPoint(i, prog, active, contested) { const u = this.markers[i].uni; u.col.value.copy(prog > 0 ? HUMAN : INFECTED); if (contested && Math.sin(U.uTime.value * 9) > 0) u.col.value.multiplyScalar(0.35); u.prog.value = Math.abs(prog) / 100; u.on.value = active ? 1 : 0.16; }

  p(o) {
    let s = null; for (let k = 0; k < 6; k++) { const q = this.P[this.head]; this.head = (this.head + 1) % this.max; if (!s || q.life < s.life) s = q; if (s.life <= 0) break; }
    s.grav = 0; s.drag = 0; s.grow = 0; s.add = 0; s.rot = R() * 6.28; s.spin = 0; s.type = SMOKE; s.vx = s.vy = s.vz = 0; s.a = 1; s.floor = false; Object.assign(s, o); s.max = s.life; return s;
  }
  light(x, y, z, hex, power, decay = 9, dist = 26) { const L = this.lights; let l = L[0]; for (const q of L) if (q.intensity < l.intensity) l = q; if (l.intensity > power) return; l.color.set(hex); l.intensity = power; l.position.set(x, y, z); l.decayK = decay; l.distance = dist; }

  blood(x, y, z, dx, dz, n = 7, green = false) {
    for (let i = 0; i < n; i++) this.p({ x, y, z, vx: dx * rr(1, 5) + rr(-1.4, 1.4), vy: rr(-0.4, 3), vz: dz * rr(1, 5) + rr(-1.4, 1.4), life: rr(0.3, 0.75), size: rr(0.05, 0.13), type: DOT, r: green ? 0.1 : 0.26, g: green ? 0.55 : 0.008, b: 0.01, grav: 11 });
    this.p({ x, y, z, vx: dx * 1.4, vy: 0.4, vz: dz * 1.4, life: 0.32, size: 0.3, grow: 1.5, type: SPLAT, r: green ? 0.08 : 0.2, g: green ? 0.4 : 0.006, b: 0.01, a: 0.85, drag: 3 });
  }
  sparks(x, y, z, nx, ny, nz, n = 5) {
    for (let i = 0; i < n; i++) this.p({ x, y, z, vx: nx * rr(1, 5) + rr(-2.5, 2.5), vy: ny * rr(1, 5) + rr(-1, 3), vz: nz * rr(1, 5) + rr(-2.5, 2.5), life: rr(0.12, 0.4), size: rr(0.03, 0.06), type: DOT, r: 9, g: 5, b: 1.6, add: 1, grav: 12 });
    this.p({ x: x + nx * 0.1, y: y + ny * 0.1, z: z + nz * 0.1, vx: nx * 0.8, vy: ny * 0.8 + 0.4, vz: nz * 0.8, life: 0.6, size: 0.2, grow: 0.9, type: SMOKE, r: 0.12, g: 0.14, b: 0.18, a: 0.5, drag: 2 });
  }
  decal(x, y, z, nx, ny, nz, size, r, g, b) {
    const i = this.decI; this.decI = (this.decI + 1) % 220; this.v.set(nx, ny, nz); this.q.setFromUnitVectors(this.zf, this.v); this.m.compose(this.v2.set(x + nx * 0.012, y + ny * 0.012, z + nz * 0.012), this.q, this.v.set(size, size, 1)); this.m.multiply(new THREE.Matrix4().makeRotationZ(R() * 6.28)); this.dec.setMatrixAt(i, this.m); this.dec.setColorAt(i, this.c.setRGB(r, g, b)); this.dec.count = Math.max(this.dec.count, i + 1); this.dec.instanceMatrix.needsUpdate = this.dec.instanceColor.needsUpdate = true;
  }
  tracer(a, b, col = [3, 6, 11], w = 0.018, speed = 260) { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], d = Math.hypot(dx, dy, dz); if (d < 1.5) return; if (this.tracers.length > 120) this.tracers.shift(); this.tracers.push({ a, dx: dx / d, dy: dy / d, dz: dz / d, d, t: 0, col, w, speed, len: Math.min(9, d * 0.4) }); }
  muzzle(x, y, z, big = 1, quiet = false) { if (quiet) return; this.p({ x, y, z, life: 0.06, size: 0.55 * big, type: GLOW, r: 7, g: 4, b: 1.6, add: 1 }); this.light(x, y, z, 0xffb070, 22 * big, 24, 15); }

  explosion(x, y, z, r, kind, cam) {
    if (kind === 'stun') return this.stun(x, y, z, r); if (kind === 'thermite') this.blaze(x, y, z, r);
    const k = r / 7, fast = kind === 'g25', gy = groundH(x, z), green = kind === 'bomber';
    const d = cam ? Math.hypot(cam.x - x, cam.y - y, cam.z - z) : 50; this.shake = Math.min(1.4, this.shake + Math.max(0, (green ? 0.5 : 1) * k * 1.1 * (1 - d / (r * 7))));
    if (fast) { this.p({ x, y: y + 0.4, z, life: 0.12, size: r * 0.9, type: GLOW, r: 9, g: 5, b: 1.8, add: 1 }); for (let i = 0; i < 3; i++) this.p({ x: x + rr(-0.5, 0.5), y: y + 0.4, z: z + rr(-0.5, 0.5), vx: rr(-1.5, 1.5), vy: rr(2, 7), vz: rr(-1.5, 1.5), life: rr(0.5, 1.1), size: 0.8, grow: 2, type: SMOKE, r: 0.13, g: 0.14, b: 0.17, a: 0.7, drag: 2.2 }); for (let i = 0; i < 3; i++) this.p({ x, y: y + 0.3, z, vx: rr(-7, 7), vy: rr(3, 10), vz: rr(-7, 7), life: rr(0.2, 0.6), size: 0.09, type: DOT, r: 10, g: 5, b: 1.4, add: 1, grav: 14 }); if (R() < 0.5) this.decal(x, gy, z, 0, 1, 0, r * 0.9, 0.01, 0.01, 0.012); this.light(x, y + 1.5, z, 0xffa050, 60, 14, 22); return; }
    const col = green ? [1.4, 9, 0.8] : [11, 5, 1.4], n = this.gfx.qName === 'low' ? 0.5 : 1;
    this.p({ x, y: y + 0.6 * k, z, life: 0.16, size: Math.min(r * 2, 17 + r * 0.3, 2.5 + d * 0.7), type: GLOW, r: col[0] * 1.6, g: col[1] * 1.7, b: col[2] * 2, add: 1 });
    for (let i = 0; i < 16 * n; i++) { const a = R() * 6.28, e = R() * 1.4, v = rr(2, 9) * Math.sqrt(k); this.p({ x: x + rr(-1, 1) * k, y: y + rr(0.2, 1.6) * k, z: z + rr(-1, 1) * k, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v, vz: Math.sin(a) * Math.cos(e) * v, life: rr(0.3, 0.75), size: (i % 2 ? rr(1.2, 2.8) : rr(0.8, 1.7)) * k, grow: (i % 2 ? 2.4 : 1.5) * k, type: i % 2 ? GLOW : SMOKE, r: col[0] * rr(0.3, 0.8), g: col[1] * rr(0.25, 0.75), b: col[2] * 0.6, add: 0.85, drag: 3.2 }); }
    for (let i = 0; i < 14 * n; i++) { const a = R() * 6.28, v = rr(1.5, 6) * Math.sqrt(k); this.p({ x: x + rr(-1.5, 1.5) * k, y: y + rr(0.3, 2.4) * k, z: z + rr(-1.5, 1.5) * k, vx: Math.cos(a) * v, vy: rr(1, 5) * Math.sqrt(k), vz: Math.sin(a) * v, life: rr(1.4, 3.4), size: rr(1.4, 3) * k, grow: 1.5 * k, type: SMOKE, r: green ? 0.06 : 0.055, g: green ? 0.2 : 0.06, b: 0.07, a: 0.8, drag: 1.7 }); }
    for (let i = 0; i < 20 * n; i++) { const a = R() * 6.28, v = rr(5, 17) * Math.sqrt(k); this.p({ x, y: y + 0.5, z, vx: Math.cos(a) * v, vy: rr(3, 14) * Math.sqrt(k), vz: Math.sin(a) * v, life: rr(0.5, 1.4), size: rr(0.07, 0.17), type: DOT, r: col[0], g: col[1], b: col[2], add: 1, grav: 15 }); }
    if (r >= 8 && !green) { // rockets, C4 and bigger: a rolling fireball, a ring of dust, chunks of road and fires left burning
      const h = Math.min(1, r / 15), c = n * h, big = r > 11;
      for (let i = 0; i < 26 * c; i++) { const a = R() * 6.28, q = rr(0, 4) * h, w = rr(0.3, 1); this.p({ x: x + Math.cos(a) * q, y: y + rr(0.5, 3) * h, z: z + Math.sin(a) * q, vx: Math.cos(a) * rr(1, 5) * h, vy: rr(6, 17) * h, vz: Math.sin(a) * rr(1, 5) * h, life: rr(0.5, 1.25), size: rr(2, 4) * h, grow: 2.4 * h, type: SMOKE, r: 6 * w, g: 2.3 * w * w + 0.2, b: 0.35 * w * w, add: 0.75, drag: 1.5 }); }
      for (let i = 0; i < 24 * c; i++) { const a = R() * 6.28, q = rr(0, 6) * h; this.p({ x: x + Math.cos(a) * q, y: y + rr(0.5, 4) * h, z: z + Math.sin(a) * q, vx: Math.cos(a) * rr(0.5, 3) * h, vy: rr(2, 7.5) * h, vz: Math.sin(a) * rr(0.5, 3) * h, life: rr(2.6, 5.2) * (big ? 1 : 0.7), size: rr(2.4, 4.4) * h, grow: 1.5 * h, type: SMOKE, r: 0.075, g: 0.07, b: 0.075, a: 0.75, drag: 0.9 }); }
      for (let i = 0; i < 34 * c; i++) { const a = i / (34 * c) * 6.28, v = rr(17, 27) * h; this.p({ x, y: Math.max(gy, y - 1) + 0.6, z, vx: Math.cos(a) * v, vy: rr(0.2, 1.4), vz: Math.sin(a) * v, life: rr(0.9, 1.9), size: rr(1.2, 2.2) * h, grow: 2.4 * h, type: SMOKE, r: 0.2, g: 0.2, b: 0.22, a: 0.5, drag: 2.1 }); }
      for (let i = 0; i < 40 * c; i++) { const a = R() * 6.28, v = rr(5, 21) * h; this.p({ x, y: y + 0.6, z, vx: Math.cos(a) * v, vy: rr(8, 24) * Math.sqrt(h), vz: Math.sin(a) * v, life: rr(1.6, 3), size: rr(0.12, 0.38) * Math.sqrt(h), type: DOT, r: 0.05, g: 0.052, b: 0.06, grav: 17 }); }
      if (y < gy + 3) for (let i = 0; i < (big ? 9 : 3); i++) { const a = R() * 6.28, q = rr(1, r * 0.55), X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; if (!this.world.overlaps(X - 0.2, gy + 0.3, Z - 0.2, X + 0.2, gy + 0.6, Z + 0.2)) this.spots.push({ x: X, y: gy + 0.1, z: Z, s: rr(0.7, 1.7) * Math.sqrt(h), t: big ? rr(4, 9) : rr(2, 4) }); }
    }
    if (y < gy + 3) this.decal(x, gy, z, 0, 1, 0, r * 1.25, green ? 0.02 : 0.006, green ? 0.07 : 0.006, 0.008);
    this.light(x, y + 2.5 * k, z, green ? 0x60ff40 : 0xff9a48, 260 * k, r > 11 ? 1.5 : 5, 22 + r * 4); // a big one lights the street long enough to see the bodies land
  }
  // White snap and a ring of sparks, no fire.
  stun(x, y, z, r) {
    this.p({ x, y: y + 0.5, z, life: 0.2, size: r * 0.8, type: GLOW, r: 7, g: 8, b: 10, add: 1 }); this.light(x, y + 1.5, z, 0xdcecff, 240, 9, 40);
    for (let i = 0; i < 36; i++) { const a = i / 36 * 6.283; this.p({ x: x + Math.cos(a) * 0.5, y: y + 0.4, z: z + Math.sin(a) * 0.5, vx: Math.cos(a) * r * 2.6, vy: rr(0, 1.5), vz: Math.sin(a) * r * 2.6, life: 0.45, size: 0.3, type: GLOW, r: 2.2, g: 3, b: 5, add: 1, drag: 2 }); }
    for (let i = 0; i < 10; i++) { const a = R() * 6.28; this.p({ x, y: y + 0.4, z, vx: Math.cos(a) * rr(1, 4), vy: rr(0.5, 2), vz: Math.sin(a) * rr(1, 4), life: rr(1, 2.2), size: rr(0.8, 1.6), grow: 1.2, type: SMOKE, r: 0.3, g: 0.32, b: 0.36, a: 0.5, drag: 1.8 }); }
  }
  // Thermite: a patch of street that keeps burning.
  blaze(x, y, z, r) {
    const gy = groundH(x, z), t = BLASTS.thermite.fire; this.spots.push({ x, y: Math.max(gy, y - 0.6), z, s: 1.7, t, lamp: 0 });
    for (let i = 0; i < (this.gfx.qName === 'low' ? 9 : 16); i++) { const a = i * 2.4, q = Math.sqrt(i + 0.6) / 4 * r, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q, Y = y < gy + 1.5 ? groundH(X, Z) : y - 0.3; if (!this.world.overlaps(X - 0.2, Y + 0.3, Z - 0.2, X + 0.2, Y + 0.6, Z + 0.2)) this.spots.push({ x: X, y: Y + 0.1, z: Z, s: rr(0.9, 1.6), t: t - rr(0, 1) }); }
    for (let i = 0; i < 26; i++) { const a = R() * 6.28, v = rr(2, 9); this.p({ x, y: y + 0.4, z, vx: Math.cos(a) * v, vy: rr(4, 12), vz: Math.sin(a) * v, life: rr(0.5, 1.3), size: rr(0.06, 0.15), type: DOT, r: 14, g: 11, b: 6, add: 1, grav: 15 }); }
  }
  mutate(x, y, z) { for (let i = 0; i < 26; i++) { const a = R() * 6.28, v = rr(0.6, 3.4); this.p({ x: x + Math.cos(a) * 0.3, y: y + rr(0.1, 1.9), z: z + Math.sin(a) * 0.3, vx: Math.cos(a) * v, vy: rr(0.5, 4), vz: Math.sin(a) * v, life: rr(0.4, 1.1), size: rr(0.06, 0.4), type: i % 3 ? DOT : SMOKE, r: 0.6, g: 5, b: 0.4, add: 1, drag: 2 }); } this.light(x, y + 1.4, z, 0x50ff30, 70, 3, 18); }
  dirt(x, z) { for (let i = 0; i < 6; i++) this.p({ x: x + rr(-0.5, 0.5), y: 0.2, z: z + rr(-0.5, 0.5), vx: rr(-1.4, 1.4), vy: rr(1, 3.6), vz: rr(-1.4, 1.4), life: rr(0.4, 0.9), size: rr(0.1, 0.5), type: i % 2 ? DOT : SMOKE, r: 0.05, g: 0.05, b: 0.055, grav: 7 }); }
  scream(x, z) { for (let i = 0; i < 30; i++) { const a = i / 30 * 6.283; this.p({ x: x + Math.cos(a), y: 1.5, z: z + Math.sin(a), vx: Math.cos(a) * 17, vz: Math.sin(a) * 17, life: 0.9, size: 0.5, grow: 1, type: GLOW, r: 0.25, g: 1.8, b: 0.3, add: 1, a: 0.8 }); } }
  acid(x, y, z) { for (let i = 0; i < 12; i++) this.p({ x, y: y + 0.2, z, vx: rr(-3.5, 3.5), vy: rr(1, 4.5), vz: rr(-3.5, 3.5), life: rr(0.3, 0.8), size: rr(0.08, 0.3), type: DOT, r: 0.5, g: 3.4, b: 0.2, add: 0.6, grav: 11 }); if (y < 1) this.decal(x, groundH(x, z), z, 0, 1, 0, 2.4, 0.06, 0.3, 0.03); this.light(x, y + 0.7, z, 0x60ff30, 26, 5, 12); }
  trail(x, y, z, s = 1, hot = true) { this.p({ x, y, z, life: rr(0.7, 1.3), size: 0.6 * s, grow: 1.6 * s, type: SMOKE, r: 0.22, g: 0.25, b: 0.3, a: 0.55 }); if (hot) this.p({ x, y, z, life: 0.12, size: 1.1 * s, type: GLOW, r: 9, g: 5, b: 2, add: 1 }); }
  burn(x, y, z, s) { this.p({ x: x + rr(-0.2, 0.2) * s, y, z: z + rr(-0.2, 0.2) * s, vx: rr(-0.3, 0.3), vy: rr(1, 2.4), vz: rr(-0.3, 0.3), life: rr(0.3, 0.6), size: rr(0.25, 0.5) * s, grow: -0.4, type: GLOW, r: 6, g: 2.4, b: 0.5, add: 1 }); }

  update(dt, cam) {
    this.shake *= Math.exp(-dt * 5);
    this.spots = this.spots.filter(f => { f.t -= dt; const near = (f.x - cam.x) ** 2 + (f.z - cam.z) ** 2 < 6400; if (near) for (let q = dt * (this.gfx.qName === 'low' ? 9 : 17); q > 0; q--) if (R() < q) this.burn(f.x, f.y, f.z, f.s * Math.min(1, f.t)); if (f.lamp != null && (f.lamp -= dt) <= 0) { f.lamp = 0.22; this.light(f.x, f.y + 1.6, f.z, 0xff8432, rr(55, 80) * Math.min(1, f.t), 2.5, 22); } return f.t > 0; });
    // Wrecks that burn: only the ones near the camera emit.
    this.fireT += dt; const step = this.gfx.qName === 'low' ? 0.12 : 0.06; let near = null, nd = 1e9;
    while (this.fireT > step) { this.fireT -= step; for (const f of this.fires) { const d = Math.hypot(f.x - cam.x, f.z - cam.z); if (d > 75 || cam.y > 60) continue;
      this.p({ x: f.x + rr(-0.35, 0.35) * f.s, y: f.y, z: f.z + rr(-0.35, 0.35) * f.s, vx: rr(-0.2, 0.4), vy: rr(1.2, 2.6) * Math.sqrt(f.s), vz: rr(-0.3, 0.3), life: rr(0.35, 0.8), size: rr(0.5, 1) * f.s, grow: -0.5, type: R() < 0.6 ? GLOW : SMOKE, r: 6, g: rr(1.6, 2.8), b: 0.4, add: 1, a: 0.8 });
      if (R() < 0.3) this.p({ x: f.x, y: f.y + 1.1 * f.s, z: f.z, vx: rr(0.1, 0.7), vy: rr(1.3, 2.4), vz: rr(-0.3, 0.3), life: rr(2, 4), size: 0.8 * f.s, grow: 0.9, type: SMOKE, r: 0.035, g: 0.04, b: 0.05, a: 0.55 });
      if (R() < 0.15) this.p({ x: f.x, y: f.y + 0.5, z: f.z, vx: rr(-0.6, 0.9), vy: rr(2, 4), vz: rr(-0.6, 0.6), life: rr(0.8, 1.8), size: 0.045, type: DOT, r: 10, g: 4, b: 1, add: 1 }); } }
    for (const f of this.fires) { const d = Math.hypot(f.x - cam.x, f.z - cam.z); if (d < nd) { nd = d; near = f; } }
    this.lights.forEach((l, i) => { l.intensity *= Math.exp(-dt * l.decayK); if (l.intensity < 0.05) l.intensity = 0; });
    if (this.lights.length > 1 && near && nd < 55) { const l = this.lights[this.lights.length - 1]; const base = 34 * near.s * (0.85 + 0.15 * Math.sin(U.uTime.value * 17) + 0.1 * Math.sin(U.uTime.value * 31)); if (l.intensity < base) { l.color.set(0xff8a3c); l.intensity = base; l.position.set(near.x, near.y + 1.2, near.z); l.distance = 24; l.decayK = 3; } }

    let n = 0; const P = this.aP.array, C = this.aC.array, S = this.aS.array;
    for (const s of this.P) {
      if (s.life <= 0) continue; s.life -= dt; if (s.life <= 0) continue;
      s.vy -= s.grav * dt; if (s.drag) { const k = Math.exp(-s.drag * dt); s.vx *= k; s.vy *= k; s.vz *= k; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.size = Math.max(0.01, s.size + s.grow * dt); if (s.y < 0.05 && s.grav) { s.y = 0.05; s.vx *= 0.5; s.vz *= 0.5; s.vy = 0; }
      const k = s.life / s.max, a = s.a * (s.type === DOT ? Math.min(1, k * 4) : s.type === SMOKE && !s.add ? Math.min(1, (1 - k) * 6) * k : k);
      P[n * 3] = s.x; P[n * 3 + 1] = s.y; P[n * 3 + 2] = s.z; C[n * 4] = s.r; C[n * 4 + 1] = s.g; C[n * 4 + 2] = s.b; C[n * 4 + 3] = a; S[n * 4] = s.size; S[n * 4 + 1] = s.type === DOT ? 0 : s.rot; S[n * 4 + 2] = s.type; S[n * 4 + 3] = s.add; n++;
    }
    this.geo.instanceCount = n; this.aP.needsUpdate = this.aC.needsUpdate = this.aS.needsUpdate = true;
    let k = 0;
    this.tracers = this.tracers.filter(t => { t.t += dt * t.speed; if (t.t - t.len > t.d) return false; const a = Math.max(0, t.t - t.len), b = Math.min(t.d, t.t), w = t.w; this.v.set(t.dx, t.dy, t.dz); this.q.setFromUnitVectors(this.zf, this.v); this.m.compose(this.v2.set(t.a[0] + t.dx * a, t.a[1] + t.dy * a, t.a[2] + t.dz * a), this.q, this.v.set(w, w, Math.max(0.01, b - a))); this.tr.setMatrixAt(k, this.m); this.tr.setColorAt(k, this.c.setRGB(...t.col)); k++; return true; });
    this.tr.count = k; if (k) this.tr.instanceMatrix.needsUpdate = this.tr.instanceColor.needsUpdate = true;
  }
}
