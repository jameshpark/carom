import test from 'node:test';
import assert from 'node:assert/strict';
import { W, H, FLOOR, STONE, POCKET, PIECES, PLAYERS } from '../site/js/data.js';
import { act, actions, newRun, takeRelic, takeFork, options, clone } from '../site/js/engine.js';
import { makePiece, makeBoard } from '../site/js/levels.js';
import { rng } from '../site/js/rng.js';

// Letters are pieces, @ is the player.
const KINDS = { p: 'peg', b: 'bow', k: 'keg', s: 'slab', r: 'ram', w: 'warden', l: 'lob', t: 'twin', B: 'bull' };
function setup(rows, extra = {}) {
  const run = { ...newRun({ mode: 'run', seed: 't' }), ...extra };
  const b = run.board;
  b.tiles = new Array(W * H).fill(FLOOR);
  b.pieces = [];
  rows.forEach((row, y) => row.split('').forEach((ch, x) => {
    if (ch === '#') b.tiles[y * W + x] = STONE;
    if (ch === 'o') b.tiles[y * W + x] = POCKET;
    if (ch === '@') b.hero = { x, y };
    if (KINDS[ch]) b.pieces.push(makePiece(b.pieces.length + 1, KINDS[ch], x, y));
  }));
  b.nextId = 50;
  return run;
}
const piece = (run, id) => run.board.pieces.find((p) => p.id === id);
const events = (out, name) => out.ev.filter((e) => e.e === name);
const UP = 0;
const RIGHT = 1;

test('the run-up sets how far a push goes', () => {
  for (const [row, n] of [['@s.....', 1], ['@.s....', 2], ['@..s...', 3]]) {
    const out = act(setup(['.......', '.......', row, '.......', '.......', '.......', '.......', 'p......']), { k: 'move', d: RIGHT, n });
    const moved = events(out, 'slide').reduce((sum, e) => sum + e.x - e.fx, 0);
    assert.equal(moved, n - 1, 'a slab moves one less than the push');
  }
});

test('a collision hurts both pieces and passes the push along', () => {
  const out = act(setup(['.......', '.......', '@..s.s#', '.......', '.......', '.......', '.......', 'p......']), { k: 'move', d: RIGHT, n: 3 });
  assert.equal(piece(out.run, 1).hp, 1);
  assert.equal(piece(out.run, 2).hp, 1);
  assert.equal(events(out, 'clack').length, 1);
});

test('a chain can clear two pieces and pays more for the second', () => {
  const out = act(setup(['.......', '.......', '@..p.p.', '.......', '.......', '.......', '.......', 'p......']), { k: 'move', d: RIGHT, n: 3 });
  const deaths = events(out, 'die');
  assert.equal(deaths.length, 2);
  assert.equal(deaths[1].gain, deaths[0].gain * 2);
});

test('pockets take pieces whole, and players pass over them', () => {
  const run = setup(['.......', '.......', '@o.t..o', '.......', '.......', '.......', '.......', 'p......']);
  assert.deepEqual(options(run, RIGHT).map((o) => o.n), [2, 3]);
  const out = act(run, { k: 'move', d: RIGHT, n: 3 });
  assert.equal(events(out, 'die')[0].pocketed, true);
  assert.equal(out.run.board.pieces.length, 1, 'a pocketed twin does not split');
});

test('pieces hit each other when one is moved into the line of fire', () => {
  const run = setup(['b......', '.......', 's......', '.......', '.......', '.......', '.......', '...@...']);
  piece(run, 1).intent = { k: 'ray', d: 2 };
  const out = act(run, { k: 'wait' });
  assert.equal(piece(out.run, 2).hp, 1);
  assert.equal(out.run.hp, run.hp);
});

test('a ram that misses hurts itself on the wall', () => {
  const run = setup(['r......', '.......', '.......', '.......', '.......', '.......', '.......', '@.....p']);
  piece(run, 1).intent = { k: 'charge', d: 2 };
  const out = act(run, { k: 'move', d: RIGHT, n: 3 });
  assert.equal(piece(out.run, 1).hp, 1);
  assert.equal(out.run.hp, run.hp);
});

test('a bull survives a pocket and climbs back out', () => {
  const run = setup(['.......', '.......', '@..Bo..', '.......', '.......', '.......', '.......', 'p......']);
  const out = act(run, { k: 'move', d: RIGHT, n: 3 });
  assert.equal(piece(out.run, 1).hp, 3);
  assert.equal(events(out, 'climb').length, 1);
});

test('acting never changes the run it started from', () => {
  const run = newRun({ mode: 'run', seed: 'pure' });
  const before = JSON.stringify(run);
  for (const a of actions(run)) act(run, a);
  assert.equal(JSON.stringify(run), before);
});

test('a relic can be skipped to heal, and only offered relics can be taken', () => {
  const run = { ...newRun({ mode: 'run', seed: 'd' }), phase: 'draft', offer: ['heavy'], hp: 2 };
  assert.equal(takeRelic(run, null).hp, 3);
  assert.equal(takeRelic(run, 'glass'), run);
  assert.deepEqual(takeRelic(run, 'heavy').relics, ['heavy']);
});

test('the same seed always gives the same floors', () => {
  for (let floor = 1; floor <= 12; floor++) {
    const a = makeBoard(newRun({ mode: 'daily', seed: 'daily-2026-12-27' }), floor);
    const b = makeBoard(newRun({ mode: 'daily', seed: 'daily-2026-12-27' }), floor);
    assert.deepEqual(a, b);
  }
});

function check(run) {
  const b = run.board;
  const taken = new Set([`${b.hero.x},${b.hero.y}`]);
  assert.equal(b.tiles[b.hero.y * W + b.hero.x], FLOOR, 'player stands on floor');
  for (const p of b.pieces) {
    const key = `${p.x},${p.y}`;
    assert.ok(p.x >= 0 && p.y >= 0 && p.x < W && p.y < H, 'on the board');
    assert.equal(b.tiles[p.y * W + p.x], FLOOR, `${p.type} stands on floor`);
    assert.ok(!taken.has(key), 'one body per square');
    assert.ok(p.hp > 0 && p.hp <= p.max, 'living pieces have health');
    assert.ok(PIECES[p.type]);
    taken.add(key);
  }
  assert.ok(run.hp <= run.maxHp);
}

// Random play reaches states nobody would think to write down.
test('random runs keep the board valid and survive a save at every turn', () => {
  let turns = 0;
  for (let i = 0; i < 240; i++) {
    const r = rng('fuzz', i);
    const player = Object.keys(PLAYERS)[i % 4];
    let run = newRun({ mode: i % 3 ? 'run' : 'endless', seed: `f${i}`, player, stake: i % 7 });
    run.hp = run.maxHp = 40;
    while (run.phase !== 'over' && run.phase !== 'won' && run.floor < 22) {
      if (run.phase === 'draft') run = takeRelic(run, r.pick(run.offer));
      else if (run.phase === 'fork') run = takeFork(run, r() < 0.5);
      else {
        const a = r.pick(actions(run));
        const saved = JSON.parse(JSON.stringify(run));
        const out = act(run, a);
        assert.deepEqual(JSON.parse(JSON.stringify(act(saved, a).run)), JSON.parse(JSON.stringify(out.run)));
        run = out.run;
        turns++;
        assert.ok(run.board.turn < 200, 'floors end');
      }
      check(run);
    }
  }
  assert.ok(turns > 5000);
});

test('clone shares nothing that a turn changes', () => {
  const run = newRun({ mode: 'run', seed: 'c' });
  const copy = clone(run);
  copy.board.pieces[0].x = 99;
  copy.board.tiles[0] = 9;
  copy.stats.turns = 9;
  assert.notEqual(run.board.pieces[0].x, 99);
  assert.notEqual(run.board.tiles[0], 9);
  assert.equal(run.stats.turns, 0);
});

const relics = (...list) => ({ relics: list });

test('a keg that sets itself off counts as the pieces hitting their own', () => {
  const run = setup(['.......', '.......', '.......', '.......', '..p....', '.k.....', '@......', '......p']);
  piece(run, 2).intent = { k: 'blast' };
  const out = act(run, { k: 'move', d: RIGHT, n: 3 });
  assert.equal(out.run.stats.friendly, 1);
});

test('a ram that breaks itself on a wall is nobody else’s doing', () => {
  const run = setup(['r......', '.......', '.......', '.......', '.......', '.......', '.......', '@.....p'], relics('glass'));
  piece(run, 1).intent = { k: 'charge', d: 2 };
  const out = act(run, { k: 'move', d: RIGHT, n: 3 });
  assert.equal(piece(out.run, 1), undefined, 'Glass Cue makes the wall deal 2');
  assert.equal(out.run.stats.friendly, 0);
});

test('Burrs only answers a hit that hurt', () => {
  for (const [list, left] of [[['burrs', 'shell'], 1], [['burrs'], 0]]) {
    const run = setup(['.......', '.......', '.......', '.......', '.......', '.......', 'p......', '@......'], relics(...list));
    piece(run, 1).intent = { k: 'melee', d: 2 };
    assert.equal(act(run, { k: 'wait' }).run.board.pieces.length, left);
  }
});

test('a diagonal push bounces off bumpers and chains like any other', () => {
  const run = setup(['.......', '.......', '.......', '...s...', '..s....', '.@.....', '.......', '......p'], { relics: ['master', 'heavy'] });
  const out = act(run, { k: 'ability' });
  assert.equal(events(out, 'clack').length, 1);
  assert.ok(events(out, 'slide').some((e) => e.id === 1), 'the push carries into the second slab');
});

test('pulling a boss over a pocket deals both hits and readies the ability', () => {
  const run = setup(['.......', '.......', '@.o..B.', '.......', '.......', '.......', '.......', 'p......'], { player: 'hook', relics: ['master', 'deep'] });
  const out = act(run, { k: 'ability', d: RIGHT });
  assert.equal(piece(out.run, 1).hp, 2);
  assert.equal(out.run.cooldown, 0);
});

test('the move that clears a floor counts as a turn', () => {
  const out = act(setup(['.......', '.......', '@..p#..', '.......', '.......', '.......', '.......', '.......']), { k: 'move', d: RIGHT, n: 3 });
  assert.equal(events(out, 'clear')[0].turns, 1);
});

test('stakes 2 adds a piece to every kind of floor', () => {
  for (const floor of [1, 6, 12]) {
    const n = (stake) => makeBoard(newRun({ mode: 'run', seed: 's', stake }), floor).pieces.length;
    assert.equal(n(2), n(1) + 1);
  }
});
