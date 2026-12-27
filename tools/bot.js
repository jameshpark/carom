import { act, actions, takeRelic, takeFork, has } from '../site/js/engine.js';
import { PIECES } from '../site/js/data.js';
import { rng } from '../site/js/rng.js';

function value(run) {
  if (run.hp <= 0) return -10000;
  if (run.phase !== 'play') return 5000 + run.hp * 120 + run.score * 0.02;
  let v = run.hp * 120 - run.board.turn * 1.5 - run.cooldown * 2;
  const h = run.board.hero;
  let near = 99;
  for (const p of run.board.pieces) {
    v -= 25 + p.hp * 22 + (p.shield ? 8 : 0) + (PIECES[p.type].boss ? 20 : 0);
    near = Math.min(near, Math.abs(p.x - h.x) + Math.abs(p.y - h.y));
  }
  return v - Math.min(near, 8) * 0.7;
}

function search(run, depth, width) {
  const kids = [];
  for (const a of actions(run)) {
    const r = act(run, a);
    kids.push({ a, run: r.run, v: value(r.run) });
  }
  kids.sort((p, q) => q.v - p.v);
  if (depth <= 1 || run.phase !== 'play') return kids[0];
  let best = null;
  for (const k of kids.slice(0, width)) {
    const v = k.run.phase === 'play' ? search(k.run, depth - 1, Math.max(4, width >> 1)).v : k.v;
    if (!best || v > best.v) best = { a: k.a, run: k.run, v };
  }
  return best;
}

export const LEVELS = {
  novice: { depth: 1, width: 99, slip: 0.25 },
  casual: { depth: 1, width: 99, slip: 0.06 },
  good: { depth: 2, width: 10, slip: 0.02 },
  sharp: { depth: 3, width: 10, slip: 0 },
};

export function play(run, level, onTurn) {
  const { depth, width, slip } = LEVELS[level];
  const r = rng(run.seed, 'bot', level);
  let turns = 0;
  while (run.phase !== 'over' && run.phase !== 'won' && turns < 1500 && run.floor < 40) {
    if (run.phase === 'draft') {
      const rest = run.hp <= 2 && run.maxHp > 2 && !has(run, 'second');
      run = takeRelic(run, rest ? null : r.pick(run.offer));
    } else if (run.phase === 'fork') run = takeFork(run, run.hp >= 4 && r() < 0.5);
    else {
      const a = r() < slip ? r.pick(actions(run)) : search(run, depth, width).a;
      const out = act(run, a);
      onTurn?.(run, a, out);
      run = out.run;
      turns++;
    }
  }
  return { run, turns };
}

export const best = (run, level) => search(run, LEVELS[level].depth, LEVELS[level].width).a;
