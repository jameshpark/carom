import { W, H, FLOOR, STONE, POCKET, BUMPER, PIECES } from './data.js';
import { rng } from './rng.js';

const TILE = { '.': FLOOR, '#': STONE, o: POCKET, '+': BUMPER };

const FIRST = ['.......', '.......', '..#.#..', '.......', '.......', '.#...#.', '.......', '.......'];

const LAYOUTS = [
  ['.......', '.o...o.', '.......', '...#...', '.......', '.o...o.', '.......', '.......'],
  ['o.....o', '.......', '..#.#..', '.......', '..#.#..', '.......', 'o.....o', '.......'],
  ['.......', '.#...#.', '.......', '..ooo..', '.......', '.#...#.', '.......', '.......'],
  ['...#...', '.......', 'o..#..o', '.......', '.#...#.', '.......', '.......', '.......'],
  ['.......', '..o.o..', '.......', '#.....#', '...o...', '.......', '..#.#..', '.......'],
  ['#.....#', '.......', '...o...', '.#...#.', '.......', '...o...', '.......', '.......'],
  ['.......', '.##....', '.......', '....o..', '..o....', '.......', '....##.', '.......'],
  ['.......', '...+...', '.o...o.', '.......', '.......', '+.....+', '.......', '.......'],
  ['..o....', '.......', '.....#.', '.+.....', '.....+.', '.#.....', '....o..', '.......'],
  ['.......', '.#.#.#.', '.......', 'o.....o', '.......', '.#.#.#.', '.......', '.......'],
  ['o..#..o', '.......', '.......', '#..o..#', '.......', '.......', '...#...', '.......'],
  ['.......', '..#....', '..#..o.', '.......', '.......', '.o..#..', '....#..', '.......'],
  ['.o.....', '.......', '...#.o.', '.......', '.o.#...', '.......', '.....o.', '.......'],
  ['.......', '+..o..+', '.......', '..#.#..', '.......', '...o...', '.......', '.......'],
  ['#..o..#', '.......', '.......', '..+.+..', '.......', '.......', '#.....#', '.......'],
  ['.......', '.oo.oo.', '.......', '.......', '...#...', '.......', '.#...#.', '.......'],
  ['.......', '...o...', '.#...#.', '...o...', '.#...#.', '...o...', '.......', '.......'],
  ['o.....o', '.......', '..+....', '....#..', '..#....', '....+..', '.......', '.......'],
  ['.......', '.#...#.', '...#...', 'o.....o', '.......', '..o.o..', '.......', '.......'],
  ['...o...', '.#...#.', '.......', '.......', '#..+..#', '.......', '.......', '.......'],
];

const ARENAS = {
  bull: ['.......', '.#...#.', '.......', '...o...', '.......', '.#...#.', '.......', '.......'],
  mill: ['.......', '.o...o.', '.......', '.......', '..#.#..', '.......', '.......', '.......'],
  king: ['.......', '.......', '.#...#.', '.......', 'o.....o', '..#.#..', '.......', '.......'],
};

const COST = { peg: 2, bow: 3, keg: 3, slab: 4, ram: 5, warden: 4, lob: 5, twin: 5 };
const INTRO = { 2: ['bow'], 3: ['keg', 'slab'], 4: ['slab', 'keg'], 5: ['ram'], 7: ['warden', 'lob'], 8: ['twin'], 9: ['lob', 'warden'] };
const SINCE = { peg: 1, bow: 2, keg: 3, slab: 3, ram: 5, warden: 7, lob: 7, twin: 8 };
const LIMIT = { bow: 3, keg: 3, slab: 3, ram: 2, warden: 1, lob: 2, twin: 2 };

export function parseLayout(rows) {
  return rows.join('').split('').map((ch) => TILE[ch]);
}

export function makePiece(id, type, x, y, extraHp = 0) {
  const hp = PIECES[type].hp + extraHp;
  return { id, type, x, y, hp, max: hp, shield: false, intent: null, beat: 0 };
}

function castFor(run, floor, rough, late, r) {
  if (floor === 1) return new Array(run.stake >= 2 ? 4 : 3).fill('peg');
  const harder = run.stake >= 6 ? 1 : 0;
  const first = floor <= 9 ? INTRO[floor] : null;
  const allowed = Object.keys(COST).filter((t) => SINCE[t] <= floor + harder);
  let budget = 5 + floor * 2.2 + floor * floor * 0.07 + (run.stake >= 2 ? 4 : 0);
  if (rough) budget = budget * 1.25 + 2;
  const theme = r.shuffle(allowed.filter((t) => t !== 'peg')).slice(0, 3).concat('peg');
  const cast = [];
  const count = (t) => cast.filter((c) => c === t).length;
  const add = (t) => {
    cast.push(t);
    budget -= COST[t];
  };
  if (first) add(r.pick(first));
  while (budget >= 2 && cast.length < 12 + Math.min(3, late)) {
    const options = theme.filter((t) => COST[t] <= budget && count(t) < (LIMIT[t] ?? 5) + late);
    if (!options.length) break;
    add(r.pick(options));
  }
  return cast;
}

function bossCast(run, floor, boss) {
  const adds = boss === 'king' ? ['slab', 'bow', 'keg'] : ['peg', 'peg', 'bow'];
  if (run.stake >= 2) adds.push('peg');
  if (floor > 12) adds.push('slab', 'bow');
  return [boss, ...adds];
}

export function bossFor(run, floor) {
  if (floor % 6) return null;
  if (floor % 12 === 0) return 'king';
  return rng(run.seed, 'boss', floor).pick(['bull', 'mill']);
}

export function makeBoard(run, floor, rough = false) {
  const r = rng(run.seed, 'floor', floor, rough ? 'rough' : 'calm');
  const boss = bossFor(run, floor);
  const late = Math.max(0, Math.ceil((floor - 12) / 4));
  let rows;
  if (floor === 1) rows = FIRST;
  else if (boss) rows = ARENAS[boss];
  else {
    const order = rng(run.seed, 'layouts').shuffle(LAYOUTS);
    rows = order[(floor * 2 + (rough ? 1 : 0)) % order.length];
  }
  if (r() < 0.5) rows = rows.map((row) => row.split('').reverse().join(''));
  const tiles = parseLayout(rows);
  const hero = { x: 3, y: H - 1 };
  const cast = boss ? bossCast(run, floor, boss) : castFor(run, floor, rough, late, r);

  const spots = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < W; x++) {
      if (tiles[y * W + x] === FLOOR && Math.abs(x - hero.x) + Math.abs(y - hero.y) >= 4) spots.push([x, y]);
    }
  }
  const free = r.shuffle(spots);
  const pieces = cast.map((type, i) => {
    const at = PIECES[type].boss ? free.findIndex(([x, y]) => x >= 2 && x <= 4 && y <= 2) : 0;
    const [x, y] = free.splice(Math.max(0, at), 1)[0];
    let extra = 0;
    if (PIECES[type].boss) extra = (run.stake >= 3 ? 2 : 0) + late * 2;
    else extra = PIECES[type].hp > 1 ? Math.ceil(late / 2) : Math.floor(late / 3);
    return makePiece(i + 1, type, x, y, extra);
  });
  if (floor > 12) pieces.forEach((p) => { if (!PIECES[p.type].boss && r() < (floor - 12) * 0.06) p.shield = true; });

  return {
    floor,
    rough,
    boss,
    tiles,
    hero,
    pieces,
    nextId: pieces.length + 1,
    turn: 0,
    par: (boss ? 16 : 8 + Math.ceil(cast.length / 2)) - (run.stake >= 1 ? 3 : 0) - Math.min(5, late),
    cracks: [],
    shell: true,
    opened: false,
    coiled: false,
    hurt: false,
    streak: 0,
    pocketed: 0,
  };
}
