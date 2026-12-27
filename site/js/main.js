import { W, FLOORS, FLOOR, STONE, POCKET, BUMPER, PIECES, PLAYERS, RELICS, STAKES, FEATS } from './data.js';
import { rng } from './rng.js';
import { makeBoard } from './levels.js';
import { act, newRun, options, abilityTarget, reach, cooldownFor, legal, takeRelic, takeFork, skips, tileAt, pieceAt, has } from './engine.js';
import { View, threats, thumbnail, drawShape, playerMark } from './view.js';
import { load, save, openRelics, dayKey, dailyStreak, unlock, checkFeats, reachedFloor, outdated, finish } from './store.js';
import { setSound, wake, play } from './sound.js';
import { relicIcon, icon } from './icons.js';

const $ = (id) => document.getElementById(id);
const number = (n) => n.toLocaleString('en-US');
const data = load();
const view = new View($('board'));
const persist = () => save(data);

let mode = null;
let game = null;
let armed = false;
let pending = null;
let inspected = null;
let offline = false;

/* Theme */

const night = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const { theme } = data.settings;
  const dark = theme === 'dark' || (theme === 'auto' && night.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = dark ? '#171614' : '#f4efe5';
  view.theme();
  if (!$('home').hidden) showHome();
}
night.addEventListener('change', applyTheme);

/* Small drawings */

function paint(canvas, draw) {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = canvas.height = 40 * dpr;
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  g.translate(20, 20);
  draw(g);
}

function paintAll(root) {
  for (const el of root.querySelectorAll('canvas[data-piece]')) {
    const size = PIECES[el.dataset.piece].boss ? 42 : 50;
    paint(el, (g) => drawShape(g, el.dataset.piece, size, view.c.ink, view.c.paper));
  }
  for (const el of root.querySelectorAll('canvas[data-player]')) {
    paint(el, (g) => {
      g.fillStyle = 'locked' in el.dataset ? view.c.line : view.c.cue;
      g.beginPath();
      g.arc(0, 0, 18, 0, Math.PI * 2);
      g.fill();
      playerMark(g, el.dataset.player, 50, 'locked' in el.dataset ? view.c.paper : view.c['cue-ink']);
    });
  }
}

/* Home */

const ART = `<svg viewBox="0 0 340 230" fill="none" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
  <path d="M34 196L150 34L262 190L318 112" stroke="var(--line)" stroke-width="2" stroke-dasharray="1 8" stroke-linecap="round"/>
  <path d="M118 26h64" stroke="var(--stone)" stroke-width="10" stroke-linecap="round"/>
  <path d="M230 200h64" stroke="var(--stone)" stroke-width="10" stroke-linecap="round"/>
  <circle cx="318" cy="112" r="21" fill="var(--pocket)"/>
  <circle cx="34" cy="196" r="24" fill="var(--cue)"/><circle cx="34" cy="196" r="5.5" fill="var(--cue-ink)"/>
  <circle cx="92" cy="115" r="17" fill="var(--ink)"/>
  <path d="M206 91l18 31h-36z" fill="var(--ink)" stroke="var(--ink)" stroke-width="5" stroke-linejoin="round"/>
</svg>`;

const dailySeed = () => `daily-${dayKey()}`;
const dailyPlayer = () => rng(dailySeed(), 'player').pick(Object.keys(PLAYERS));

function showHome() {
  view.finish();
  mode = game = null;
  $('game').hidden = true;
  $('home').hidden = false;
  const saved = data.games.run;
  const today = data.daily[dayKey()];
  const dailyOn = data.games.daily?.run.seed === dailySeed();
  const p = PLAYERS[data.player];
  const locked = !data.unlocked.includes(data.player);
  const dailyNote = dailyOn ? `Floor ${data.games.daily.run.floor}` : today ? number(today.score) : PLAYERS[dailyPlayer()].name;
  const endless = data.games.endless;
  const endlessNote = endless ? `Floor ${endless.run.floor}` : data.best.endless ? `Best ${number(data.best.endless)}` : 'No last floor';
  $('home').innerHTML = `
    <div class="top"><span id="ready">${offline ? 'Ready offline' : ''}</span>
      <button class="icon" data-do="sound" aria-label="Sound" aria-pressed="${data.settings.sound}">${icon(data.settings.sound ? 'sound' : 'mute')}</button></div>
    <h1>Carom</h1>
    <div class="art">${ART}</div>
    ${saved ? '' : `<div class="players">${Object.entries(PLAYERS).map(([id, q]) => `
      <button data-do="player" data-id="${id}" aria-pressed="${id === data.player}"><canvas data-player="${id}" ${data.unlocked.includes(id) ? '' : 'data-locked'}></canvas>${q.name}</button>`).join('')}</div>
    <p class="about">${locked ? `<span><b>Locked.</b> ${p.unlock}</span>` : `<span><b>${p.ability}.</b> ${p.text}</span>`}</p>
    ${data.topStake ? `<div class="stakes">
      <button data-do="stake" data-by="-1" aria-label="Lower stakes" ${data.stake ? '' : 'disabled'}>${icon('minus')}</button>
      <div>Stakes ${data.stake}<span>${STAKES[data.stake].text}</span></div>
      <button data-do="stake" data-by="1" aria-label="Raise stakes" ${data.stake < data.topStake ? '' : 'disabled'}>${icon('plus')}</button></div>` : ''}`}
    <button class="main" data-do="play" data-mode="run" ${!saved && locked ? 'disabled' : ''}>${saved ? `Continue <span>Floor ${saved.run.floor}</span>` : 'New run'}</button>
    <div class="pair">
      <button data-do="play" data-mode="daily">Daily<span>${dailyNote}</span></button>
      <button data-do="play" data-mode="endless" ${!endless && locked ? 'disabled' : ''}>Endless<span>${endlessNote}</span></button>
    </div>
    <div class="links"><button data-do="guide">How to play</button><button data-do="records">Records</button></div>`;
  paintAll($('home'));
}

/* Starting and resuming */

function begin(which, player = data.player) {
  if (which === 'daily') {
    const old = data.games.daily;
    if (old && old.run.seed !== dailySeed()) {
      finish(data, old.run);
      delete data.games.daily;
    }
  }
  const fresh = !data.games[which];
  if (fresh) {
    const daily = which === 'daily';
    const run = newRun({
      mode: which,
      seed: daily ? dailySeed() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      player: daily ? dailyPlayer() : data.unlocked.includes(player) ? player : 'cue',
      stake: which === 'run' ? data.stake : 0,
      pool: daily ? undefined : openRelics(data),
    });
    data.games[which] = { run, prev: null };
    persist();
  }
  mode = which;
  game = data.games[which];
  $('home').hidden = true;
  $('game').hidden = false;
  layout();
  arrive(fresh || game.run.board.turn === 0);
}

// Show whatever the saved run is waiting on.
function arrive(animate) {
  clearPick();
  disarm();
  view.player = game.run.player;
  view.shell = has(game.run, 'shell') && game.run.board.shell;
  if (animate && game.run.phase === 'play') view.enter(game.run.board);
  else view.sync(game.run.board);
  meet();
  hud();
  view.request();
  follow();
}

function follow() {
  const { phase } = game.run;
  if (phase === 'draft') draftSheet();
  else if (phase === 'fork') forkSheet();
  else if (phase === 'won') settleRun();
  else if (phase === 'over') {
    if (game.prev && game.run.takebacks > 0) lastChance();
    else settleRun();
  }
}

/* HUD */

let shownScore = null;
let shownHp = null;

function hud() {
  const { run } = game;
  shownScore = run.score;
  shownHp = run.hp;
  $('floor').innerHTML = `${run.floor}${run.mode === 'endless' ? '' : `<small>/ ${FLOORS}</small>`}`;
  hearts();
  $('score').textContent = number(shownScore);
  $('relics').innerHTML = run.relics.map(relicIcon).join('');
  buttons();
  strip();
}

function hearts() {
  const { maxHp } = game.run;
  $('hearts').innerHTML = Array.from({ length: maxHp }, (_, i) => `<span class="${i < shownHp ? '' : 'gone'}">${icon(i < shownHp ? 'heart' : 'heartEmpty')}</span>`).join('');
  $('hearts').setAttribute('aria-label', `${shownHp} of ${maxHp} hearts`);
}

const canTakeBack = () => game.prev && game.run.takebacks > 0 && game.prev.floor === game.run.floor && ['play', 'over'].includes(game.run.phase);

function buttons() {
  const { run } = game;
  const p = PLAYERS[run.player];
  const cooling = run.cooldown > 0;
  const total = cooldownFor(run);
  $('ability').className = `ability${cooling ? ' cooling' : armed ? ' armed' : ''}`;
  $('ability').innerHTML = armed ? 'Pick a direction' : `${icon(run.player)}${p.ability}${cooling ? `<span class="pips">${Array.from({ length: total }, (_, i) => `<i class="${i < total - run.cooldown ? 'full' : ''}"></i>`).join('')}</span>` : ''}`;
  $('ability').setAttribute('aria-label', cooling ? `${p.ability}, ready in ${run.cooldown}` : p.ability);
  $('takeback').disabled = !canTakeBack();
  if (armed) view.reach = [0, 1, 2, 3].map((d) => abilityTarget(run, d)).filter(Boolean);
  else view.reach = run.phase === 'play' ? [0, 1, 2, 3].flatMap((d) => options(run, d)) : null;
  view.aiming = armed;
}

const TILE_TEXT = {
  [STONE]: ['Stone', 'Pieces pushed into it take 1 damage.'],
  [POCKET]: ['Pocket', 'Pieces pushed in are gone. You step right over.'],
  [BUMPER]: ['Bumper', 'Sends pieces back the way they came.'],
};

function strip() {
  const { run } = game;
  const b = run.board;
  const say = (name, text) => `<span><b>${name}.</b> ${text}</span>`;
  let html = '';
  if (inspected?.type) html = say(PIECES[inspected.type].name, PIECES[inspected.type].text);
  else if (inspected?.tile) html = say(...TILE_TEXT[inspected.tile]);
  else if (inspected?.crack) html = say('Cracked', 'Drops away after your next move.');
  else if (armed) html = say(PLAYERS[run.player].ability, PLAYERS[run.player].text);
  else if (!data.taught && run.floor === 1) {
    if (b.turn === 0) html = 'Swipe to move. Swipe further to go further.';
    else if (b.pieces.some((p) => p.intent)) html = 'Red squares get hit after your move.';
    else html = 'Swipe into a piece to push it. A longer run-up pushes further.';
  } else {
    const left = b.par - b.turn;
    if (run.phase === 'play' && skips(run, b.turn + 1)) html = 'Pieces skip this turn';
    else if (left > 0) html = `Floor cracks in ${left}`;
    else html = '<span class="late">The floor is cracking</span>';
  }
  $('strip').innerHTML = html;
}

// Introduce the first piece on this floor the player has never seen.
function meet() {
  const fresh = game.run.board.pieces.find((p) => !data.met.includes(p.type));
  if (!fresh || game.run.phase !== 'play') return;
  data.met.push(fresh.type);
  persist();
  if (fresh.type !== 'peg') {
    inspected = { type: fresh.type };
    view.focus = fresh.id;
  }
}

let toastTimer = 0;
const toasts = [];
function toast(text) {
  toasts.push(text);
  if (toasts.length === 1) nextToast();
}
function nextToast() {
  $('toast').textContent = toasts[0];
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $('toast').classList.remove('on');
    setTimeout(() => {
      toasts.shift();
      if (toasts.length) nextToast();
    }, 250);
  }, 1900);
}

/* Taking a turn */

function clearPick() {
  pending = null;
  inspected = null;
  view.preview = null;
  view.focus = null;
}

function disarm() {
  armed = false;
}

function commit(a) {
  const { run } = game;
  if (!legal(run, a)) return;
  clearPick();
  disarm();
  const out = act(run, a, { snapshot: true });
  game.prev = run;
  game.run = out.run;
  if (out.ev.some((e) => e.e === 'clear') && run.floor === 1) data.taught = true;
  rewards(run, out);
  persist();
  buttons();
  view.reach = null;
  $('strip').textContent = '';
  const live = game;
  view.playback(out.ev, out.run, {
    onScore: (n) => {
      if (game !== live) return;
      shownScore += n;
      $('score').textContent = number(shownScore);
    },
    onHearts: (hp) => {
      if (game !== live) return;
      shownHp = hp;
      hearts();
    },
    done: () => {
      if (game !== live) return;
      view.shell = has(game.run, 'shell') && game.run.board.shell;
      hud();
      view.sync(game.run.board);
      follow();
    },
  });
}

function rewards(before, out) {
  game.earned = checkFeats(data, before, out);
  for (const id of game.earned) toast(`Feat: ${FEATS[id].name}`);
  if (!out.ev.some((e) => e.e === 'clear')) return;
  const { floor } = before;
  const gain = (ok, id) => {
    if (ok && unlock(data, id)) toast(`${PLAYERS[id].name} unlocked`);
  };
  gain(floor >= 4, 'hook');
  gain(floor >= 6, 'swap');
  gain(out.run.phase === 'won', 'mason');
}

function takeBack() {
  if (!canTakeBack()) return;
  view.finish();
  if (!canTakeBack()) return;
  data.feats = data.feats.filter((id) => !game.earned?.includes(id));
  game.run = { ...game.prev, takebacks: 0 };
  game.prev = null;
  persist();
  disarm();
  closeSheet();
  arrive(false);
}

/* What a move would do, for drawing before it's made. */
function look(a) {
  const { run } = game;
  const out = act(run, a, { snapshot: true });
  if (!out) return null;
  const p = {
    a,
    moved: false,
    hero: { x: run.board.hero.x, y: run.board.hero.y },
    end: out.run.board.hero,
    paths: [],
    dead: [],
    hurt: new Map(),
    stone: null,
    change: out.run.hp - run.hp,
    blocked: false,
    threats: [],
  };
  const acted = out.ev.some((e) => e.e === 'their');
  if (!acted && !out.ev.some((e) => e.e === 'skip')) p.threats = threats(out.run.board);
  let at = p.hero;
  let theirs = false;
  const seen = new Set();
  const known = new Map(run.board.pieces.map((q) => [q.id, q]));
  for (const e of out.ev) {
    if (e.e === 'their') {
      theirs = true;
    } else if (e.e === 'fire') {
      p.threats.push({ id: e.id, k: e.intent.k, cells: e.cells });
    } else if (e.e === 'heroSlide' || e.e === 'heroFall') {
      const to = e.e === 'heroFall' ? { x: e.bx, y: e.by } : { x: e.x, y: e.y };
      if (to.x !== at.x || to.y !== at.y) p.paths.push({ fx: at.x, fy: at.y, ...to, first: true, forced: true });
      at = to;
    } else if (e.e === 'block') p.blocked = true;
    else if (e.e === 'stone') {
      p.stone = { x: e.x, y: e.y };
    } else if (e.e === 'hero' || e.e === 'trade') {
      p.moved = true;
      p.hero = at = { x: e.x, y: e.y };
      if (e.e === 'trade') {
        p.paths.push({ fx: e.x, fy: e.y, x: e.hx, y: e.hy });
      }
    } else if (e.e === 'slide' && !theirs) {
      p.paths.push({ ...e, first: !seen.has(e.id) });
      seen.add(e.id);
    } else if (e.e === 'fall' && !theirs) {
      const last = p.paths.findLast((q) => q.id === e.id);
      const from = last ?? known.get(e.id);
      if (last) Object.assign(last, { x: e.x, y: e.y });
      else if (from) p.paths.push({ id: e.id, fx: from.x, fy: from.y, x: e.x, y: e.y, first: true });
    } else if (e.e === 'hurt') p.hurt.set(e.id, (p.hurt.get(e.id) ?? 0) + e.n);
    else if (e.e === 'die' && known.has(e.id)) p.dead.push(known.get(e.id));
  }
  return p;
}

function show(a, cell = null) {
  if (pending && pending.a.k === a.k && pending.a.d === a.d && pending.a.n === a.n) {
    pending.cell = cell ?? pending.cell;
    return;
  }
  pending = { a, cell };
  inspected = null;
  view.focus = null;
  view.preview = look(a);
  view.request();
}

/* Input: drag anywhere on the play area, or tap a square twice. */

let drag = null;
const START = 14;

function ready() {
  return game && game.run.phase === 'play' && $('sheet').hidden;
}

$('game').addEventListener('pointerdown', (e) => {
  if (e.target.closest('button') || !e.isPrimary) return;
  e.preventDefault();
  if (view.busy) view.finish();
  if (!ready()) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, d: -1, moved: false };
  $('game').setPointerCapture(e.pointerId);
});

$('game').addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id || !ready()) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  const far = Math.max(Math.abs(dx), Math.abs(dy));
  if (far < START) {
    if (drag.moved) {
      clearPick();
      drag.d = -1;
      strip();
      view.request();
    }
    return;
  }
  drag.moved = true;
  const flat = Math.abs(dx);
  const tall = Math.abs(dy);
  const wasFlat = drag.d === 1 || drag.d === 3;
  const wasTall = drag.d === 0 || drag.d === 2;
  const sideways = wasFlat ? flat * 1.35 > tall : wasTall ? flat > tall * 1.35 : flat > tall;
  drag.d = sideways ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
  const a = armed ? { k: 'ability', d: drag.d } : stepFor(drag.d, far);
  if (a && legal(game.run, a)) show(a);
  else {
    clearPick();
    view.request();
  }
});

function stepFor(d, far) {
  const list = options(game.run, d);
  if (!list.length) return null;
  const step = Math.min(46, view.cell * 0.8);
  const want = 1 + Math.floor(Math.max(0, far - START - step * 0.45) / step);
  const pick = list.findLast((o) => o.n <= want) ?? list[0];
  return { k: 'move', d, n: pick.n };
}

$('game').addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const { moved } = drag;
  drag = null;
  if (!ready()) return;
  if (moved) {
    if (pending) commit(pending.a);
    return;
  }
  tap(view.cellAt(e.clientX, e.clientY));
});

$('game').addEventListener('pointercancel', () => {
  if (!drag) return;
  drag = null;
  if (game) {
    clearPick();
    strip();
    view.request();
  }
});

const same = (p, q) => p && q && p.x === q.x && p.y === q.y;

function tap(cell) {
  const { run } = game;
  const b = run.board;
  if (armed) {
    const d = cell ? [0, 1, 2, 3].find((k) => same(abilityTarget(run, k), cell)) : undefined;
    if (d !== undefined) commit({ k: 'ability', d });
    else {
      disarm();
      clearPick();
      hud();
      view.request();
    }
    return;
  }
  if (pending && same(pending.cell, cell)) {
    commit(pending.a);
    return;
  }
  clearPick();
  if (cell) {
    const p = pieceAt(b, cell.x, cell.y);
    let choice = null;
    for (let d = 0; d < 4 && !choice; d++) {
      choice = options(run, d).find((o) => (p ? o.hit === p.id : !o.hit && same(o, cell)));
    }
    if (choice) show({ k: 'move', d: choice.d, n: choice.n }, cell);
    if (p) {
      inspected = { type: p.type };
      if (!choice) view.focus = p.id;
    } else if (b.cracks.includes(cell.y * W + cell.x)) inspected = { crack: true };
    else if (tileAt(b, cell.x, cell.y) !== FLOOR) inspected = { tile: tileAt(b, cell.x, cell.y) };
  }
  strip();
  view.request();
}

/* Sheets */

let sheetPick = null;

function openSheet(html, { clear = false, close = null } = {}) {
  const el = $('sheet');
  el.className = clear ? 'clear' : '';
  el.hidden = false;
  el.dataset.close = close ?? '';
  el.firstElementChild.innerHTML = html;
  el.firstElementChild.scrollTop = 0;
  paintAll(el);
}

function closeSheet() {
  $('sheet').hidden = true;
  sheetPick = null;
}

const relicText = (id) => (id === 'master' ? PLAYERS[game?.run.player ?? data.player].master : RELICS[id].text);

function draftSheet() {
  const { run } = game;
  sheetPick = null;
  openSheet(`<div class="head"><h2>Take one</h2></div>
    <div class="choices">${run.offer.map((id) => `
      <button class="choice" data-do="pick" data-id="${id}" aria-pressed="false">${relicIcon(id)}<span><b>${RELICS[id].name}${RELICS[id].rare ? '<em>Rare</em>' : ''}</b>${relicText(id)}</span></button>`).join('')}</div>
    <button class="main" data-do="take" disabled>Take</button>
    <button class="plain" data-do="skip">${run.hp < run.maxHp ? 'Heal 1 instead' : 'Skip'}</button>`);
}

function forkSheet() {
  const { run } = game;
  sheetPick = null;
  openSheet(`<div class="head"><h2>Floor ${run.floor + 1}</h2></div>
    <div class="fork">
      <button data-do="pick" data-id="calm" aria-pressed="false"><canvas></canvas><b>Main hall</b>Standard relics</button>
      <button data-do="pick" data-id="rough" aria-pressed="false"><canvas></canvas><b>Back room</b>Harder, rare relics</button>
    </div>
    <button class="main" data-do="go" disabled>Go</button>`);
  const [calm, rough] = $('sheet').querySelectorAll('.fork canvas');
  const cell = Math.floor((Math.min(480, innerWidth) - 40 - 12 - 40) / 2 / 7.3);
  thumbnail(calm, makeBoard(run, run.floor + 1, false), view.c, cell, run.player);
  thumbnail(rough, makeBoard(run, run.floor + 1, true), view.c, cell, run.player);
}

function lastChance() {
  openSheet(`<div class="head"><h2>Out of hearts</h2></div>
    <button class="main" data-do="takeback">Take back that move</button>
    <button class="plain" data-do="settle">End run</button>`);
}

function settleRun() {
  const { run } = game;
  const news = finish(data, run);
  delete data.games[mode];
  persist();
  resultSheet(run, news);
}

function resultSheet(run, news) {
  const won = run.phase === 'won';
  const title = won ? 'Table cleared' : `Floor ${run.floor}`;
  const best = data.best[run.mode];
  let note = '';
  if (run.mode === 'daily') note = news.counted ? 'Today’s score' : `Practice. Today’s score is ${number(data.daily[run.seed.replace('daily-', '')].score)}`;
  else note = news.best ? 'New best' : `Best ${number(best)}`;
  const extra = [];
  if (news.stake) extra.push(`<div><b>Stakes ${news.stake}</b> unlocked</div>`);
  for (const id of news.feats) extra.push(`<div><b>${FEATS[id].name}</b> earned</div>`);
  openSheet(`<div class="result"><h2>${title}</h2>
    <div class="total">${number(run.score)}</div>
    <p class="note">${note}</p>
    <dl class="facts">
      <dt>Destroyed</dt><dd>${run.destroyed}</dd>
      <dt>Pocketed</dt><dd>${run.stats.pocketed}</dd>
      <dt>Best single move</dt><dd>${run.stats.best}</dd>
      <dt>Turns</dt><dd>${run.stats.turns}</dd>
    </dl>
    ${extra.length ? `<div class="news">${extra.join('')}</div>` : ''}
    <button class="main" data-do="again">Play again</button>
    <button class="plain" data-do="home">Home</button></div>`);
}

const closer = `<button class="icon" data-do="close" aria-label="Close">${icon('close')}</button>`;

const THEMES = { auto: 'Automatic', light: 'Light', dark: 'Dark' };

function menuSheet() {
  openSheet(`<div class="head"><h2>Paused</h2>${closer}</div>
    <button class="option" data-do="sound">Sound<span>${data.settings.sound ? 'On' : 'Off'}</span></button>
    <button class="option" data-do="theme">Appearance<span>${THEMES[data.settings.theme]}</span></button>
    <button class="option" data-do="guide">How to play</button>
    <button class="option danger" data-do="quit">End run</button>
    <button class="main" data-do="home" style="margin-top:16px">Save and leave</button>`, { close: 'close' });
}

function relicSheet() {
  const { run } = game;
  if (!run.relics.length) return;
  openSheet(`<div class="head"><h2>Relics</h2>${closer}</div>
    <div class="list">${run.relics.map((id) => `<div class="row">${relicIcon(id)}<span><b>${RELICS[id].name}</b>${relicText(id)}</span></div>`).join('')}</div>`, { close: 'close' });
}

function guideSheet() {
  openSheet(`<div class="head"><h2>How to play</h2>${closer}</div>
    <ul class="rules">
      <li>Swipe to move up to 3 squares. Swipe into a piece to push it.</li>
      <li>A longer run-up pushes further.</li>
      <li>Pieces take 1 damage when they hit a wall or each other. The push carries on into whatever they hit.</li>
      <li>Pockets swallow anything pushed in.</li>
      <li>Red squares get hit after your move. That includes other pieces standing there.</li>
      <li>Drag back to where you started to cancel. Tap anything to see what it does.</li>
      <li>You can take back one move on every floor.</li>
    </ul>
    <h3>Pieces</h3>
    <div class="list">${Object.entries(PIECES).map(([id, p]) => `<div class="row"><canvas data-piece="${id}"></canvas><span><b>${p.name}</b>${p.text}</span></div>`).join('')}</div>`, { close: 'close' });
}

function recordsSheet() {
  const t = data.totals;
  const days = Object.values(data.daily);
  const fact = (name, value) => `<dt>${name}</dt><dd>${typeof value === 'number' ? number(value) : value}</dd>`;
  openSheet(`<div class="head"><h2>Records</h2>${closer}</div>
    <dl class="facts">
      ${fact('Best run', data.best.run)}
      ${fact('Best Endless', data.best.endless)}
      ${fact('Deepest Endless floor', data.best.endlessFloor)}
      ${fact('Best Daily', Math.max(0, ...days.map((d) => d.score)))}
      ${fact('Daily streak', dailyStreak(data))}
      ${fact('Wins', `${t.wins} of ${number(t.runs)}`)}
      ${fact('Longest win streak', t.bestStreak)}
      ${fact('Destroyed', t.destroyed)}
      ${fact('Pocketed', t.pocketed)}
      ${fact('Best single move', t.chain)}
    </dl>
    <h3>Feats</h3>
    <div class="list">${Object.entries(FEATS).map(([id, f]) => {
      const done = data.feats.includes(id);
      return `<div class="row${done ? '' : ' off'}">${icon(done ? 'check' : 'lock')}<span><b>${f.name}</b>${f.text}${f.relic ? `. ${done ? 'Added' : 'Adds'} ${RELICS[f.relic].name}` : ''}</span></div>`;
    }).join('')}</div>`, { close: 'close' });
}

/* Buttons */

const DO = {
  play: (el) => begin(el.dataset.mode),
  player: (el) => {
    data.player = el.dataset.id;
    persist();
    showHome();
  },
  stake: (el) => {
    data.stake = Math.max(0, Math.min(data.topStake, data.stake + Number(el.dataset.by)));
    persist();
    showHome();
  },
  sound: () => {
    data.settings.sound = !data.settings.sound;
    persist();
    setSound(data.settings.sound);
    play('tap');
    if (game) menuSheet();
    else showHome();
  },
  theme: () => {
    const all = Object.keys(THEMES);
    data.settings.theme = all[(all.indexOf(data.settings.theme) + 1) % all.length];
    persist();
    applyTheme();
    menuSheet();
  },
  guide: guideSheet,
  records: recordsSheet,
  relics: relicSheet,
  menu: () => {
    view.finish();
    if ($('sheet').hidden) menuSheet();
  },
  close: closeSheet,
  quit: (el) => {
    if (el.dataset.sure) {
      closeSheet();
      settleRun();
    } else {
      el.dataset.sure = '1';
      el.textContent = 'Tap again to end this run';
    }
  },
  settle: () => {
    closeSheet();
    settleRun();
  },
  home: () => {
    closeSheet();
    showHome();
  },
  again: () => {
    const last = mode;
    const { player } = game.run;
    closeSheet();
    begin(last, player);
  },
  pick: (el) => {
    sheetPick = el.dataset.id;
    for (const b of $('sheet').querySelectorAll('[data-do=pick]')) b.setAttribute('aria-pressed', b === el);
    const go = $('sheet').querySelector('.main');
    go.disabled = false;
    if (go.dataset.do === 'take') go.textContent = `Take ${RELICS[sheetPick].name}`;
    play('tap');
  },
  take: () => advance(takeRelic(game.run, sheetPick)),
  skip: () => advance(takeRelic(game.run, null)),
  go: () => advance(takeFork(game.run, sheetPick === 'rough')),
  takeback: takeBack,
  wait: () => {
    if (view.busy) view.finish();
    if (ready()) commit({ k: 'wait' });
  },
  ability: () => {
    if (view.busy) view.finish();
    if (!ready() || game.run.cooldown > 0) return;
    if (!PLAYERS[game.run.player].aimed) {
      commit({ k: 'ability' });
      return;
    }
    clearPick();
    armed = !armed;
    buttons();
    strip();
    view.request();
  },
};

function advance(run) {
  const grew = run.relics.length > game.run.relics.length;
  const moved = run.floor !== game.run.floor;
  game.run = run;
  game.prev = null;
  if (moved) for (const id of reachedFloor(data, run)) toast(`Feat: ${FEATS[id].name}`);
  persist();
  closeSheet();
  if (moved) arrive(true);
  else {
    hud();
    follow();
  }
  if (grew) $('relics').lastElementChild?.classList.add('new');
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]');
  if (el && !el.disabled) DO[el.dataset.do](el);
  else if (e.target === $('sheet') && $('sheet').dataset.close) closeSheet();
});
document.addEventListener('pointerdown', wake, { passive: true });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

const KEYS = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 };
document.addEventListener('keydown', (e) => {
  if (!game || !(e.key in KEYS) || !$('sheet').hidden) return;
  if (view.busy) view.finish();
  if (!ready()) return;
  const d = KEYS[e.key];
  if (armed) commit({ k: 'ability', d });
  else {
    const list = options(game.run, d);
    if (list.length) commit({ k: 'move', d, n: e.shiftKey ? list.at(-1).n : list[0].n });
  }
});

// Start over from the newest save if the game was also played in another tab.
for (const [target, type] of [[document, 'visibilitychange'], [window, 'pageshow'], [window, 'storage']]) {
  target.addEventListener(type, () => { if (!document.hidden && outdated()) location.reload(); });
}

/* Layout */

function layout() {
  if ($('game').hidden) return;
  const { clientWidth: w, clientHeight: h } = $('stage');
  view.resize(Math.max(24, Math.floor(Math.min(w / 7.28, h / 8.28))));
}
new ResizeObserver(layout).observe($('stage'));

/* Offline */

async function setUpOffline() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    await navigator.serviceWorker.ready;
    offline = true;
    if ($('ready')) $('ready').textContent = 'Ready offline';
    navigator.storage?.persist?.();
  } catch {
    // No service worker here. The game still works while online.
  }
}

$('menu').innerHTML = icon('menu');
$('takeback').innerHTML = `${icon('back')}Take back`;
$('wait').innerHTML = `${icon('wait')}Wait`;
setSound(data.settings.sound);
applyTheme();
showHome();
setUpOffline();
