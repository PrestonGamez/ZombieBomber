import { Sim } from './sim.js';
import { TICK } from './config.js';

let sim, acc = 0, last = 0, paused = false;
onmessage = ({ data: m }) => {
  if (m.t === 'init') {
    sim = new Sim({ difficulty: m.difficulty, wave: m.wave || 0, map: m.map, emit: (to, e) => postMessage({ to, e }) });
    last = performance.now();
    setInterval(() => {
      const now = performance.now(); acc = Math.min(acc + (now - last) / 1000, 0.25); last = now;
      if (paused) { acc = 0; return; }
      let n = 0;
      while (acc >= TICK) { sim.step(TICK); acc -= TICK; n++; }
      if (n) { const s = sim.snapshot(); postMessage({ snap: s }, [s]); }
    }, 10);
    postMessage({ ready: true });
  } else if (m.t === 'join') sim.addPlayer(m.id, m.name);
  else if (m.t === 'leave') sim.removePlayer(m.id);
  else if (m.t === 'pause') paused = m.on;
  else if (m.t === 'msg') sim.handle(m.id, m.m);
};
