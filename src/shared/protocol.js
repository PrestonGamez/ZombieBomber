// Compact binary world snapshots. About 1.5 KB with a full horde.
import { POINTS } from './config.js';

const q = a => Math.round(((a % 6.283185 + 6.283185) % 6.283185) / 6.283185 * 255) & 255;
const buf = new ArrayBuffer(8192);
const dv = new DataView(buf);

export function encodeSnapshot(s) {
  let o = 0;
  dv.setUint32(o, s.time * 1000); o += 4;
  dv.setUint8(o++, s.fronts.reduce((a, f, i) => a | f << i * 2, 0)); // two bits a side
  for (const p of s.points) { dv.setInt8(o++, Math.round(p.prog)); dv.setInt8(o++, p.owner); dv.setUint8(o++, Math.min(255, p.humans)); dv.setUint8(o++, Math.min(255, p.zombies)); }
  dv.setUint8(o++, s.soldiers.length);
  for (const a of s.soldiers) {
    dv.setUint8(o++, a.ctrl == null ? 0 : a.ctrlIdx + 1);
    dv.setUint8(o++, a.dead ? 0 : Math.max(1, Math.round(a.hp / a.maxhp * 255)));
    dv.setUint8(o++, a.flags); dv.setUint8(o++, a.weapon);
    dv.setInt16(o, a.x * 100); dv.setInt16(o + 2, a.y * 100); dv.setInt16(o + 4, a.z * 100); o += 6;
    dv.setUint8(o++, q(a.yaw)); dv.setInt8(o++, a.pitch * 80);
  }
  const zs = s.zombies;
  dv.setUint16(o, zs.length); o += 2;
  for (const z of zs) {
    dv.setUint16(o, z.id); dv.setUint8(o + 2, z.type | (z.state << 3) | (z.evo ? 64 : 0) | (z.burnT > 0 ? 128 : 0));
    dv.setInt16(o + 3, z.x * 100); dv.setInt16(o + 5, z.z * 100);
    dv.setUint8(o + 7, q(z.yaw)); dv.setUint8(o + 8, Math.max(1, z.hp / z.maxhp * 255)); dv.setUint8(o + 9, z.y * 8); o += 10;
  }
  return buf.slice(0, o);
}

export function decodeSnapshot(ab) {
  const d = new DataView(ab); let o = 0;
  const s = { time: d.getUint32(0) / 1000, fronts: [0, 1, 2, 3].map(i => d.getUint8(4) >> i * 2 & 3), points: [], soldiers: [], zombies: [] };
  o = 5;
  for (let i = 0; i < POINTS.length; i++, o += 4) s.points.push({ prog: d.getInt8(o), owner: d.getInt8(o + 1), humans: d.getUint8(o + 2), zombies: d.getUint8(o + 3) });
  const men = d.getUint8(o++);
  for (let i = 0; i < men; i++, o += 12) s.soldiers.push({
    id: i, ctrl: d.getUint8(o) - 1, hp: d.getUint8(o + 1) / 255, flags: d.getUint8(o + 2), weapon: d.getUint8(o + 3),
    x: d.getInt16(o + 4) / 100, y: d.getInt16(o + 6) / 100, z: d.getInt16(o + 8) / 100, yaw: d.getUint8(o + 10) / 255 * 6.283185, pitch: d.getInt8(o + 11) / 80,
  });
  const n = d.getUint16(o); o += 2;
  for (let i = 0; i < n; i++, o += 10) { const t = d.getUint8(o + 2); s.zombies.push({ id: d.getUint16(o), type: t & 7, state: (t >> 3) & 7, evo: !!(t & 64), burn: !!(t & 128), y: d.getUint8(o + 9) / 8, x: d.getInt16(o + 3) / 100, z: d.getInt16(o + 5) / 100, yaw: d.getUint8(o + 7) / 255 * 6.283185, hp: d.getUint8(o + 8) / 255 }); }
  return s;
}
export const FLAG = { MOVING: 1, SPRINT: 2, CROUCH: 4, AIR: 8, RELOAD: 16, FIRING: 32, BUSY: 64, QUIET: 128 };
