import { RELICS, FEATS, PIECES } from './data.js';

const KEY = 'carom';

const FRESH = {
  v: 1,
  settings: { sound: false, theme: 'auto' },
  player: 'cue',
  stake: 0,
  topStake: 0,
  unlocked: ['cue'],
  feats: [],
  taught: false,
  met: [],
  best: { run: 0, endless: 0, endlessFloor: 0 },
  totals: { runs: 0, wins: 0, streak: 0, bestStreak: 0, destroyed: 0, pocketed: 0, friendly: 0, bosses: 0, chain: 0 },
  wonWith: [],
  daily: {},
  games: {},
};

let written = null;

export function load() {
  try {
    written = localStorage.getItem(KEY);
    const saved = JSON.parse(written);
    if (saved?.v !== 1) return structuredClone(FRESH);
    const out = { ...structuredClone(FRESH), ...saved };
    for (const k of ['settings', 'best', 'totals']) out[k] = { ...FRESH[k], ...saved[k] };
    out.games = Object.fromEntries(Object.entries(out.games).filter(([, g]) => g?.run?.v === 1));
    return out;
  } catch {
    return structuredClone(FRESH);
  }
}

export function save(data) {
  try {
    written = JSON.stringify(data);
    localStorage.setItem(KEY, written);
  } catch {
    // Private browsing can refuse storage. The game still plays.
  }
}

// True when another tab has saved since this one last did.
export function outdated() {
  try {
    const now = localStorage.getItem(KEY);
    return now !== null && now !== written;
  } catch {
    return false;
  }
}

export function openRelics(data) {
  const locked = Object.entries(FEATS).filter(([id, f]) => f.relic && !data.feats.includes(id)).map(([, f]) => f.relic);
  return Object.keys(RELICS).filter((id) => !locked.includes(id));
}

export function dayKey(date = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function dailyStreak(data, today = new Date()) {
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  if (!data.daily[dayKey(day)]) day.setDate(day.getDate() - 1);
  let n = 0;
  while (data.daily[dayKey(day)]) {
    n++;
    day.setDate(day.getDate() - 1);
  }
  return n;
}

export function unlock(data, id) {
  if (data.unlocked.includes(id)) return false;
  data.unlocked.push(id);
  return true;
}

export function reachedFloor(data, run) {
  if (run.mode !== 'endless' || run.floor < 18 || data.feats.includes('deep')) return [];
  data.feats.push('deep');
  return ['deep'];
}

// Feats earned by the turn that just happened.
export function checkFeats(data, before, out) {
  const { run, destroyed, ev } = out;
  const won = [];
  const give = (id, ok) => {
    if (!ok || data.feats.includes(id)) return;
    data.feats.push(id);
    won.push(id);
  };
  const clear = ev.find((e) => e.e === 'clear');
  const boss = clear && run.board.boss;
  give('triple', destroyed >= 3);
  give('five', destroyed >= 5);
  give('pockets', run.board.pocketed >= 3);
  give('friendly', data.totals.friendly + run.stats.friendly >= 10);
  give('clean', run.cleanRow >= 3);
  give('fast', clear && run.board.floor >= 3 && clear.turns <= 4);
  give('boss', boss && run.board.floor === 6);
  give('edge', ev.some((e) => e.e === 'die' && PIECES[e.type].boss && e.hp === 1));
  give('win', run.phase === 'won');
  give('stakes', run.phase === 'won' && run.stake === 6);
  return won;
}

// Folds a finished run into the records and reports what changed.
export function finish(data, run) {
  const t = data.totals;
  const won = run.phase === 'won';
  const news = { best: false, players: [], feats: [], stake: 0, counted: true };
  if (run.mode !== 'endless') t.runs++;
  t.destroyed += run.destroyed;
  t.pocketed += run.stats.pocketed;
  t.friendly += run.stats.friendly;
  t.bosses += run.stats.bosses;
  t.chain = Math.max(t.chain, run.stats.best);
  if (run.mode === 'daily') {
    const day = run.seed.replace('daily-', '');
    if (data.daily[day]) news.counted = false;
    else {
      data.daily[day] = { score: run.score, floor: run.floor, won };
      news.best = true;
    }
  } else {
    news.best = run.score > data.best[run.mode];
    if (news.best) data.best[run.mode] = run.score;
    if (run.mode === 'endless') data.best.endlessFloor = Math.max(data.best.endlessFloor, run.floor);
  }
  if (run.mode !== 'endless' && news.counted) {
    t.streak = won ? t.streak + 1 : 0;
    t.bestStreak = Math.max(t.bestStreak, t.streak);
  }
  if (won) {
    t.wins++;
    if (!data.wonWith.includes(run.player)) data.wonWith.push(run.player);
    if (run.mode === 'run' && run.stake === data.topStake && data.topStake < 6) news.stake = ++data.topStake;
    if (data.wonWith.length === 4 && !data.feats.includes('all')) {
      data.feats.push('all');
      news.feats.push('all');
    }
  }
  return news;
}
