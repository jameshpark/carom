import { W, H, FLOORS, FLOOR, STONE, POCKET, BUMPER, DX, DY, PIECES, PLAYERS, RELICS } from './data.js';
import { rng } from './rng.js';
import { makeBoard, makePiece } from './levels.js';

const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const opposite = (d) => (d + 2) % 4;

export function clone(run) {
  const b = run.board;
  return {
    ...run,
    relics: run.relics.slice(),
    stats: { ...run.stats },
    board: b && {
      ...b,
      tiles: b.tiles.slice(),
      cracks: b.cracks.slice(),
      hero: { ...b.hero },
      pieces: b.pieces.map((p) => ({ ...p })),
    },
  };
}

export const has = (run, id) => run.relics.includes(id);
const count = (run, id) => run.relics.filter((r) => r === id).length;

export function tileAt(b, x, y) {
  return inside(x, y) ? b.tiles[y * W + x] : STONE;
}

export function pieceAt(b, x, y) {
  return b.pieces.find((p) => !p.dead && p.x === x && p.y === y);
}

const heroAt = (b, x, y) => b.hero.x === x && b.hero.y === y;
const isOpen = (b, x, y) => tileAt(b, x, y) === FLOOR && !pieceAt(b, x, y) && !heroAt(b, x, y);

export function reach(run) {
  return 3 + count(run, 'stride') + (has(run, 'last') && run.hp === 1 ? 1 : 0);
}

export function cooldownFor(run) {
  return PLAYERS[run.player].cooldown - (has(run, 'hands') ? 1 : 0);
}

export function newRun({ mode, seed, player = 'cue', stake = 0, pool }) {
  const run = {
    v: 1,
    mode,
    seed: String(seed),
    player,
    stake,
    pool: pool ?? Object.keys(RELICS),
    phase: 'play',
    floor: 1,
    hp: stake >= 4 ? 2 : 3,
    maxHp: stake >= 4 ? 2 : 3,
    relics: [],
    cooldown: 0,
    score: 0,
    destroyed: 0,
    takebacks: 1,
    cleanRow: 0,
    offer: null,
    stats: { pocketed: 0, friendly: 0, best: 0, turns: 0, bosses: 0 },
    board: null,
  };
  run.board = makeBoard(run, 1);
  return run;
}

/* Resolution. `c` carries the run, the event log and this turn's tallies. */

function hurtPiece(c, p, amount, by) {
  if (p.dead || amount <= 0) return;
  if (p.shield) {
    p.shield = false;
    c.ev.push({ e: 'shield', id: p.id, on: false });
    return;
  }
  p.hp -= amount;
  c.ev.push({ e: 'hurt', id: p.id, n: amount, hp: Math.max(0, p.hp) });
  if (has(c.run, 'stagger') && p.intent) {
    p.intent = null;
    c.ev.push({ e: 'calm', id: p.id });
  }
  if (p.hp <= 0) {
    p.dead = true;
    c.fallen.push({ p, by });
  }
}

function hurtHero(c, source) {
  const { run } = c;
  const b = run.board;
  if (run.hp <= 0) return;
  if (has(run, 'shell') && b.shell) {
    b.shell = false;
    c.ev.push({ e: 'block' });
  } else {
    run.hp--;
    b.hurt = true;
    c.ev.push({ e: 'heroHurt', hp: run.hp });
    if (run.hp <= 0 && has(run, 'second')) {
      run.relics.splice(run.relics.indexOf('second'), 1);
      run.hp = Math.min(2, run.maxHp);
      c.ev.push({ e: 'second', hp: run.hp });
    }
  }
  if (source && has(run, 'burrs')) hurtPiece(c, source, 1, 'you');
}

function dropPiece(c, p, x, y) {
  const b = c.run.board;
  p.x = x;
  p.y = y;
  c.ev.push({ e: 'fall', id: p.id, x, y });
  if (!PIECES[p.type].boss) {
    p.dead = true;
    c.fallen.push({ p, by: 'pocket' });
    return;
  }
  p.shield = false;
  hurtPiece(c, p, 2, 'pocket');
  if (p.dead) return;
  const open = [];
  for (let i = 0; i < W * H; i++) if (isOpen(b, i % W, (i / W) | 0)) open.push(i);
  if (!open.length) return;
  const spot = rng(c.run.seed, 'climb', b.floor, b.turn, p.hp).pick(open);
  p.x = spot % W;
  p.y = (spot / W) | 0;
  p.intent = null;
  c.ev.push({ e: 'climb', id: p.id, x: p.x, y: p.y });
}

function shove(c, p, dir, force, by, depth = 0) {
  const { run } = c;
  const b = run.board;
  let d = dir;
  let left = force - PIECES[p.type].weight;
  if (left <= 0) {
    c.ev.push({ e: 'thud', id: p.id, d });
    return;
  }
  const full = left;
  const fx = p.x;
  const fy = p.y;
  let from = { x: fx, y: fy };
  let bounces = 0;
  const slide = () => {
    if (from.x !== p.x || from.y !== p.y) {
      c.ev.push({ e: 'slide', id: p.id, fx: from.x, fy: from.y, x: p.x, y: p.y });
      from = { x: p.x, y: p.y };
    }
  };
  while (left > 0) {
    const nx = p.x + DX[d];
    const ny = p.y + DY[d];
    const tile = tileAt(b, nx, ny);
    if (tile === BUMPER) {
      slide();
      c.ev.push({ e: 'bounce', id: p.id, d, x: nx, y: ny });
      if (++bounces > 3) return;
      d = opposite(d);
      left = Math.max(left, 2);
      continue;
    }
    if (tile === STONE) {
      slide();
      c.ev.push({ e: 'bump', id: p.id, d });
      hurtPiece(c, p, 1 + count(run, 'nails') + count(run, 'glass'), by);
      if (!has(run, 'bank') || ++bounces > 3) return;
      d = opposite(d);
      continue;
    }
    if (tile === POCKET) {
      slide();
      if (p.dead) {
        c.ev.push({ e: 'fall', id: p.id, x: nx, y: ny });
        const entry = c.fallen.find((f) => f.p === p);
        if (entry) entry.by = 'pocket';
        p.x = nx;
        p.y = ny;
      } else dropPiece(c, p, nx, ny);
      return;
    }
    if (heroAt(b, nx, ny)) {
      slide();
      return;
    }
    const other = pieceAt(b, nx, ny);
    if (other) {
      slide();
      c.ev.push({ e: 'clack', id: p.id, other: other.id, d });
      const damage = 1 + count(run, 'glass') + (by === 'them' && has(run, 'cross') ? 1 : 0);
      hurtPiece(c, p, damage, by);
      hurtPiece(c, other, damage, by);
      if (depth < 12) shove(c, other, d, has(run, 'cradle') ? full : left, by, depth + 1);
      return;
    }
    p.x = nx;
    p.y = ny;
    left--;
  }
  slide();
}

function blast(c, x, y, radius, source, by) {
  const { run } = c;
  const b = run.board;
  c.ev.push({ e: 'boom', x, y, r: radius });
  for (const p of b.pieces.slice()) {
    if (p.dead || p === source) continue;
    if (Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= radius) hurtPiece(c, p, 1 + (by === 'them' && has(run, 'cross') ? 1 : 0), by);
  }
  if (Math.max(Math.abs(b.hero.x - x), Math.abs(b.hero.y - y)) <= radius && !has(run, 'coat')) hurtHero(c, source?.dead ? null : source);
}

function settle(c) {
  const { run } = c;
  const b = run.board;
  while (c.fallen.length) {
    const { p, by } = c.fallen.shift();
    b.pieces = b.pieces.filter((q) => q !== p);
    c.destroyed++;
    run.destroyed++;
    const pocketed = by === 'pocket';
    const base = PIECES[p.type].points * (pocketed ? 1.5 : 1);
    const gain = Math.round(base * c.destroyed * (1 + run.stake * 0.1));
    run.score += gain;
    c.ev.push({ e: 'die', id: p.id, type: p.type, x: p.x, y: p.y, pocketed, gain, chain: c.destroyed });
    if (pocketed) {
      run.stats.pocketed++;
      b.pocketed++;
      if (has(run, 'deep') && run.cooldown > 0) {
        run.cooldown = 0;
        c.ev.push({ e: 'ready' });
      }
    }
    if (by === 'them') run.stats.friendly++;
    if (PIECES[p.type].boss) run.stats.bosses++;
    if (has(run, 'harvest') && run.destroyed % 12 === 0) heal(c, 1);
    if (p.type === 'keg' && !pocketed) blast(c, p.x, p.y, 1, p, by);
    else if (has(run, 'powder') && run.destroyed % 3 === 0 && !pocketed) blast(c, p.x, p.y, 1, p, by);
    if (p.type === 'twin' && !pocketed) split(c, p);
    if (has(run, 'shrapnel') && !pocketed) {
      for (let d = 0; d < 4; d++) {
        const near = pieceAt(b, p.x + DX[d], p.y + DY[d]);
        if (near) shove(c, near, d, 1, by);
      }
    }
  }
}

function split(c, p) {
  const b = c.run.board;
  const spots = [[p.x, p.y]];
  for (let d = 0; d < 8; d++) spots.push([p.x + DX[d], p.y + DY[d]]);
  let made = 0;
  for (const [x, y] of spots) {
    if (made === 2) break;
    if (!isOpen(b, x, y)) continue;
    spawn(c, 'peg', x, y, p);
    made++;
  }
}

function spawn(c, type, x, y, from) {
  const b = c.run.board;
  const p = makePiece(b.nextId++, type, x, y);
  b.pieces.push(p);
  c.ev.push({ e: 'spawn', piece: { ...p }, fx: from?.x ?? x, fy: from?.y ?? y });
}

function heal(c, n) {
  const { run } = c;
  if (run.hp >= run.maxHp || run.hp <= 0) return;
  run.hp = Math.min(run.maxHp, run.hp + n);
  c.ev.push({ e: 'heal', hp: run.hp });
}

function pushHero(c, d, force) {
  const b = c.run.board;
  const { x, y } = b.hero;
  let left = force;
  while (left-- > 0) {
    const nx = b.hero.x + DX[d];
    const ny = b.hero.y + DY[d];
    if (tileAt(b, nx, ny) === POCKET) {
      c.ev.push({ e: 'heroFall', x: nx, y: ny, bx: b.hero.x, by: b.hero.y });
      hurtHero(c);
      return;
    }
    if (tileAt(b, nx, ny) !== FLOOR || pieceAt(b, nx, ny)) break;
    b.hero.x = nx;
    b.hero.y = ny;
  }
  if (b.hero.x !== x || b.hero.y !== y) c.ev.push({ e: 'heroSlide', x: b.hero.x, y: b.hero.y });
}

/* The player's options. */

export function options(run, d) {
  const b = run.board;
  const out = [];
  const limit = reach(run);
  let last = { x: b.hero.x, y: b.hero.y };
  for (let n = 1; n <= limit; n++) {
    const x = b.hero.x + DX[d] * n;
    const y = b.hero.y + DY[d] * n;
    const tile = tileAt(b, x, y);
    if (tile === STONE || tile === BUMPER) break;
    const p = pieceAt(b, x, y);
    if (p) {
      if (last.x === x - DX[d] && last.y === y - DY[d]) out.push({ k: 'move', d, n, x: last.x, y: last.y, hit: p.id });
      break;
    }
    if (tile === FLOOR) {
      last = { x, y };
      out.push({ k: 'move', d, n, x, y });
    }
  }
  return out;
}

export function abilityTarget(run, d) {
  const b = run.board;
  if (run.player === 'mason') {
    const x = b.hero.x + DX[d];
    const y = b.hero.y + DY[d];
    return inside(x, y) && isOpen(b, x, y) ? { x, y } : null;
  }
  for (let n = 1; n < H; n++) {
    const x = b.hero.x + DX[d] * n;
    const y = b.hero.y + DY[d] * n;
    const tile = tileAt(b, x, y);
    if (tile === STONE || tile === BUMPER) return null;
    const p = pieceAt(b, x, y);
    if (p) return run.player === 'hook' && n === 1 ? null : { x, y, id: p.id, n };
  }
  return null;
}

export function legal(run, a) {
  if (run.phase !== 'play') return false;
  if (a.k === 'wait') return true;
  if (a.k === 'move') return options(run, a.d).some((o) => o.n === a.n);
  if (a.k === 'ability') {
    if (run.cooldown > 0) return false;
    return !PLAYERS[run.player].aimed || (a.d >= 0 && a.d < 4 && !!abilityTarget(run, a.d));
  }
  return false;
}

export function actions(run) {
  const out = [{ k: 'wait' }];
  for (let d = 0; d < 4; d++) {
    for (const o of options(run, d)) out.push({ k: 'move', d, n: o.n });
    if (PLAYERS[run.player].aimed && legal(run, { k: 'ability', d })) out.push({ k: 'ability', d });
  }
  if (!PLAYERS[run.player].aimed && run.cooldown === 0) out.push({ k: 'ability' });
  return out;
}

export function pushForce(run, n) {
  const b = run.board;
  return n + count(run, 'heavy')
    + (n === 1 && has(run, 'inch') ? 2 : 0)
    + (has(run, 'rhythm') ? Math.min(3, b.streak) : 0)
    + (b.coiled ? 2 : 0)
    + (has(run, 'last') && run.hp === 1 ? 2 : 0);
}

function movePlayer(c, a) {
  const { run } = c;
  const b = run.board;
  const o = options(run, a.d).find((x) => x.n === a.n);
  if (o.x !== b.hero.x || o.y !== b.hero.y) {
    b.hero.x = o.x;
    b.hero.y = o.y;
    c.ev.push({ e: 'hero', x: o.x, y: o.y, n: a.n });
  }
  if (!o.hit) {
    b.streak = 0;
    return;
  }
  const target = b.pieces.find((p) => p.id === o.hit);
  const force = pushForce(run, a.n);
  const direct = (has(run, 'brass') && a.n >= 3 ? 1 : 0) + (has(run, 'opening') && !b.opened ? 2 : 0) + (b.coiled ? 1 : 0);
  b.opened = true;
  b.coiled = false;
  b.streak++;
  c.ev.push({ e: 'strike', id: target.id, d: a.d, force });
  hurtPiece(c, target, direct, 'you');
  shove(c, target, a.d, force, 'you');
}

function useAbility(c, a) {
  const { run } = c;
  const b = run.board;
  const master = has(run, 'master');
  const { x: hx, y: hy } = b.hero;
  c.ev.push({ e: 'ability', d: a.d });
  if (run.player === 'cue') {
    const around = [];
    for (let d = 0; d < (master ? 8 : 4); d++) {
      const p = pieceAt(b, hx + DX[d], hy + DY[d]);
      if (p) around.push([p, d]);
    }
    for (const [p, d] of around) {
      if (p.x === hx + DX[d] && p.y === hy + DY[d] && !p.dead) shoveAny(c, p, d, master ? 3 : 2);
    }
  } else if (run.player === 'mason') {
    const { x, y } = abilityTarget(run, a.d);
    b.tiles[y * W + x] = STONE;
    b.cracks = b.cracks.filter((i) => i !== y * W + x);
    c.ev.push({ e: 'stone', x, y });
    if (master) {
      for (let d = 0; d < 4; d++) {
        const p = pieceAt(b, x + DX[d], y + DY[d]);
        if (p) shove(c, p, d, 2, 'you');
      }
    }
  } else {
    const { id } = abilityTarget(run, a.d);
    const p = b.pieces.find((q) => q.id === id);
    if (run.player === 'swap') {
      c.ev.push({ e: 'trade', id, x: p.x, y: p.y, hx, hy });
      [b.hero.x, b.hero.y, p.x, p.y] = [p.x, p.y, hx, hy];
      if (master) hurtPiece(c, p, 1, 'you');
    } else {
      const back = opposite(a.d);
      const fx = p.x;
      const fy = p.y;
      let fell = false;
      while (!heroAt(b, p.x + DX[back], p.y + DY[back])) {
        const nx = p.x + DX[back];
        const ny = p.y + DY[back];
        if (tileAt(b, nx, ny) === POCKET) {
          if (fx !== p.x || fy !== p.y) c.ev.push({ e: 'slide', id, fx, fy, x: p.x, y: p.y });
          dropPiece(c, p, nx, ny);
          fell = true;
          break;
        }
        p.x = nx;
        p.y = ny;
      }
      if (!fell) {
        c.ev.push({ e: 'slide', id, fx, fy, x: p.x, y: p.y });
        if (master) hurtPiece(c, p, 1, 'you');
      }
    }
  }
}

// A diagonal push is one square of travel that lands or collides, never a chain.
function shoveAny(c, p, d, force) {
  if (d < 4) {
    shove(c, p, d, force, 'you');
    return;
  }
  const b = c.run.board;
  let left = force - PIECES[p.type].weight;
  const fx = p.x;
  const fy = p.y;
  const flush = () => {
    if (p.x !== fx || p.y !== fy) c.ev.push({ e: 'slide', id: p.id, fx, fy, x: p.x, y: p.y });
  };
  while (left-- > 0) {
    const nx = p.x + DX[d];
    const ny = p.y + DY[d];
    const tile = tileAt(b, nx, ny);
    if (tile === POCKET) {
      flush();
      dropPiece(c, p, nx, ny);
      return;
    }
    const other = pieceAt(b, nx, ny);
    if (tile !== FLOOR || other) {
      flush();
      c.ev.push({ e: 'bump', id: p.id, d });
      hurtPiece(c, p, 1 + count(c.run, 'glass') + (tile === STONE ? count(c.run, 'nails') : 0), 'you');
      if (other) hurtPiece(c, other, 1 + count(c.run, 'glass'), 'you');
      return;
    }
    p.x = nx;
    p.y = ny;
  }
  flush();
}

/* The pieces' turn. */

// Every square an attack covers, plus where it stops.
export function threat(b, p) {
  const i = p.intent;
  if (!i) return [];
  const cells = [];
  const add = (x, y) => {
    const tile = tileAt(b, x, y);
    if (tile !== STONE && tile !== BUMPER) cells.push({ x, y });
  };
  if (i.k === 'melee') add(p.x + DX[i.d], p.y + DY[i.d]);
  else if (i.k === 'sweep') {
    const fx = p.x + DX[i.d];
    const fy = p.y + DY[i.d];
    add(fx, fy);
    add(fx + DY[i.d], fy + DX[i.d]);
    add(fx - DY[i.d], fy - DX[i.d]);
  } else if (i.k === 'ray' || i.k === 'charge') cells.push(...line(b, p, i.d));
  else if (i.k === 'rays') for (const d of i.ds) cells.push(...line(b, p, d));
  else if (i.k === 'blast') {
    for (let y = p.y - 1; y <= p.y + 1; y++) for (let x = p.x - 1; x <= p.x + 1; x++) if (x !== p.x || y !== p.y) add(x, y);
  } else if (i.k === 'lob') {
    add(i.x, i.y);
    for (let d = 0; d < 4; d++) add(i.x + DX[d], i.y + DY[d]);
  } else if (i.k === 'summon') for (const s of i.spots) add(s.x, s.y);
  return cells;
}

function line(b, p, d) {
  const cells = [];
  for (let n = 1; n < H + 1; n++) {
    const x = p.x + DX[d] * n;
    const y = p.y + DY[d] * n;
    const tile = tileAt(b, x, y);
    if (tile === STONE || tile === BUMPER) break;
    cells.push({ x, y });
    if (pieceAt(b, x, y) || heroAt(b, x, y)) break;
  }
  return cells;
}

function strikeCells(c, p, cells) {
  const { run } = c;
  const b = run.board;
  const damage = 1 + (has(run, 'cross') ? 1 : 0);
  for (const { x, y } of cells) {
    const q = pieceAt(b, x, y);
    if (q && q !== p) hurtPiece(c, q, damage, 'them');
    if (heroAt(b, x, y)) hurtHero(c, p);
  }
}

function execute(c, p) {
  const { run } = c;
  const b = run.board;
  const i = p.intent;
  const cells = threat(b, p);
  c.ev.push({ e: 'fire', id: p.id, intent: i, cells, x: p.x, y: p.y });
  p.intent = null;
  if (i.k === 'blast' && p.type === 'keg') {
    p.dead = true;
    c.fallen.push({ p, by: 'self' });
  } else if (i.k === 'ray' || i.k === 'rays') {
    strikeCells(c, p, cells.filter(({ x, y }) => pieceAt(b, x, y) || heroAt(b, x, y)));
  } else if (i.k === 'charge') charge(c, p, i.d);
  else if (i.k === 'summon') {
    i.spots.forEach((s, n) => {
      if (isOpen(b, s.x, s.y)) spawn(c, i.types[n], s.x, s.y);
    });
  } else strikeCells(c, p, cells);
}

function charge(c, p, d) {
  const { run } = c;
  const b = run.board;
  const fx = p.x;
  const fy = p.y;
  const flush = () => {
    if (p.x !== fx || p.y !== fy) c.ev.push({ e: 'slide', id: p.id, fx, fy, x: p.x, y: p.y, fast: true });
  };
  for (;;) {
    const nx = p.x + DX[d];
    const ny = p.y + DY[d];
    const tile = tileAt(b, nx, ny);
    if (tile === POCKET) {
      flush();
      dropPiece(c, p, nx, ny);
      return;
    }
    if (tile !== FLOOR) {
      flush();
      c.ev.push({ e: 'bump', id: p.id, d });
      hurtPiece(c, p, 1 + count(run, 'nails'), 'them');
      return;
    }
    if (heroAt(b, nx, ny)) {
      flush();
      hurtHero(c, p);
      if (run.hp > 0) pushHero(c, d, 2);
      return;
    }
    const q = pieceAt(b, nx, ny);
    if (q) {
      flush();
      c.ev.push({ e: 'clack', id: p.id, other: q.id, d });
      hurtPiece(c, q, 1 + (has(run, 'cross') ? 1 : 0), 'them');
      shove(c, q, d, 2, 'them');
      return;
    }
    p.x = nx;
    p.y = ny;
  }
}

function distances(b) {
  const dist = new Array(W * H).fill(99);
  const start = b.hero.y * W + b.hero.x;
  dist[start] = 0;
  const queue = [start];
  for (let at = 0; at < queue.length; at++) {
    const i = queue[at];
    for (let d = 0; d < 4; d++) {
      const x = (i % W) + DX[d];
      const y = ((i / W) | 0) + DY[d];
      if (tileAt(b, x, y) !== FLOOR) continue;
      const j = y * W + x;
      if (dist[j] > dist[i] + 1) {
        dist[j] = dist[i] + 1;
        queue.push(j);
      }
    }
  }
  return dist;
}

// Direction from (x, y) to the player if they share a clear line, else -1.
function sight(b, x, y, from, stopAtPockets) {
  for (let d = 0; d < 4; d++) {
    for (let n = 1; n < H; n++) {
      const cx = x + DX[d] * n;
      const cy = y + DY[d] * n;
      const tile = tileAt(b, cx, cy);
      if (tile === STONE || tile === BUMPER || (stopAtPockets && tile === POCKET)) break;
      if (heroAt(b, cx, cy)) return d;
      const q = pieceAt(b, cx, cy);
      if (q && q !== from) break;
    }
  }
  return -1;
}

const gap = (b, x, y) => Math.abs(b.hero.x - x) + Math.abs(b.hero.y - y);
const ringGap = (b, x, y) => Math.max(Math.abs(b.hero.x - x), Math.abs(b.hero.y - y));

function aim(c, p) {
  const { run } = c;
  const b = run.board;
  const d = [0, 1, 2, 3].find((k) => p.x + DX[k] === b.hero.x && p.y + DY[k] === b.hero.y) ?? -1;
  switch (p.type) {
    case 'peg':
    case 'twin':
      return d >= 0 ? { k: 'melee', d } : null;
    case 'slab': {
      if (d >= 0) return { k: 'sweep', d };
      if (ringGap(b, p.x, p.y) === 1) return { k: 'sweep', d: b.hero.y < p.y ? 0 : 2 };
      return null;
    }
    case 'keg':
      return ringGap(b, p.x, p.y) === 1 ? { k: 'blast' } : null;
    case 'bow': {
      const s = sight(b, p.x, p.y, p, false);
      return s >= 0 ? { k: 'ray', d: s } : null;
    }
    case 'ram': {
      const s = sight(b, p.x, p.y, p, true);
      return s >= 0 ? { k: 'charge', d: s } : null;
    }
    case 'lob':
      return { k: 'lob', x: b.hero.x, y: b.hero.y };
    case 'bull': {
      if (ringGap(b, p.x, p.y) === 1) return { k: 'blast' };
      const s = sight(b, p.x, p.y, p, true);
      if (s >= 0) return { k: 'charge', d: s };
      return null;
    }
    case 'mill':
      return { k: 'rays', ds: p.beat++ % 2 ? [4, 5, 6, 7] : [0, 1, 2, 3] };
    case 'king':
      return aimKing(c, p);
    default:
      return null;
  }
}

function aimKing(c, p) {
  const { run } = c;
  const b = run.board;
  const beat = p.beat++ % 3;
  if (beat === 0 && b.pieces.length < 6) {
    const r = rng(run.seed, 'court', b.floor, b.turn);
    const open = [];
    for (let i = 0; i < W * H; i++) {
      const x = i % W;
      const y = (i / W) | 0;
      if (isOpen(b, x, y) && gap(b, x, y) >= 3) open.push({ x, y });
    }
    const types = p.hp <= p.max / 2 ? ['bow', 'keg', 'ram'] : ['peg', 'peg', 'bow'];
    return { k: 'summon', spots: r.shuffle(open).slice(0, 2), types: r.shuffle(types).slice(0, 2) };
  }
  if (ringGap(b, p.x, p.y) === 1) return { k: 'blast' };
  return { k: 'rays', ds: p.hp <= p.max / 2 ? [0, 1, 2, 3, 4, 5, 6, 7] : beat === 1 ? [0, 1, 2, 3] : [4, 5, 6, 7] };
}

function appeal(b, p, x, y, dist) {
  const walk = dist[y * W + x];
  const far = gap(b, x, y);
  switch (p.type) {
    case 'bow': {
      const s = sight(b, x, y, p, false) >= 0;
      return (s ? 10 : 0) + (far < 2 ? -6 : 0) - Math.abs(far - 4) - (walk > 90 ? 1 : 0);
    }
    case 'ram': {
      const s = sight(b, x, y, p, true) >= 0;
      return (s ? 10 : 0) + (far < 2 ? -4 : 0) - walk;
    }
    case 'bull':
      return (sight(b, x, y, p, true) >= 0 ? 6 : 0) - walk;
    case 'lob':
    case 'warden':
      return Math.min(5, far) * 2;
    case 'mill':
      return -Math.abs(far - 3);
    case 'king':
      return -Math.abs(far - 2);
    case 'keg':
      return -Math.min(walk, 90) - (ringGap(b, x, y) === 1 ? -2 : 0);
    default:
      return -walk;
  }
}

function plan(c, p, dist, r) {
  const b = c.run.board;
  const walksFirst = p.type === 'mill' || p.type === 'king' || p.type === 'warden' || p.type === 'lob';
  if (!walksFirst) p.intent = aim(c, p);
  if (!p.intent) {
    let best = { x: p.x, y: p.y, v: appeal(b, p, p.x, p.y, dist) + 0.01 };
    for (let d = 0; d < 4; d++) {
      const x = p.x + DX[d];
      const y = p.y + DY[d];
      if (!isOpen(b, x, y)) continue;
      const v = appeal(b, p, x, y, dist) + r() * 0.5;
      if (v > best.v) best = { x, y, v };
    }
    if (best.x !== p.x || best.y !== p.y) {
      p.x = best.x;
      p.y = best.y;
      c.ev.push({ e: 'walk', id: p.id, x: p.x, y: p.y });
    }
    p.intent = aim(c, p);
  }
  if (p.type === 'warden') {
    const ally = b.pieces
      .filter((q) => q !== p && !q.shield && q.type !== 'warden' && Math.abs(q.x - p.x) + Math.abs(q.y - p.y) <= 4)
      .sort((q, s) => gap(b, q.x, q.y) - gap(b, s.x, s.y))[0];
    if (ally) {
      ally.shield = true;
      c.ev.push({ e: 'shield', id: ally.id, on: true, from: p.id });
    }
  }
  if (p.intent) c.ev.push({ e: 'aim', id: p.id });
}

function crackFloor(c) {
  const b = c.run.board;
  const falling = b.cracks;
  b.cracks = [];
  for (const i of falling) {
    const x = i % W;
    const y = (i / W) | 0;
    if (b.tiles[i] !== FLOOR) continue;
    b.tiles[i] = POCKET;
    c.ev.push({ e: 'hole', x, y });
    const p = pieceAt(b, x, y);
    if (p) dropPiece(c, p, x, y);
    if (heroAt(b, x, y)) {
      const near = [];
      for (let j = 0; j < W * H; j++) {
        const nx = j % W;
        const ny = (j / W) | 0;
        if (isOpen(b, nx, ny) && !falling.includes(j)) near.push({ x: nx, y: ny, g: gap(b, nx, ny) });
      }
      near.sort((m, n) => m.g - n.g);
      const to = near[0] ?? { x, y };
      c.ev.push({ e: 'heroFall', x, y, bx: to.x, by: to.y });
      b.hero.x = to.x;
      b.hero.y = to.y;
      hurtHero(c);
    }
  }
  if (b.turn < b.par) return;
  const late = b.turn - b.par;
  const r = rng(c.run.seed, 'crack', b.floor, b.turn);
  const open = [];
  b.tiles.forEach((t, i) => { if (t === FLOOR && !(b.hero.y * W + b.hero.x === i)) open.push(i); });
  const under = b.pieces.map((p) => p.y * W + p.x).filter((i) => b.tiles[i] === FLOOR);
  const want = Math.min(3, 1 + Math.floor(late / 6));
  for (let n = 0; n < want; n++) {
    const i = late > 14 && under.length ? r.pick(under) : open.length > 16 ? r.pick(open) : null;
    if (i !== null && !b.cracks.includes(i)) b.cracks.push(i);
  }
  if (b.cracks.length) c.ev.push({ e: 'crack', cells: b.cracks.slice() });
}

function runCracksAndPlans(c) {
  const { run } = c;
  const b = run.board;
  crackFloor(c);
  settle(c);
  if (run.hp <= 0 || !b.pieces.length) return;
  const dist = distances(b);
  const r = rng(run.seed, 'plan', b.floor, b.turn);
  for (const p of b.pieces) if (!p.acted && !p.intent) plan(c, p, dist, r);
}

/* One full turn. Returns the next run and what happened, in order. */

export function act(before, a, { snapshot = false } = {}) {
  if (!legal(before, a)) return null;
  const run = clone(before);
  const b = run.board;
  const c = { run, ev: [], fallen: [], destroyed: 0 };
  const hpBefore = run.hp;

  if (a.k === 'move') movePlayer(c, a);
  else if (a.k === 'ability') {
    useAbility(c, a);
    b.streak = 0;
  } else {
    b.streak = 0;
    if (has(run, 'coil')) b.coiled = true;
    c.ev.push({ e: 'wait' });
  }
  settle(c);

  const encore = has(run, 'encore') && c.destroyed >= 2 && b.pieces.length > 0;
  const freeAbility = a.k === 'ability' && PLAYERS[run.player].free;
  const ends = !encore && !freeAbility;
  if (encore) c.ev.push({ e: 'encore' });

  if (run.hp > 0 && b.pieces.length && ends) {
    b.turn++;
    run.stats.turns++;
    const skipped = (has(run, 'head') && b.turn <= 2) || (has(run, 'fifth') && b.turn % 5 === 0);
    if (skipped) c.ev.push({ e: 'skip' });
    else {
      c.ev.push({ e: 'their', board: snapshot ? clone(run).board : null });
      for (const p of b.pieces.slice()) {
        if (p.dead || !p.intent || run.hp <= 0) continue;
        p.acted = true;
        execute(c, p);
        settle(c);
      }
      if (run.hp > 0 && b.pieces.length) runCracksAndPlans(c);
      for (const p of b.pieces) delete p.acted;
    }
    if (run.cooldown > 0) run.cooldown--;
  }
  if (a.k === 'ability' && !(has(run, 'deep') && c.ev.some((x) => x.e === 'die' && x.pocketed))) run.cooldown = cooldownFor(run);

  run.stats.best = Math.max(run.stats.best, c.destroyed);
  if (run.hp <= 0) {
    run.phase = 'over';
    c.ev.push({ e: 'over' });
  } else if (!b.pieces.length) finishFloor(c);
  return { run, ev: c.ev, destroyed: c.destroyed, lost: hpBefore - run.hp };
}

function finishFloor(c) {
  const { run } = c;
  const b = run.board;
  const spare = Math.max(0, b.par - b.turn);
  const scale = 1 + run.stake * 0.1;
  const bonus = Math.round((40 + b.floor * 10 + spare * 10 + (b.hurt ? 0 : 50)) * scale);
  run.score += bonus;
  run.cleanRow = b.hurt ? 0 : run.cleanRow + 1;
  if (has(run, 'soft') && !b.hurt) heal(c, 1);
  c.ev.push({ e: 'clear', bonus, clean: !b.hurt, turns: b.turn });
  if (run.mode !== 'endless' && run.floor >= FLOORS) {
    run.phase = 'won';
    run.score += Math.round((500 + run.hp * 100) * scale);
    return;
  }
  run.phase = 'draft';
  run.offer = makeOffer(run);
}

export function makeOffer(run) {
  const r = rng(run.seed, 'draft', run.floor);
  const rich = run.board.rough || !!run.board.boss;
  const open = run.pool.filter((id) => !has(run, id));
  const rares = r.shuffle(open.filter((id) => RELICS[id].rare));
  const commons = r.shuffle(open.filter((id) => !RELICS[id].rare));
  const want = run.stake >= 5 ? 2 : 3;
  const out = [];
  while (out.length < want && (rares.length || commons.length)) {
    const rare = rich || r() < 0.18;
    out.push((rare ? rares.pop() ?? commons.pop() : commons.pop() ?? rares.pop()));
  }
  if (!out.length) out.push('spare');
  return out;
}

export function takeRelic(before, id) {
  const run = clone(before);
  if (run.phase !== 'draft') return before;
  if (id === null) run.hp = Math.min(run.maxHp, run.hp + 1);
  else {
    if (!run.offer.includes(id)) return before;
    run.relics.push(id);
    if (id === 'spare') {
      run.maxHp++;
      run.hp++;
    }
    if (id === 'glass') {
      run.maxHp = Math.max(1, run.maxHp - 1);
      run.hp = Math.min(run.hp, run.maxHp);
    }
  }
  run.offer = null;
  const next = run.floor + 1;
  if (hasFork(next)) run.phase = 'fork';
  else enterFloor(run, false);
  return run;
}

export const hasFork = (floor) => floor > 2 && floor % 6 !== 0 && floor % 6 !== 1 && floor % 2 === 1;

export function takeFork(before, rough) {
  if (before.phase !== 'fork') return before;
  const run = clone(before);
  enterFloor(run, rough);
  return run;
}

function enterFloor(run, rough) {
  run.floor++;
  run.board = makeBoard(run, run.floor, rough);
  run.cooldown = 0;
  run.takebacks = 1;
  run.phase = 'play';
}
