import { W, H, STONE, POCKET, BUMPER, DX, DY, PIECES } from './data.js';
import { threat, tileAt } from './engine.js';
import { play } from './sound.js';

const TAU = Math.PI * 2;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const out3 = (t) => 1 - (1 - t) ** 3;
const inOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const linear = (t) => t;
const spring = (t) => 1 - Math.exp(-6 * t) * Math.cos(9 * t);
const bump = (t) => Math.sin(Math.PI * t);
const mix = (a, b, t) => a + (b - a) * t;

export const threats = (board) => board.pieces.filter((p) => p.intent).map((p) => ({ id: p.id, k: p.intent.k, cells: threat(board, p) }));

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.pieces = new Map();
    this.hero = { x: 3, y: 7, dx: 0, dy: 0, s: 1, a: 1 };
    this.tiles = [];
    this.cracks = [];
    this.threats = [];
    this.marks = [];
    this.tweens = [];
    this.preview = null;
    this.focus = null;
    this.aiming = null;
    this.threatFade = 1;
    this.frame = 0;
    this.tick = this.tick.bind(this);
  }

  theme() {
    const css = getComputedStyle(document.documentElement);
    const c = (n) => css.getPropertyValue('--' + n).trim();
    this.c = Object.fromEntries(['paper', 'board', 'line', 'ink', 'cue', 'cue-ink', 'red', 'stone', 'stone-top', 'pocket', 'pocket-rim', 'pocket-floor', 'shield', 'piece-ink'].map((n) => [n, c(n)]));
    this.draw();
  }

  resize(cell) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.pad = Math.round(cell * 0.14);
    this.cell = cell;
    this.w = cell * W + this.pad * 2;
    this.h = cell * H + this.pad * 2;
    this.canvas.width = this.w * dpr;
    this.canvas.height = this.h * dpr;
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.dpr = dpr;
    if (this.c) this.draw();
  }

  cellAt(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const x = Math.floor((clientX - r.left - this.pad) / this.cell);
    const y = Math.floor((clientY - r.top - this.pad) / this.cell);
    return x >= 0 && y >= 0 && x < W && y < H ? { x, y } : null;
  }

  // Snap everything to a board, with no animation.
  sync(board) {
    this.tweens = [];
    this.marks = [];
    this.board = board;
    this.tiles = board.tiles.slice();
    this.cracks = board.cracks.slice();
    Object.assign(this.hero, { x: board.hero.x, y: board.hero.y, dx: 0, dy: 0, s: 1, a: 1, flash: 0 });
    this.shake = 0;
    this.pieces = new Map(board.pieces.map((p) => [p.id, this.sprite(p)]));
    this.setThreats(board);
    this.threatFade = 1;
    this.draw();
  }

  sprite(p) {
    return { ...p, dx: 0, dy: 0, s: 1, a: 1, flash: 0 };
  }

  setThreats(board) {
    this.threats = threats(board);
  }

  enter(board) {
    this.sync(board);
    const list = [...this.pieces.values()];
    list.forEach((p, i) => {
      p.s = 0;
      this.tween(120 + i * 45, 420, (t) => { p.s = t; }, spring);
    });
    this.hero.s = 0;
    this.tween(60, 420, (t) => { this.hero.s = t; }, spring);
    this.run(() => this.sync(board));
  }

  tween(at, dur, fn, ease = out3) {
    const k = calm.matches ? 0.5 : 1;
    this.tweens.push({ at: at * k, dur: Math.max(1, dur * k), fn, ease, on: false });
  }

  cue(at, fn) {
    this.tween(at, 1, (t) => { if (t === 1) fn(); }, linear);
  }

  run(done) {
    this.done = done;
    this.start = performance.now();
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  get busy() {
    return this.tweens.length > 0;
  }

  // Jump to the end of whatever is playing.
  finish() {
    if (!this.tweens.length) return;
    this.tweens = [];
    const done = this.done;
    this.done = null;
    done?.();
  }

  tick(now) {
    this.frame = 0;
    const t = now - this.start;
    let live = false;
    for (const w of this.tweens) {
      if (w.over || t < w.at) {
        if (!w.over) live = true;
        continue;
      }
      const k = Math.min(1, (t - w.at) / w.dur);
      w.fn(k === 1 ? 1 : w.ease(k));
      if (k === 1) w.over = true;
      else live = true;
    }
    this.draw();
    if (live) this.frame = requestAnimationFrame(this.tick);
    else {
      this.tweens = [];
      const done = this.done;
      this.done = null;
      done?.();
    }
  }

  /* Turn an event log into a timeline. */
  playback(ev, after, { onScore, onHearts, done }) {
    this.finish();
    this.preview = null;
    this.focus = null;
    let t = 0;
    let quietAim = false;
    const get = (id) => this.pieces.get(id);
    const nudge = (s, at, d, far, dur = 130) => this.tween(at, dur, (k) => {
      s.dx = DX[d] * far * (k === 1 ? 0 : k);
      s.dy = DY[d] * far * (k === 1 ? 0 : k);
    }, bump);
    const shakeAt = (at, size) => this.tween(at, 200, (k) => { this.shake = k === 1 ? 0 : size * (1 - k) * Math.sin(k * 26); }, linear);

    for (const e of ev) {
      switch (e.e) {
        case 'hero': {
          const from = { x: null, y: null };
          this.tween(t, 60 + e.n * 28, (k) => {
            from.x ??= this.hero.x;
            from.y ??= this.hero.y;
            this.hero.x = mix(from.x, e.x, k);
            this.hero.y = mix(from.y, e.y, k);
          }, inOut);
          this.cue(t, () => play('move'));
          t += 60 + e.n * 28;
          break;
        }
        case 'strike': {
          const p = get(e.id);
          nudge(this.hero, t, e.d, 0.22, 140);
          this.cue(t + 20, () => play('clack', e.force));
          this.tween(t + 20, 160, (k) => { p.flash = k === 1 ? 0 : 1 - k; }, linear);
          t += 40;
          break;
        }
        case 'slide': {
          const s = get(e.id);
          const far = Math.abs(e.x - e.fx) + Math.abs(e.y - e.fy);
          const dur = e.fast ? 40 + far * 26 : 60 + far * 34;
          this.tween(t, dur, (k) => {
            s.x = mix(e.fx, e.x, k);
            s.y = mix(e.fy, e.y, k);
          }, e.fast ? (k) => k * k : (k) => 1 - (1 - k) ** 1.7);
          t += dur;
          break;
        }
        case 'clack': {
          const s = get(e.id);
          nudge(s, t, e.d, 0.14, 110);
          this.spark(t, s, e.d);
          this.cue(t, () => play('clack', 1));
          t += 25;
          break;
        }
        case 'thud':
        case 'bump': {
          const s = get(e.id);
          nudge(s, t, e.d, e.e === 'bump' ? 0.2 : 0.07, 130);
          if (e.e === 'bump') this.spark(t + 40, s, e.d);
          this.cue(t, () => play('bump'));
          if (e.e === 'bump') shakeAt(t + 40, 2);
          t += 70;
          break;
        }
        case 'bounce':
          this.cue(t, () => play('clack', 5));
          this.ring(t, e.x, e.y, 0.5);
          t += 20;
          break;
        case 'hurt': {
          const s = get(e.id);
          this.cue(t, () => { s.hp = e.hp; });
          this.tween(t, 220, (k) => { s.flash = k === 1 ? 0 : 1 - k; }, linear);
          break;
        }
        case 'calm': {
          const s = get(e.id);
          this.cue(t, () => {
            s.intent = null;
            this.threats = this.threats.filter((q) => q.id !== e.id);
          });
          break;
        }
        case 'shield': {
          const s = get(e.id);
          this.cue(t, () => { s.shield = e.on; });
          if (!e.on) this.ring(t, s.x, s.y, 0.7, s);
          break;
        }
        case 'fall': {
          const s = get(e.id);
          this.tween(t, 190, (k) => {
            s.ox ??= s.x;
            s.oy ??= s.y;
            const m = Math.min(1, k * 1.8);
            s.x = mix(s.ox, e.x, m);
            s.y = mix(s.oy, e.y, m);
            s.s = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
          }, linear);
          this.cue(t + 90, () => play('pocket'));
          t += 150;
          break;
        }
        case 'climb': {
          const s = get(e.id);
          t += 60;
          this.cue(t, () => {
            s.x = e.x;
            s.y = e.y;
            s.ox = s.oy = undefined;
            s.intent = null;
            this.threats = this.threats.filter((q) => q.id !== e.id);
          });
          this.tween(t + 2, 260, (k) => { s.s = k; }, spring);
          t += 180;
          break;
        }
        case 'die': {
          const s = get(e.id);
          this.cue(t, () => {
            s.intent = null;
            this.threats = this.threats.filter((q) => q.id !== e.id);
            play('pop', e.chain);
            onScore(e.gain);
          });
          if (!e.pocketed) {
            this.tween(t, 170, (k) => {
              s.s = 1 + k * 0.25;
              s.a = 1 - k;
            });
            this.shards(t, e);
          } else this.cue(t, () => { s.a = 0; });
          this.label(t, e.x, e.y, e.chain > 1 ? `${e.gain} ×${e.chain}` : `${e.gain}`);
          t += 90;
          break;
        }
        case 'boom':
          this.boom(t, e);
          this.cue(t, () => play('boom'));
          shakeAt(t, 5);
          t += 130;
          break;
        case 'spawn': {
          const s = this.sprite(e.piece);
          s.s = 0;
          this.pieces.set(s.id, s);
          this.tween(t, 300, (k) => {
            s.s = k;
            s.x = mix(e.fx, e.piece.x, Math.min(1, k));
            s.y = mix(e.fy, e.piece.y, Math.min(1, k));
          }, spring);
          t += 60;
          break;
        }
        case 'their':
          t += 60;
          if (e.board) this.cue(t, () => this.setThreats(e.board));
          break;
        case 'skip':
          t += 80;
          break;
        case 'fire': {
          const s = get(e.id);
          this.cue(t, () => {
            s.intent = null;
            this.threats = this.threats.filter((q) => q.id !== e.id);
            play('fire');
          });
          if (e.intent.k === 'melee' || e.intent.k === 'sweep') nudge(s, t, e.intent.d, 0.34, 150);
          else if (e.intent.k !== 'charge') this.tween(t, 160, (k) => { s.s = 1 + (k === 1 ? 0 : k * 0.12); }, bump);
          if (e.intent.k === 'ray' || e.intent.k === 'rays') this.shots(t, e);
          else if (e.intent.k !== 'charge' && e.intent.k !== 'summon') this.flashCells(t + 40, e.cells);
          t += e.intent.k === 'charge' ? 40 : 110;
          break;
        }
        case 'heroHurt':
          this.cue(t, () => {
            onHearts(e.hp);
            play('hurt');
          });
          this.tween(t, 420, (k) => { this.hero.flash = k === 1 ? 0 : 1 - k; }, linear);
          shakeAt(t, 7);
          t += 120;
          break;
        case 'second':
        case 'heal':
          this.cue(t, () => onHearts(e.hp));
          this.ring(t, null, null, 0.9, this.hero);
          break;
        case 'block':
          this.ring(t, null, null, 0.8, this.hero);
          this.cue(t, () => play('bump'));
          t += 100;
          break;
        case 'heroSlide': {
          const from = {};
          this.tween(t, 130, (k) => {
            from.x ??= this.hero.x;
            from.y ??= this.hero.y;
            this.hero.x = mix(from.x, e.x, k);
            this.hero.y = mix(from.y, e.y, k);
          });
          t += 110;
          break;
        }
        case 'heroFall': {
          const from = {};
          this.tween(t, 200, (k) => {
            from.x ??= this.hero.x;
            from.y ??= this.hero.y;
            this.hero.x = mix(from.x, e.x, Math.min(1, k * 1.6));
            this.hero.y = mix(from.y, e.y, Math.min(1, k * 1.6));
            this.hero.s = 1 - k * 0.95;
          }, linear);
          this.cue(t + 80, () => play('pocket'));
          t += 230;
          this.cue(t, () => {
            this.hero.x = e.bx;
            this.hero.y = e.by;
          });
          this.tween(t + 2, 260, (k) => { this.hero.s = k; }, spring);
          t += 80;
          break;
        }
        case 'ability':
          if (e.d === undefined) {
            this.ring(t, null, null, 1.6, this.hero);
            this.cue(t, () => play('fire'));
            t += 60;
          }
          break;
        case 'trade': {
          const s = get(e.id);
          this.tween(t, 200, (k) => {
            const arc = Math.sin(Math.PI * Math.min(1, k)) * 0.3;
            this.hero.x = mix(e.hx, e.x, k) + (e.hx === e.x ? arc : 0);
            this.hero.y = mix(e.hy, e.y, k) + (e.hy === e.y ? arc : 0);
            s.x = mix(e.x, e.hx, k) - (e.hx === e.x ? arc : 0);
            s.y = mix(e.y, e.hy, k) - (e.hy === e.y ? arc : 0);
          }, inOut);
          this.cue(t, () => play('move'));
          t += 200;
          break;
        }
        case 'stone':
          this.cue(t, () => {
            this.tiles[e.y * W + e.x] = STONE;
            play('bump');
          });
          this.ring(t, e.x, e.y, 0.7);
          t += 120;
          break;
        case 'hole':
          this.cue(t, () => {
            this.tiles[e.y * W + e.x] = POCKET;
            this.cracks = this.cracks.filter((i) => i !== e.y * W + e.x);
            play('bump');
          });
          t += 40;
          break;
        case 'crack':
          this.cue(t, () => { this.cracks = e.cells.slice(); });
          break;
        case 'walk': {
          const s = get(e.id);
          const from = {};
          this.tween(t, 170, (k) => {
            from.x ??= s.x;
            from.y ??= s.y;
            s.x = mix(from.x, e.x, k);
            s.y = mix(from.y, e.y, k);
          }, inOut);
          quietAim = true;
          break;
        }
        case 'aim':
          quietAim = true;
          break;
        case 'clear':
          this.cue(t, () => play(after.phase === 'won' ? 'win' : 'clear'));
          t += 260;
          break;
        case 'over':
          this.cue(t, () => play('over'));
          this.tween(t, 380, (k) => {
            this.hero.s = 1 - k * 0.6;
            this.hero.a = 1 - k;
          });
          t += 420;
          break;
      }
    }
    if (quietAim) {
      t += 150;
      this.cue(t, () => {
        this.setThreats(after.board);
        this.threatFade = 0;
        for (const p of after.board.pieces) {
          const s = get(p.id);
          if (s) s.intent = p.intent;
        }
      });
      this.tween(t + 2, 130, (k) => { this.threatFade = k; }, linear);
    }
    this.run(done);
  }

  /* Short-lived marks. */
  mark(at, dur, fn) {
    const m = { fn, k: 0 };
    this.tween(at, dur, (k) => {
      if (k > 0 && !m.on) {
        m.on = true;
        this.marks.push(m);
      }
      m.k = k;
      if (k === 1) this.marks = this.marks.filter((q) => q !== m);
    }, linear);
  }

  spark(at, s, d) {
    this.mark(at, 190, (g, k) => {
      const z = this.cell;
      const [x, y] = this.at(s.x + DX[d] * 0.5, s.y + DY[d] * 0.5);
      g.strokeStyle = this.c.ink;
      g.lineWidth = z * 0.045 * (1 - k);
      g.beginPath();
      for (const side of [-1, 1]) {
        for (const lean of [0.35, 1]) {
          const ux = DY[d] * side * lean - DX[d] * (1 - lean * 0.6);
          const uy = DX[d] * side * lean - DY[d] * (1 - lean * 0.6);
          g.moveTo(x + ux * z * (0.14 + k * 0.2), y + uy * z * (0.14 + k * 0.2));
          g.lineTo(x + ux * z * (0.24 + k * 0.28), y + uy * z * (0.24 + k * 0.28));
        }
      }
      g.stroke();
    });
  }

  ring(at, x, y, r, follow) {
    this.mark(at, 260, (g, k) => {
      const [cx, cy] = this.at(follow ? follow.x : x, follow ? follow.y : y);
      g.strokeStyle = follow === this.hero ? this.c.cue : this.c.ink;
      g.globalAlpha = 1 - k;
      g.lineWidth = this.cell * 0.05;
      g.beginPath();
      g.arc(cx, cy, this.cell * mix(0.4, r, out3(k)), 0, TAU);
      g.stroke();
    });
  }

  shards(at, e) {
    const bits = Array.from({ length: 7 }, (_, i) => ({ a: (i / 7) * TAU + (e.id % 5), v: 0.5 + ((i * 37) % 10) / 22, r: 0.05 + ((i * 53) % 10) / 160 }));
    this.mark(at, 340, (g, k) => {
      const [x, y] = this.at(e.x, e.y);
      g.fillStyle = this.c.ink;
      g.globalAlpha = 1 - k;
      const far = out3(k);
      for (const b of bits) {
        g.beginPath();
        g.arc(x + Math.cos(b.a) * b.v * far * this.cell, y + Math.sin(b.a) * b.v * far * this.cell, b.r * this.cell * (1 - k * 0.6), 0, TAU);
        g.fill();
      }
    });
  }

  boom(at, e) {
    this.mark(at, 300, (g, k) => {
      const [x, y] = this.at(e.x, e.y);
      g.fillStyle = this.c.red;
      g.globalAlpha = (1 - k) * 0.75;
      g.beginPath();
      g.arc(x, y, this.cell * (e.r + 0.5) * out3(Math.min(1, k * 1.6)), 0, TAU);
      g.fill();
    });
  }

  shots(at, e) {
    this.mark(at, 190, (g, k) => {
      g.strokeStyle = this.c.red;
      g.globalAlpha = 1 - k;
      g.lineCap = 'round';
      g.lineWidth = this.cell * 0.13 * (1 - k * 0.6);
      const ends = new Map();
      for (const c of e.cells) ends.set(`${Math.sign(c.x - e.x)},${Math.sign(c.y - e.y)}`, c);
      for (const c of ends.values()) {
        const [x0, y0] = this.at(e.x, e.y);
        const [x1, y1] = this.at(c.x, c.y);
        g.beginPath();
        g.moveTo(mix(x0, x1, Math.max(0.12, k * 0.5)), mix(y0, y1, Math.max(0.12, k * 0.5)));
        g.lineTo(x1, y1);
        g.stroke();
      }
    });
  }

  flashCells(at, cells) {
    this.mark(at, 220, (g, k) => {
      g.fillStyle = this.c.red;
      g.globalAlpha = (1 - k) * 0.7;
      const z = this.cell;
      for (const c of cells) {
        const [x, y] = this.at(c.x, c.y);
        this.round(g, x - z * 0.46, y - z * 0.46, z * 0.92, z * 0.92, z * 0.14);
        g.fill();
      }
    });
  }

  label(at, x, y, text) {
    this.mark(at, 720, (g, k) => {
      const [cx, cy] = this.at(x, y);
      g.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      this.text(g, text, cx, Math.max(this.pad + this.cell * 0.25, cy - this.cell * (0.1 + 0.4 * out3(k))), 0.3, this.c.ink);
    });
  }

  text(g, text, x, y, size, color) {
    g.font = `650 ${this.cell * size}px -apple-system, system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = this.cell * 0.09;
    g.strokeStyle = this.c.board;
    g.strokeText(text, x, y);
    g.fillStyle = color;
    g.fillText(text, x, y);
  }

  /* Drawing. */
  at(x, y) {
    return [this.pad + (x + 0.5) * this.cell, this.pad + (y + 0.5) * this.cell];
  }

  round(g, x, y, w, h, r) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
  }

  request() {
    if (!this.frame) this.draw();
  }

  draw() {
    const { g, c } = this;
    if (!c || !this.cell || !this.board) return;
    const z = this.cell;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    if (this.shake) g.translate(this.shake, 0);

    g.fillStyle = c.board;
    this.round(g, 0, 0, this.w, this.h, z * 0.3);
    g.fill();
    g.fillStyle = c.line;
    for (let y = 1; y < H; y++) {
      for (let x = 1; x < W; x++) {
        g.beginPath();
        g.arc(this.pad + x * z, this.pad + y * z, z * 0.028, 0, TAU);
        g.fill();
      }
    }

    this.drawThreats(g);
    this.drawTiles(g);
    this.drawReach(g);

    const pre = this.preview;
    if (pre) this.drawPaths(g, pre);
    for (const s of this.pieces.values()) if (s.a > 0 && s.s > 0.01) this.drawPiece(g, s, pre?.hurt.get(s.id));
    this.drawHero(g, this.hero.x + this.hero.dx, this.hero.y + this.hero.dy, this.hero.s, pre && pre.moved ? 0.28 : this.hero.a);
    if (pre) this.drawOutcome(g, pre);

    for (const m of this.marks) {
      g.save();
      m.fn(g, m.k);
      g.restore();
    }
  }

  drawThreats(g) {
    const z = this.cell;
    const count = new Map();
    const list = this.preview?.threats ?? this.threats;
    for (const t of list) for (const { x, y } of t.cells) {
      const key = y * W + x;
      const was = count.get(key) ?? { summon: true };
      count.set(key, { summon: was.summon && t.k === 'summon', focus: was.focus || t.id === this.focus });
    }
    const dim = this.focus && list.some((t) => t.id === this.focus);
    for (const [key, { summon, focus }] of count) {
      const [x, y] = this.at(key % W, (key / W) | 0);
      g.save();
      g.globalAlpha = this.threatFade * (dim && !focus ? 0.3 : 1);
      this.round(g, x - z * 0.46, y - z * 0.46, z * 0.92, z * 0.92, z * 0.14);
      if (summon) {
        g.strokeStyle = this.c.red;
        g.lineWidth = z * 0.035;
        g.setLineDash([z * 0.1, z * 0.09]);
        g.stroke();
      } else {
        g.fillStyle = this.c.red;
        g.globalAlpha *= 0.2;
        g.fill();
        g.globalAlpha *= 3.2;
        g.clip();
        g.strokeStyle = this.c.red;
        g.lineWidth = z * 0.03;
        g.beginPath();
        for (let i = -2; i <= 2; i++) {
          g.moveTo(x + i * z * 0.23 - z * 0.5, y + z * 0.5);
          g.lineTo(x + i * z * 0.23 + z * 0.5, y - z * 0.5);
        }
        g.stroke();
      }
      g.restore();
    }
  }

  drawTiles(g) {
    const { c } = this;
    const z = this.cell;
    this.tiles.forEach((tile, i) => {
      const [x, y] = this.at(i % W, (i / W) | 0);
      if (tile === POCKET) {
        g.fillStyle = c['pocket-rim'];
        g.beginPath();
        g.arc(x, y, z * 0.43, 0, TAU);
        g.fill();
        g.fillStyle = c.pocket;
        g.beginPath();
        g.arc(x, y, z * 0.37, 0, TAU);
        g.fill();
        g.fillStyle = c['pocket-floor'];
        g.beginPath();
        g.arc(x, y, z * 0.37, 0.16 * Math.PI, 0.84 * Math.PI);
        g.quadraticCurveTo(x, y - z * 0.12, x + z * 0.37 * Math.cos(0.16 * Math.PI), y + z * 0.37 * Math.sin(0.16 * Math.PI));
        g.fill();
      } else if (tile === STONE) {
        g.fillStyle = c.stone;
        this.round(g, x - z * 0.45, y - z * 0.4, z * 0.9, z * 0.86, z * 0.13);
        g.fill();
        g.fillStyle = c['stone-top'];
        this.round(g, x - z * 0.45, y - z * 0.46, z * 0.9, z * 0.8, z * 0.13);
        g.fill();
      } else if (tile === BUMPER) {
        g.fillStyle = c.stone;
        g.beginPath();
        g.arc(x, y, z * 0.42, 0, TAU);
        g.fill();
        g.strokeStyle = c['stone-top'];
        g.lineWidth = z * 0.07;
        g.beginPath();
        g.arc(x, y, z * 0.28, 0, TAU);
        g.stroke();
      }
      if (this.cracks.includes(i)) {
        g.strokeStyle = c.ink;
        g.lineWidth = z * 0.035;
        g.lineJoin = 'round';
        g.beginPath();
        for (const [dx, dy] of [[-0.4, -0.12], [-0.16, 0.02], [-0.04, -0.16], [0.14, 0.04], [0.4, -0.06]]) g.lineTo(x + dx * z, y + dy * z);
        g.moveTo(x - 0.16 * z, y + 0.02 * z);
        g.lineTo(x - 0.24 * z, y + 0.36 * z);
        g.moveTo(x + 0.14 * z, y + 0.04 * z);
        g.lineTo(x + 0.08 * z, y + 0.22 * z);
        g.lineTo(x + 0.22 * z, y + 0.4 * z);
        g.moveTo(x - 0.04 * z, y - 0.16 * z);
        g.lineTo(x + 0.06 * z, y - 0.4 * z);
        g.stroke();
      }
    });
  }

  // Squares the player can pick right now.
  drawReach(g) {
    if (!this.reach || this.preview) return;
    const z = this.cell;
    g.fillStyle = g.strokeStyle = this.c.cue;
    g.lineWidth = z * 0.05;
    for (const { x, y, hit } of this.reach) {
      if (hit) continue;
      const [cx, cy] = this.at(x, y);
      g.beginPath();
      if (this.aiming) {
        g.roundRect(cx - z * 0.46, cy - z * 0.46, z * 0.92, z * 0.92, z * 0.14);
        g.stroke();
      } else {
        g.globalAlpha = 0.45;
        g.arc(cx, cy, z * 0.075, 0, TAU);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  drawPaths(g, pre) {
    const z = this.cell;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    if (pre.moved) {
      const [x0, y0] = this.at(this.hero.x, this.hero.y);
      const [x1, y1] = this.at(pre.hero.x, pre.hero.y);
      g.strokeStyle = this.c.cue;
      g.globalAlpha = 0.35;
      g.lineWidth = z * 0.3;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }
    g.restore();
  }

  drawOutcome(g, pre) {
    const z = this.cell;
    g.save();
    if (pre.stone) {
      const [x, y] = this.at(pre.stone.x, pre.stone.y);
      g.globalAlpha = 0.75;
      g.fillStyle = this.c['stone-top'];
      g.strokeStyle = this.c.cue;
      g.lineWidth = z * 0.06;
      this.round(g, x - z * 0.44, y - z * 0.44, z * 0.88, z * 0.88, z * 0.13);
      g.fill();
      g.globalAlpha = 1;
      g.stroke();
    }
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const p of pre.paths) {
      const [x0, y0] = this.at(p.fx, p.fy);
      const [x1, y1] = this.at(p.x, p.y);
      const len = Math.hypot(x1 - x0, y1 - y0);
      const ux = (x1 - x0) / len;
      const uy = (y1 - y0) / len;
      const sx = x0 + ux * z * (p.first ? 0.4 : 0);
      const sy = y0 + uy * z * (p.first ? 0.4 : 0);
      for (const [color, width] of [[this.c.board, 0.15], [p.forced ? this.c.red : this.c.cue, 0.07]]) {
        g.strokeStyle = color;
        g.lineWidth = z * width;
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(x1, y1);
        const a = z * 0.16;
        g.moveTo(x1 - ux * a - uy * a, y1 - uy * a + ux * a);
        g.lineTo(x1, y1);
        g.lineTo(x1 - ux * a + uy * a, y1 - uy * a - ux * a);
        g.stroke();
      }
    }
    if (pre.moved) this.drawHero(g, pre.hero.x, pre.hero.y, 1, 1);
    for (const s of pre.dead) {
      const [x, y] = this.at(s.x, s.y);
      const a = z * 0.27;
      for (const [color, width] of [[this.c.board, 0.2], [this.c.cue, 0.1]]) {
        g.strokeStyle = color;
        g.lineWidth = z * width;
        g.beginPath();
        g.moveTo(x - a, y - a);
        g.lineTo(x + a, y + a);
        g.moveTo(x + a, y - a);
        g.lineTo(x - a, y + a);
        g.stroke();
      }
    }
    if (pre.change || pre.blocked) {
      const [x, y] = this.at(pre.end.x, pre.end.y);
      const up = pre.end.y > 0 ? -1 : 1;
      this.round(g, x - z * 0.36, y + up * z * 0.72 - z * 0.2, z * 0.72, z * 0.4, z * 0.2);
      g.fillStyle = pre.change < 0 ? this.c.red : this.c.cue;
      g.fill();
      const hx = x + z * 0.13;
      const hy = y + up * z * 0.72;
      g.fillStyle = pre.change < 0 ? '#fff' : this.c['cue-ink'];
      g.beginPath();
      g.moveTo(hx, hy + z * 0.12);
      g.bezierCurveTo(hx - z * 0.24, hy - z * 0.03, hx - z * 0.1, hy - z * 0.2, hx, hy - z * 0.07);
      g.bezierCurveTo(hx + z * 0.1, hy - z * 0.2, hx + z * 0.24, hy - z * 0.03, hx, hy + z * 0.12);
      g.fill();
      g.font = `700 ${z * 0.27}px -apple-system, system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(pre.change ? `${pre.change < 0 ? '−' : '+'}${Math.abs(pre.change)}` : '0', x - z * 0.14, hy + z * 0.01);
    }
    g.restore();
  }

  drawHero(g, x, y, s, a) {
    const z = this.cell;
    const [cx, cy] = this.at(x, y);
    g.save();
    g.globalAlpha = Math.max(0, a);
    g.translate(cx, cy);
    g.scale(s, s);
    g.fillStyle = this.hero.flash > 0.05 ? this.c.red : this.c.cue;
    g.beginPath();
    g.arc(0, 0, z * 0.37, 0, TAU);
    g.fill();
    playerMark(g, this.player, z, this.c['cue-ink']);
    if (this.shell) {
      g.strokeStyle = this.c.cue;
      g.lineWidth = z * 0.04;
      g.beginPath();
      g.arc(0, 0, z * 0.44, 0, TAU);
      g.stroke();
    }
    g.restore();
  }

  drawPiece(g, s, loses = 0) {
    const z = this.cell;
    const [cx, cy] = this.at(s.x + s.dx, s.y + s.dy);
    g.save();
    g.globalAlpha = Math.max(0, s.a);
    g.translate(cx, cy);
    g.scale(s.s, s.s);
    drawShape(g, s.type, z, s.flash > 0.35 ? this.c.red : this.c.ink, this.c['piece-ink']);
    if (s.shield) {
      g.strokeStyle = this.c.shield;
      g.lineWidth = z * 0.055;
      g.beginPath();
      g.arc(0, 0, z * 0.45, 0, TAU);
      g.stroke();
    }
    const i = s.intent;
    if (i) {
      g.globalAlpha = Math.max(0, s.a) * this.threatFade;
      const ds = i.d === undefined ? null : [i.d];
      g.fillStyle = this.c.red;
      if (ds) for (const d of ds) {
        const n = Math.hypot(DX[d], DY[d]);
        const ux = DX[d] / n;
        const uy = DY[d] / n;
        const r = z * 0.53;
        const b = z * 0.4;
        const w = z * 0.13;
        g.beginPath();
        g.moveTo(ux * r, uy * r);
        g.lineTo(ux * b - uy * w, uy * b + ux * w);
        g.lineTo(ux * b + uy * w, uy * b - ux * w);
        g.closePath();
        g.strokeStyle = this.c.board;
        g.lineWidth = z * 0.05;
        g.stroke();
        g.fill();
      } else {
        g.strokeStyle = this.c.red;
        g.lineWidth = z * 0.06;
        g.beginPath();
        g.arc(0, 0, z * 0.45, 0, TAU);
        g.stroke();
      }
      g.globalAlpha = Math.max(0, s.a);
    }
    if (s.max > 1) {
      const gap = Math.min(0.15, 0.8 / s.max) * z;
      const y = z * (i?.d === 2 ? -0.42 : 0.4);
      const wide = gap * (s.max - 1);
      this.round(g, -wide / 2 - z * 0.1, y - z * 0.09, wide + z * 0.2, z * 0.18, z * 0.09);
      g.fillStyle = this.c.board;
      g.fill();
      for (let n = 0; n < s.max; n++) {
        const left = s.hp - loses;
        g.fillStyle = n < left ? this.c.ink : n < s.hp ? this.c.cue : this.c.line;
        g.beginPath();
        g.arc(-wide / 2 + n * gap, y, z * 0.052, 0, TAU);
        g.fill();
      }
    }
    g.restore();
  }
}

export function playerMark(g, player, z, color) {
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = z * 0.07;
  g.lineCap = 'round';
  g.beginPath();
  if (player === 'hook') {
    g.arc(0, z * 0.03, z * 0.12, -0.2, Math.PI);
    g.moveTo(z * 0.12, z * 0.01);
    g.lineTo(z * 0.12, -z * 0.15);
    g.stroke();
  } else if (player === 'swap') {
    g.moveTo(-z * 0.14, -z * 0.07);
    g.lineTo(z * 0.14, -z * 0.07);
    g.moveTo(-z * 0.14, z * 0.07);
    g.lineTo(z * 0.14, z * 0.07);
    g.stroke();
  } else if (player === 'mason') {
    g.roundRect(-z * 0.12, -z * 0.12, z * 0.24, z * 0.24, z * 0.03);
    g.fill();
  } else {
    g.arc(0, 0, z * 0.085, 0, TAU);
    g.fill();
  }
}

export function drawShape(g, type, z, ink, paper) {
  const circle = (x, y, r) => {
    g.beginPath();
    g.arc(x * z, y * z, r * z, 0, TAU);
    g.fill();
  };
  const box = (x, y, w, h, r) => {
    g.beginPath();
    g.roundRect(x * z, y * z, w * z, h * z, r * z);
    g.fill();
  };
  const poly = (...pts) => {
    g.beginPath();
    for (const [x, y] of pts) g.lineTo(x * z, y * z);
    g.closePath();
    g.lineJoin = 'round';
    g.lineWidth = z * 0.07;
    g.stroke();
    g.fill();
  };
  g.fillStyle = g.strokeStyle = ink;
  switch (type) {
    case 'peg':
      circle(0, 0, 0.26);
      break;
    case 'bow':
      poly([0, -0.27], [0.27, 0.2], [-0.27, 0.2]);
      g.fillStyle = paper;
      circle(0, 0.05, 0.075);
      break;
    case 'keg':
      circle(0, 0, 0.33);
      g.strokeStyle = paper;
      g.lineWidth = z * 0.06;
      g.beginPath();
      g.moveTo(-0.13 * z, -0.13 * z);
      g.lineTo(0.13 * z, 0.13 * z);
      g.moveTo(0.13 * z, -0.13 * z);
      g.lineTo(-0.13 * z, 0.13 * z);
      g.stroke();
      break;
    case 'slab':
      box(-0.37, -0.32, 0.74, 0.64, 0.07);
      g.fillStyle = paper;
      box(-0.2, -0.05, 0.4, 0.07, 0.03);
      break;
    case 'ram':
      poly([0, -0.31], [0.29, -0.02], [0.2, 0.27], [-0.2, 0.27], [-0.29, -0.02]);
      g.strokeStyle = paper;
      g.lineWidth = z * 0.065;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-0.13 * z, 0.06 * z);
      g.lineTo(0, -0.07 * z);
      g.lineTo(0.13 * z, 0.06 * z);
      g.stroke();
      break;
    case 'warden':
      poly([-0.25, -0.27], [0.25, -0.27], [0.25, 0.04], [0, 0.31], [-0.25, 0.04]);
      g.fillStyle = paper;
      box(-0.03, -0.17, 0.06, 0.3, 0.03);
      box(-0.13, -0.09, 0.26, 0.06, 0.03);
      break;
    case 'lob':
      g.beginPath();
      g.arc(0, 0.1 * z, 0.33 * z, Math.PI, TAU);
      g.roundRect(-0.33 * z, 0.08 * z, 0.66 * z, 0.17 * z, [0, 0, 0.05 * z, 0.05 * z]);
      g.fill();
      g.fillStyle = paper;
      circle(0, -0.02, 0.09);
      break;
    case 'twin':
      circle(-0.13, 0.06, 0.24);
      circle(0.13, -0.06, 0.24);
      g.strokeStyle = paper;
      g.lineWidth = z * 0.05;
      g.beginPath();
      g.moveTo(-0.1 * z, -0.22 * z);
      g.lineTo(0.1 * z, 0.22 * z);
      g.stroke();
      break;
    case 'bull':
      poly([-0.42, -0.4], [-0.24, -0.25], [0.24, -0.25], [0.42, -0.4], [0.37, 0.05], [0.2, 0.32], [-0.2, 0.32], [-0.37, 0.05]);
      g.fillStyle = paper;
      circle(-0.14, 0.02, 0.055);
      circle(0.14, 0.02, 0.055);
      break;
    case 'mill':
      g.beginPath();
      g.roundRect(-0.13 * z, -0.42 * z, 0.26 * z, 0.84 * z, 0.08 * z);
      g.roundRect(-0.42 * z, -0.13 * z, 0.84 * z, 0.26 * z, 0.08 * z);
      g.fill();
      circle(0, 0, 0.27);
      g.fillStyle = paper;
      circle(0, 0, 0.1);
      break;
    case 'king':
      poly([-0.38, -0.24], [-0.18, -0.04], [0, -0.36], [0.18, -0.04], [0.38, -0.24], [0.31, 0.29], [-0.31, 0.29]);
      g.fillStyle = paper;
      box(-0.22, 0.1, 0.44, 0.07, 0.03);
      break;
  }
}

// A still board, for choosing the next floor.
export function thumbnail(canvas, board, colors, cell, player) {
  const v = new View(canvas);
  v.c = colors;
  v.player = player;
  v.resize(cell);
  v.sync(board);
}
