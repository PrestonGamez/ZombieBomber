// Transport. The host runs the simulation in a worker and relays to friends over WebRTC data channels.
import { Peer } from '../../vendor/peerjs.min.js';

const PREFIX = 'zbomber-v1-', AB = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => AB[b % AB.length]).join('');
const opts = () => { const b = new URLSearchParams(location.search).get('broker'); if (!b) return {}; const [host, port] = b.split(':'); return { host, port: +port, path: '/', secure: false }; }; // ?broker=localhost:9000 for offline tests
const fast = pc => { try { const c = pc.createDataChannel('fast', { negotiated: true, id: 101, ordered: false, maxRetransmits: 0 }); c.binaryType = 'arraybuffer'; return c; } catch { return null; } };
const PROBLEM = { 'peer-unavailable': 'No game with that code. Check the code, and make sure the host still has the lobby open.', network: 'Could not reach the matchmaking server. Check your internet connection.', 'server-error': 'The matchmaking server is not answering. Try again in a minute.', 'browser-incompatible': 'This browser cannot do peer to peer. Try Chrome, Edge or Firefox.', 'socket-error': 'Lost the connection to the matchmaking server.' };
export const explain = e => PROBLEM[e?.type] || 'Connection failed. Ask the host for a new code and try again.';

export class HostNet {
  constructor({ onEvent, onSnap, onLobby }) { this.id = 'host'; this.on = { onEvent, onSnap, onLobby }; this.guests = new Map(); this.worker = null; this.running = false; this.names = {}; }
  open(name) { // online lobby
    this.names.host = name;
    return new Promise((ok, bad) => {
      const tryCode = n => {
        const code = makeCode(), peer = this.peer = new Peer(PREFIX + code, opts()); let up = false;
        peer.on('open', () => { up = true; this.code = code; ok(code); });
        peer.on('error', e => { if (e.type === 'unavailable-id' && n < 4) { peer.destroy(); tryCode(n + 1); } else if (!up) bad(e); });
        peer.on('disconnected', () => { if (up && !peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), 1500); }); // friends already in keep playing
        peer.on('connection', c => this.accept(c));
      }; tryCode(0);
    });
  }
  accept(c) {
    const gone = () => { if (this.guests.delete(c.peer)) { delete this.names[c.peer]; this.worker?.postMessage({ t: 'leave', id: c.peer }); this.lobby(); } };
    c.on('open', () => {
      const g = { c, f: fast(c.peerConnection), name: 'Survivor', id: c.peer }; if (this.guests.size >= 5) { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); return; }
      this.guests.set(c.peer, g);
      c.on('data', m => { if (m?.t === 'bye') gone(); else if (m?.t === 'hello') { g.name = String(m.name || 'Survivor').slice(0, 16); this.names[g.id] = g.name; this.lobby(); if (this.running) { c.send({ t: 'start' }); this.worker.postMessage({ t: 'join', id: g.id, name: g.name }); } } else if (this.running) this.worker.postMessage({ t: 'msg', id: g.id, m }); });
      if (g.f) g.f.onmessage = e => { if (this.running && typeof e.data === 'string') this.worker.postMessage({ t: 'msg', id: g.id, m: JSON.parse(e.data) }); };
    });
    c.on('close', gone); c.on('error', gone); c.on('iceStateChanged', s => { clearTimeout(c.lostT); if (s === 'failed' || s === 'closed') gone(); else if (s === 'disconnected') c.lostT = setTimeout(gone, 6000); }); // a closed tab shows up as disconnected
  }
  lobby() { const l = Object.values(this.names); this.on.onLobby?.(l); for (const g of this.guests.values()) g.c.send({ t: 'lobby', names: l }); }
  start(name, difficulty, map) {
    this.names.host = name; this.running = true; this.worker = new Worker(new URL('../shared/worker.js', import.meta.url), { type: 'module' });
    this.worker.onerror = e => console.error('sim', e.message);
    this.worker.onmessage = ({ data: d }) => {
      if (d.snap) { this.on.onSnap(d.snap); for (const g of this.guests.values()) { const f = g.f; if (f?.readyState === 'open') { if (f.bufferedAmount < 60000) f.send(d.snap); } else if (g.c.open) g.c.send(d.snap); } }
      else if (d.e) { if (d.to == null || d.to === 'host') this.on.onEvent(d.e); if (d.to !== 'host') for (const g of this.guests.values()) if (g.c.open && (d.to == null || d.to === g.id)) g.c.send(d.e); }
    };
    this.worker.postMessage({ t: 'init', difficulty, map, wave: +new URLSearchParams(location.search).get('wave') || 0 }); this.worker.postMessage({ t: 'join', id: 'host', name });
    for (const g of this.guests.values()) { g.c.send({ t: 'start' }); this.worker.postMessage({ t: 'join', id: g.id, name: g.name }); }
  }
  send(m) { this.worker?.postMessage({ t: 'msg', id: 'host', m }); }
  pause(on) { if (!this.guests.size) this.worker?.postMessage({ t: 'pause', on }); }
  close() { this.worker?.terminate(); this.peer?.destroy(); }
}

export class GuestNet {
  constructor(cb) { this.on = cb; addEventListener('pagehide', () => { try { this.c?.send({ t: 'bye' }); } catch { /* already gone */ } this.close(); }); }
  join(code, name) {
    return new Promise((ok, bad) => {
      const peer = this.peer = new Peer(opts()), timer = setTimeout(() => bad({ type: 'timeout' }), 20000); let done = false;
      peer.on('error', e => { if (!done) { clearTimeout(timer); bad(e); } });
      peer.on('open', id => {
        this.id = id; const c = this.c = peer.connect(PREFIX + code.trim().toUpperCase(), { reliable: true });
        c.on('open', () => { done = true; clearTimeout(timer); this.f = fast(c.peerConnection); if (this.f) this.f.onmessage = e => this.on.onSnap(e.data); c.send({ t: 'hello', name }); ok(); });
        c.on('data', m => { if (m instanceof ArrayBuffer) this.on.onSnap(m); else if (ArrayBuffer.isView(m)) this.on.onSnap(m.buffer.slice(m.byteOffset, m.byteOffset + m.byteLength)); else if (m.t === 'lobby') this.on.onLobby(m.names); else if (m.t === 'start') this.on.onStart(); else this.on.onEvent(m); });
        c.on('close', () => this.on.onLost()); c.on('iceStateChanged', s => { if (s === 'failed') this.on.onLost(); });
      });
    });
  }
  send(m) { if (!this.c?.open) return; if (m.t === 'st' && this.f?.readyState === 'open') this.f.send(JSON.stringify(m)); else this.c.send(m); }
  pause() {} close() { this.peer?.destroy(); }
}
