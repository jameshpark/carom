export const W = 7;
export const H = 8;
export const FLOORS = 12;

export const FLOOR = 0;
export const STONE = 1;
export const POCKET = 2;
export const BUMPER = 3;

// 0-3 are up, right, down, left. 4-7 are the diagonals.
export const DX = [0, 1, 0, -1, 1, 1, -1, -1];
export const DY = [-1, 0, 1, 0, -1, 1, 1, -1];

export const PIECES = {
  peg: { name: 'Peg', hp: 1, weight: 0, points: 10, text: 'Hits the square in front of it.' },
  bow: { name: 'Bow', hp: 1, weight: 0, points: 15, text: 'Shoots in a line. The first thing in the way gets hit.' },
  keg: { name: 'Keg', hp: 1, weight: 0, points: 15, text: 'Explodes next to you, or whenever it breaks.' },
  slab: { name: 'Slab', hp: 2, weight: 1, points: 20, text: 'Heavy. Pushes move it 1 less. Hits three squares wide.' },
  ram: { name: 'Ram', hp: 2, weight: 0, points: 25, text: 'Charges until it hits something. Walls hurt it.' },
  warden: { name: 'Warden', hp: 1, weight: 0, points: 20, text: 'Never attacks. Shields a nearby piece every turn.' },
  lob: { name: 'Lob', hp: 1, weight: 0, points: 20, text: 'Drops a shot on your square and the four around it.' },
  twin: { name: 'Twin', hp: 2, weight: 0, points: 25, text: 'Splits into two Pegs unless you pocket it.' },
  bull: { name: 'The Bull', hp: 5, weight: 1, points: 150, boss: true, text: 'Charges in a line, stomps up close. Make it hit walls.' },
  mill: { name: 'The Mill', hp: 5, weight: 1, points: 150, boss: true, text: 'Fires four ways, straight then diagonal.' },
  king: { name: 'The King', hp: 7, weight: 1, points: 300, boss: true, text: 'Calls in pieces, fires in lines, slams up close.' },
};

export const PLAYERS = {
  cue: { name: 'Cue', ability: 'Pulse', cooldown: 4, free: false, aimed: false, text: 'Pushes everything next to you 2 squares.', master: 'Pulse also reaches diagonals and pushes 1 further.' },
  hook: { name: 'Hook', ability: 'Pull', cooldown: 3, free: true, aimed: true, text: 'Drags the first piece in a line to you. Doesn’t use your turn.', master: 'Pull also deals 1 damage.', unlock: 'Clear floor 4' },
  swap: { name: 'Switch', ability: 'Trade', cooldown: 3, free: false, aimed: true, text: 'Trades places with the first piece in a line.', master: 'Trade also deals 1 damage.', unlock: 'Beat a floor 6 boss' },
  mason: { name: 'Mason', ability: 'Wall', cooldown: 3, free: true, aimed: true, text: 'Puts a stone next to you. Doesn’t use your turn.', master: 'New stones push what’s around them 2 squares.', unlock: 'Win a run' },
};

export const RELICS = {
  stride: { name: 'Long Stride', text: 'Reach 1 square further.' },
  heavy: { name: 'Heavy Hand', text: 'Hits push 1 further.' },
  nails: { name: 'Nailed Rails', text: 'Walls and stones deal 1 more damage.' },
  spare: { name: 'Spare Heart', text: '1 more heart, and heal 1.' },
  shell: { name: 'Shell', text: 'Blocks the first damage on every floor.' },
  burrs: { name: 'Burrs', text: 'Pieces that hurt you take 1 damage.' },
  coil: { name: 'Coil', text: 'After waiting, your next hit pushes 2 further and deals 1 damage.' },
  hands: { name: 'Quick Hands', text: 'Your ability is ready 1 turn sooner.' },
  coat: { name: 'Blast Coat', text: 'Explosions can’t hurt you.' },
  opening: { name: 'Opening Break', text: 'Your first hit on every floor deals 2 damage.' },
  cross: { name: 'Crossfire', text: 'Attacks deal 1 more damage to other pieces.' },
  deep: { name: 'Deep Pockets', text: 'Pocketing a piece readies your ability.' },
  harvest: { name: 'Harvest', text: 'Heal 1 for every 12 pieces destroyed.' },
  last: { name: 'Last Stand', text: 'On your last heart, reach 1 further and push 2 further.' },
  rhythm: { name: 'Rhythm', text: 'Each hit in a row pushes 1 further, up to 3.' },
  brass: { name: 'Brass Tip', text: 'Hits from 3 or more squares away deal 1 damage.' },
  soft: { name: 'Clean Sheet', text: 'Clear a floor unhurt to heal 1.' },
  inch: { name: 'Short Jab', text: 'Hits from right next to a piece push 2 further.' },
  head: { name: 'Head Start', text: 'Pieces sit out the first 2 turns of every floor.' },
  bank: { name: 'Bank Shot', rare: true, text: 'Pushed pieces bounce off walls and keep going.' },
  cradle: { name: 'Cradle', rare: true, text: 'Collisions pass on the full push, not what’s left.' },
  encore: { name: 'Encore', rare: true, text: 'Destroy 2 or more in one move to go again.' },
  stagger: { name: 'Stagger', rare: true, text: 'Damaged pieces lose their attack.' },
  shrapnel: { name: 'Shrapnel', rare: true, text: 'Pieces that break push their neighbors 1 square.' },
  fifth: { name: 'Fifth Beat', rare: true, text: 'Pieces skip every fifth turn.' },
  glass: { name: 'Glass Cue', rare: true, text: 'Collisions deal 1 more damage. Lose 1 heart for good.' },
  powder: { name: 'Powder', rare: true, text: 'Every third piece destroyed explodes, unless it’s pocketed.' },
  second: { name: 'Second Wind', rare: true, text: 'Survive once with 2 hearts, then it’s spent.' },
  master: { name: 'Masterwork', rare: true, text: '' },
};

export const STAKES = [
  { text: 'The standard game' },
  { text: 'The floor cracks 3 turns sooner' },
  { text: 'More pieces on every floor' },
  { text: 'Bosses have 2 more health' },
  { text: 'Start with 1 less heart' },
  { text: 'Drafts offer 1 less relic' },
  { text: 'Tougher pieces show up earlier' },
];

export const FEATS = {
  triple: { name: 'Three in One', text: 'Destroy 3 pieces in one move', relic: 'shrapnel' },
  five: { name: 'Clean Break', text: 'Destroy 5 pieces in one move' },
  pockets: { name: 'Shark', text: 'Pocket 3 pieces on one floor', relic: 'coil' },
  friendly: { name: 'Bad Company', text: 'Trick pieces into destroying 10 of their own', relic: 'burrs' },
  clean: { name: 'Untouched', text: 'Clear 3 floors in a row unhurt', relic: 'glass' },
  fast: { name: 'Quick Work', text: 'Clear floor 3 or later in 4 turns', relic: 'powder' },
  boss: { name: 'Halfway', text: 'Beat a floor 6 boss', relic: 'master' },
  edge: { name: 'On the Edge', text: 'Beat a boss with 1 heart left', relic: 'last' },
  win: { name: 'Table Cleared', text: 'Win a run', relic: 'fifth' },
  all: { name: 'Full Set', text: 'Win with all four players' },
  deep: { name: 'Night Owl', text: 'Reach floor 18 in Endless' },
  stakes: { name: 'High Roller', text: 'Win at stakes 6' },
};
