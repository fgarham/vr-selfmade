// Alle Klänge entstehen im Code: Wind, Vögel, Bienen, Rascheln, Fangtöne
let ac = null, out, wind, beeG, on = true; const mood = {wind:1, bee:1, far:1, gap:1, cric:0}; let cric = [];
export function setMood(m){ Object.assign(mood, m); if (!ac) return; wind.gain.setTargetAtTime(.05 * mood.wind, ac.currentTime, .6); beeG.gain.setTargetAtTime(.012 * mood.bee, ac.currentTime, .4); if (mood.cric && !cric.length) cric = [[-2.5, -1.5, -3, 4300], [3.5, -1.5, 1.5, 4650], [-1, -1.5, 4, 4050]].map(([x, y, z, f]) => ({p:pan(x, y, z, 1.5), f, t:ac.currentTime + Math.random() * 3})); }
 const birds = [];
export const ready = () => !!ac;
export function start(sound){ on = sound; if (ac) { ac.resume(); setOn(sound); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) { return; }
  out = ac.createGain(); out.gain.value = on ? 1 : 0; const co = ac.createDynamicsCompressor(); out.connect(co).connect(ac.destination);
  const len = ac.sampleRate * 4, b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < len; i++) { l = l * .97 + (Math.random() * 2 - 1) * .03; d[i] = l * 8; } noise = b;
  const s = ac.createBufferSource(); s.buffer = b; s.loop = true; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = .35; wind = ac.createGain(); wind.gain.value = .05; const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = .11; lg.gain.value = .028; lfo.connect(lg).connect(wind.gain); lfo.start(); s.connect(f).connect(wind).connect(out); s.start();
  for (const [x, y, z, k] of [[-5, 4, -6, 0], [6, 5, -3, 1], [3, 4.5, 7, 2], [-7, 4, 4, 3], [0, 6, -14, 1]]) birds.push({p:pan(x, y, z, 3), k, t:ac.currentTime + Math.random() * 5});
  const bee = ac.createOscillator(), bg = beeG = ac.createGain(); bee.type = 'sawtooth'; bee.frequency.value = 212; const bf = ac.createBiquadFilter(); bf.frequency.value = 600; bg.gain.value = .012; beeP = pan(1, 1.3, -1, 1); const bl = ac.createOscillator(), bm = ac.createGain(); bl.frequency.value = 7; bm.gain.value = 9; bl.connect(bm).connect(bee.frequency); bl.start(); bee.connect(bf).connect(bg).connect(beeP); bee.start();
}
let noise, beeP;
export function setOn(v){ on = v; if (ac) out.gain.setTargetAtTime(v ? 1 : 0, ac.currentTime, .1); }
export function suspend(){ ac?.suspend(); }
export function heal(){ if (ac && ac.state !== 'running') ac.resume().catch(() => {}); }
function pan(x, y, z, ref = 1){ const p = ac.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; place(p, x, y, z); p.connect(out); return p; }
function place(p, x, y, z){ if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); }
export function listener(p, f, u){ if (!ac) return; const l = ac.listener; if (l.forwardX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; l.upX.value = u.x; l.upY.value = u.y; l.upZ.value = u.z; } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); } }
function osc(type, f0, f1, t, len, vol, dst){ const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.012, len * .2)); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(dst); o.start(t); o.stop(t + len + .02); }
function hiss(t, len, freq, q, vol, dst){ const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.playbackRate.value = 2.5; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + len * .15); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(f).connect(g).connect(dst); s.start(t, Math.random() * 3); s.stop(t + len + .02); }
export function tick(){ if (!ac || !on) return; const n = ac.currentTime, a = n * .5; place(beeP, Math.sin(a) * 1.6 * mood.far, 1.2 + Math.sin(a * 2.3) * .4 - (mood.far > 1 ? 1.5 : 0), -1 + Math.cos(a * .8) * 1.3 * mood.far);
  if (mood.cric) for (const c of cric) if (n > c.t) { let t = n + .05; const k = 3 + Math.floor(Math.random() * 5); for (let j = 0; j < k; j++) { for (let i = 0; i < 3; i++) osc('sine', c.f, c.f * .985, t + i * .032, .028, .05 * mood.cric, c.p); t += .17; } c.t = t + .3 + Math.random() * 3.5; }
  for (const b of birds) if (n > b.t) { let t = n + .05; const v = .10;
    if (b.k === 0) for (let i = 0, c = 3 + Math.random() * 4; i < c; i++) { osc('sine', 3100, 4300 - (i % 2) * 900, t, .09, v, b.p); t += .13; }
    else if (b.k === 1) for (let i = 0; i < 5; i++) { const f = 2300 + Math.random() * 1700; osc('sine', f, f * (Math.random() < .5 ? .72 : 1.3), t, .12 + Math.random() * .1, v, b.p); t += .16 + Math.random() * .08; }
    else if (b.k === 2) for (let i = 0; i < 2; i++) { osc('sine', 640, 600, t, .22, v * 1.6, b.p); osc('sine', 520, 500, t + .3, .32, v * 1.6, b.p); t += 1.1; }
    else for (let i = 0; i < 12; i++) { osc('sine', 3900 + (i % 2) * 700, 4100, t, .045, v * .8, b.p); t += .06; }
    b.t = n + (3 + Math.random() * 9) * mood.gap; } }
const PENTA = [523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5, 1568, 1760];
export function rustle(p){ if (!ac) return; const q = pan(p.x, p.y, p.z), t = ac.currentTime; for (let i = 0; i < 4; i++) hiss(t + i * .17, .16, 3600 + Math.random() * 1500, .8, .55, q); }
export function caught(n, p){ if (!ac) return; const q = pan(p.x, p.y, p.z), t = ac.currentTime, f = PENTA[Math.min(n, 9)]; hiss(t, .07, 900, 1.2, 1.1, q); osc('sine', f, f, t, .5, .3, q); osc('sine', f * 4, f * 4, t, .12, .07, q); osc('triangle', f * 1.5, f * 1.5, t + .06, .4, .09, q); }
export function gold(){ if (!ac) return; const t = ac.currentTime; [0, 2, 4, 5, 7, 9].forEach((i, k) => osc('triangle', PENTA[i], PENTA[i], t + k * .07, .6, .16, out)); }
export function thud(p){ if (!ac) return; const q = pan(p.x, p.y, p.z), t = ac.currentTime; osc('sine', 130, 55, t, .16, .8, q); hiss(t, .1, 1400, .7, .35, q); }
export function plop(p){ if (!ac) return; const q = pan(p.x, p.y, p.z), t = ac.currentTime; osc('sine', 210, 120, t, .09, .5, q); hiss(t, .06, 700, 1, .5, q); }
export function bad(){ if (!ac) return; const t = ac.currentTime; osc('sawtooth', 200, 90, t, .3, .13, out); hiss(t, .2, 500, .6, .7, out); }
export function click(){ if (!ac) return; const t = ac.currentTime; osc('sine', 720, 540, t, .07, .22, out); hiss(t, .03, 2200, 1, .4, out); }
export function beep(hi){ if (!ac) return; osc('triangle', hi ? 1046 : 660, hi ? 1046 : 660, ac.currentTime, hi ? .6 : .18, .22, out); }
export function fanfare(){ if (!ac) return; const t = ac.currentTime; [[0, 0], [2, .13], [3, .26], [5, .42], [3, .58], [5, .72], [7, .88]].forEach(([i, d]) => { osc('triangle', PENTA[i], PENTA[i], t + d, .55, .2, out); osc('sine', PENTA[i] / 2, PENTA[i] / 2, t + d, .6, .16, out); }); }
