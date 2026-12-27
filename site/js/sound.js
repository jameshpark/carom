let ctx = null;
let on = false;

export function setSound(value) {
  on = value;
  if (on) wake();
}

export function wake() {
  if (!on) return;
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state !== 'running') ctx.resume();
}

function tone(freq, { at = 0, dur = 0.12, type = 'sine', gain = 0.12, to = freq } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}

let grain = null;
function noise({ dur = 0.05, freq = 2500, gain = 0.2, q = 1 } = {}) {
  if (!grain) {
    grain = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const d = grain.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime;
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  s.buffer = grain;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(ctx.destination);
  s.start(t);
  s.stop(t + dur);
}

const SOUNDS = {
  move: () => tone(210, { dur: 0.07, gain: 0.06, to: 260 }),
  clack: (n = 1) => {
    noise({ dur: 0.03, freq: 3200, gain: 0.35, q: 2 });
    tone(1150 + n * 130, { dur: 0.05, gain: 0.09 });
  },
  bump: () => {
    noise({ dur: 0.06, freq: 500, gain: 0.35 });
    tone(130, { dur: 0.1, gain: 0.14, to: 80 });
  },
  pocket: () => {
    tone(320, { dur: 0.16, gain: 0.12, to: 90 });
    tone(110, { at: 0.12, dur: 0.12, gain: 0.12, to: 70 });
  },
  pop: (n = 1) => tone(392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][Math.min(n - 1, 7)] / 12), { dur: 0.18, gain: 0.1, type: 'triangle' }),
  boom: () => {
    noise({ dur: 0.25, freq: 220, gain: 0.7, q: 0.6 });
    tone(90, { dur: 0.25, gain: 0.2, to: 40 });
  },
  hurt: () => tone(180, { dur: 0.22, gain: 0.14, type: 'triangle', to: 95 }),
  fire: () => noise({ dur: 0.05, freq: 1300, gain: 0.15 }),
  clear: () => [523, 659, 784].forEach((f, i) => tone(f, { at: i * 0.08, dur: 0.25, gain: 0.08, type: 'triangle' })),
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, { at: i * 0.1, dur: 0.4, gain: 0.08, type: 'triangle' })),
  over: () => [330, 262, 196].forEach((f, i) => tone(f, { at: i * 0.14, dur: 0.35, gain: 0.08, type: 'triangle' })),
  tap: () => tone(600, { dur: 0.03, gain: 0.03 }),
};

export function play(name, arg) {
  if (on && ctx) SOUNDS[name](arg);
}
