import { newRun } from '../site/js/engine.js';
import { play } from './bot.js';

const [level = 'good', n = '40', player = 'cue', stake = '0', mode = 'run'] = process.argv.slice(2);
const floors = {};
const hurt = {};
let wins = 0;
let turns = 0;
let score = 0;
const lived = {};
for (let i = 0; i < +n; i++) {
  const out = play(newRun({ mode, seed: 'b' + i, player, stake: +stake }), level, (before, a, { ev, lost }) => {
    lived[before.floor] = (lived[before.floor] ?? 0) + 1;
    if (lost > 0) {
      hurt[before.floor] = (hurt[before.floor] ?? 0) + lost;
    }
  });
  if (out.run.phase === 'won') wins++;
  else floors[out.run.floor] = (floors[out.run.floor] ?? 0) + 1;
  turns += out.turns;
  score += out.run.score;
}
const per = (o) => Object.entries(o).map(([k, v]) => `${k}:${(v / n).toFixed(2)}`).join(' ');
console.log(`${level} ${player} stakes ${stake}: ${wins}/${n} won, ${(turns / n).toFixed(0)} turns, score ${(score / n).toFixed(0)}`);
console.log('  died on ', JSON.stringify(floors));
console.log('  hearts lost per floor ', per(hurt));
console.log('  turns per floor ', per(lived));
