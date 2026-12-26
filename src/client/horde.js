// Draws every zombie. Each look is one mesh that bends over a skeleton, and a whole crowd of that look is one draw call.
// The skeletons travel to the GPU as rows of a texture: 16 bones per row, one row per zombie.
import * as THREE from 'three';
import { patch } from './gfx.js';

export const BONE = { hips: 0, chest: 1, head: 2, jaw: 3, uaL: 4, uaR: 5, faL: 6, faR: 7, haL: 8, haR: 9, thL: 10, thR: 11, shL: 12, shR: 13, ftL: 14, ftR: 15 };
const NB = 16, ROW = NB * 12;

const PARS = `uniform highp sampler2D uBones; attribute float aSlot; attribute vec3 aP2; attribute vec4 aB;
  mat4 boneM(float b) { int x = int(b + 0.5) * 3, y = int(aSlot + 0.5); vec4 r0 = texelFetch(uBones, ivec2(x, y), 0), r1 = texelFetch(uBones, ivec2(x + 1, y), 0), r2 = texelFetch(uBones, ivec2(x + 2, y), 0);
    return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0); }`;
const MOVE = 'vec3 transformed = mix((bA * vec4(position, 1.0)).xyz, (bB * vec4(aP2, 1.0)).xyz, aB.z);';

export class Horde {
  // looks: [{ near, far }] geometries from zombies.js, art: { map, mask } textures
  constructor(scene, looks, art, rows) {
    this.rows = rows; this.data = new Float32Array(rows * ROW); this.tex = new THREE.DataTexture(this.data, NB * 3, rows, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    const uni = { uBones: { value: this.tex }, zMap: { value: art.map }, zMask: { value: art.mask } };
    this.mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0, side: THREE.DoubleSide }), {
      uniforms: uni, vPars: `${PARS} attribute vec2 aUv; attribute vec3 aSkin, aCloth, aCloth2; attribute vec4 aFx; varying vec2 vZ; varying vec3 vSkin, vCloth; varying vec4 vFx;`,
      vNormal: 'mat4 bA = boneM(aB.x), bB = boneM(aB.y); vec3 objectNormal = mat3(bA) * normal * (1.0 - aB.z) + mat3(bB) * normal * aB.z;', vPos: MOVE,
      vMain: 'vZ = aUv; vSkin = aSkin; vCloth = mix(aCloth, aCloth2, aB.w); vFx = aFx;',
      fPars: 'uniform sampler2D zMap, zMask; varying vec2 vZ; varying vec3 vSkin, vCloth; varying vec4 vFx; vec4 zk;',
      // mask: red takes the cloth color, green glows, blue takes the skin color, alpha cuts holes
      color: `zk = texture2D(zMask, vZ); if (zk.a < 0.5) discard; diffuseColor.rgb = texture2D(zMap, vZ).rgb * mix(vec3(1.0), vCloth, zk.r) * mix(vec3(1.0), vSkin, zk.b);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.01, 0.01), vFx.w * 0.75);`,
      rough: 'roughnessFactor = mix(0.86, 0.45, step(diffuseColor.g * 3.0, diffuseColor.r)); // blood is wet',
      emissive: `float alive = step(-0.5, vFx.y), rim = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 4.0);
        totalEmissiveRadiance += vec3(uHeat) * 5.0 * alive; // bodies glow through the gunship's thermal camera
        totalEmissiveRadiance += diffuseColor.rgb * (0.34 * vec3(0.7, 0.85, 1.2) + rim * vec3(0.5, 0.9, 1.5));
        totalEmissiveRadiance += vec3(0.16, 1.9, 0.10) * zk.g * zk.g * (4.6 + vFx.x * 6.0) * mix(0.15, 1.0, alive) * (0.8 + 0.2 * sin(uTime * 4.0 + vFx.z * 40.0));
        totalEmissiveRadiance += (diffuseColor.rgb + 0.05) * max(vFx.y, 0.0) * vec3(3.0, 1.1, 0.5);`,
    });
    this.depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); this.depth.onBeforeCompile = sh => { sh.uniforms.uBones = uni.uBones; sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <begin_vertex>', `mat4 bA = boneM(aB.x), bB = boneM(aB.y); ${MOVE}`); };
    this.sets = looks.flatMap(l => [this.mesh(scene, l.near, 150, true), this.mesh(scene, l.far, 130, false)]); this.n = 0; this.near = 0;
  }
  mesh(scene, geo, max, shadow) {
    const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    const at = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = shadow; m.customDepthMaterial = this.depth; scene.add(m);
    const s = { m, g, max, n: 0, near: 0, slot: at('aSlot', 1), skin: at('aSkin', 3), cloth: at('aCloth', 3), cloth2: at('aCloth2', 3), fx: at('aFx', 4) };
    m.onBeforeShadow = () => { g.instanceCount = s.near; }; m.onAfterShadow = () => { g.instanceCount = s.n; }; return s;
  }
  begin() { this.n = 0; for (const s of this.sets) s.n = s.near = 0; }
  // Returns the row this body writes its bones to, or -1 when the crowd is full.
  add(look, far, skin, cloth, cloth2, glow, flash, seed, char = 0, shadow = !far) {
    const s = this.sets[look * 2 + (far ? 1 : 0)]; if (this.n >= this.rows || s.n >= s.max) return -1; const i = s.n++, r = this.n++; if (shadow) s.near = s.n;
    s.slot.array[i] = r; skin.toArray(s.skin.array, i * 3); cloth.toArray(s.cloth.array, i * 3); cloth2.toArray(s.cloth2.array, i * 3); s.fx.array.set([glow, flash, seed, char], i * 4); return r;
  }
  bone(r, b, m) { const e = m.elements, d = this.data, o = r * ROW + b * 12; for (let k = 0; k < 3; k++) { d[o + k * 4] = e[k]; d[o + k * 4 + 1] = e[4 + k]; d[o + k * 4 + 2] = e[8 + k]; d[o + k * 4 + 3] = e[12 + k]; } }
  read(r, b, m) { const e = m.elements, d = this.data, o = r * ROW + b * 12; for (let k = 0; k < 3; k++) { e[k] = d[o + k * 4]; e[4 + k] = d[o + k * 4 + 1]; e[8 + k] = d[o + k * 4 + 2]; e[12 + k] = d[o + k * 4 + 3]; } e[3] = e[7] = e[11] = 0; e[15] = 1; return m; }
  flush() { this.tex.needsUpdate = this.n > 0; for (const s of this.sets) { s.g.instanceCount = s.n; s.m.visible = s.n > 0; if (s.n) for (const k of ['slot', 'skin', 'cloth', 'cloth2', 'fx']) s[k].needsUpdate = true; } }
}
