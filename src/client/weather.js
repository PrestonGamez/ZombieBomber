// Rain, snow and blowing dust. One draw call: a box of specks that travels with the camera and wraps around at its edges.
import * as THREE from 'three';
import { U } from './gfx.js';

// box: size of the box around you. fall: speed on x, y, z. w, h: size of one speck. sway: how far it wanders. n: how many on low, medium and high.
export const WEATHER = {
  rain: { box: [30, 20, 30], fall: [-2.2, -24, 0.8], w: 0.014, h: 0.62, sway: 0, color: [0.42, 0.56, 0.66], alpha: 0.24, n: [700, 1500, 2600] },
  snow: { box: [34, 18, 34], fall: [2.4, -2.1, 1.1], w: 0.055, h: 0.055, sway: 0.5, color: [0.78, 0.88, 1.05], alpha: 0.92, n: [700, 1600, 2800] },
  dust: { box: [40, 12, 40], fall: [5.2, -0.25, 2.2], w: 0.04, h: 0.04, sway: 0.7, color: [1.1, 0.7, 0.42], alpha: 0.5, n: [220, 480, 800] },
};

export class Weather {
  constructor(gfx) { this.gfx = gfx; this.mesh = null; this.k = ''; }
  set(kind) {
    this.kind = kind; const W = WEATHER[kind], q = this.gfx.qName, k = kind + q; if (this.k === k) return; this.k = k;
    if (this.mesh) { this.gfx.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh = null; } if (!W) return;
    const n = W.n[{ low: 0, medium: 1, high: 2 }[q]], g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('at', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    const vec = v => `vec3(${v.map(x => x.toFixed(3)).join(', ')})`;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...U, cam: { value: new THREE.Vector3() }, clock: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 at; uniform vec3 cam; uniform float clock; varying float vA; void main(){ vec3 B = ${vec(W.box)}, F = ${vec(W.fall)} * (0.8 + at.w * 0.4);
        vec3 p = at.xyz * B + F * clock + vec3(sin(clock * (0.6 + at.w) + at.x * 40.0), 0.0, cos(clock * (0.7 + at.y * 0.6) + at.z * 40.0)) * ${W.sway.toFixed(2)}; p = mod(p - cam, B) - B * 0.5 + cam; vec3 see = cam - p; float d = length(see);
        vec3 up = ${W.sway > 0 ? 'normalize(cross(see, cross(vec3(0.0, 1.0, 0.0), see)) + 1e-4)' : 'normalize(-F)'}, side = normalize(cross(up, see) + 1e-5); p += side * position.x * ${W.w.toFixed(3)} * (0.6 + at.w) + up * position.y * ${W.h.toFixed(3)};
        vA = smoothstep(0.5, 2.0, d) * smoothstep(${(W.box[0] / 2).toFixed(1)}, ${(W.box[0] / 2 - 5).toFixed(1)}, d) * step(0.0, p.y); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(${vec(W.color)}, vA * ${W.alpha.toFixed(2)}); }`,
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.gfx.scene.add(this.mesh);
  }
  update(cam, t) { this.set(this.kind); if (!this.mesh) return; const u = this.mesh.material.uniforms; u.cam.value.copy(cam); u.clock.value = t % 3600; }
}
