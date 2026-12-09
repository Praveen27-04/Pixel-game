// level.js: the level, drawn as text, and the functions that read it: Leap Lab's level (Task 6) with coins and
// spikes added. Each character is one tile, a square of 32 x 32 pixels:
//   .  empty   #  ground (solid)   =  a platform (solid)   P  the start   F  the flag   C  a coin   ^  spikes
// The level must be 14 rows high (the height of the screen), with every row the same length. Coins and spikes
// are not solid: the player passes into them, and takes the coin or gets hurt. You can paste your own level
// from Task 6 here and add C and ^ to it.

export const TILE = 32;
export const ROWS = 14;
const ALLOWED = '.#=PFC^';

export const LEVEL = `
..........................................................................................
..........................................................................................
..........................................................................................
..........................................................................................
..........................................................................................
........................................................................CCC...............
........................................................................===...............
.....................................................................C....................
...........................CCC......########...C.....C..............===...................
............C.......C...............########........##......C....C...........CC.......F...
...........C.C......##.....===......########...##...##..........===.................####..
..P..^^..........#####................C.C.C....##...##.................^^.........^.####..
###########...###########.......##########################....##############....##########
###########...###########.......##########################....##############....##########
`;

// Reads a level into rows of characters, with the size, the start, the flag, the coins and the spikes as boxes
// in pixels. A coin is a 16 x 16 box in the middle of its tile; spikes fill the lower half of theirs.
export function parseLevel(text) {
  const tiles = text.split('\n').map((row) => row.trim()).filter((row) => row.length > 0);
  const level = {
    tiles, cols: tiles[0].length, rows: tiles.length,
    width: tiles[0].length * TILE, height: tiles.length * TILE, start: null, flag: null, coins: [], spikes: [],
  };
  tiles.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === 'P') level.start = { x: c * TILE + 5, y: (r + 1) * TILE - 30 };
    if (ch === 'F') level.flag = { x: c * TILE + 6, y: (r - 2) * TILE, w: 20, h: 3 * TILE };   // the pole
    if (ch === 'C') level.coins.push({ x: c * TILE + 8, y: r * TILE + 8, w: 16, h: 16 });
    if (ch === '^') level.spikes.push({ x: c * TILE + 4, y: r * TILE + 16, w: 24, h: 16 });
  }));
  return level;
}

// Is the tile at column c, row r solid? Beyond the left and right ends there is a wall; above the top is
// open sky, and below the bottom is a long fall.
export function solidAt(level, c, r) {
  if (c < 0 || c >= level.cols) return true;
  if (r < 0 || r >= level.rows) return false;
  return level.tiles[r][c] === '#' || level.tiles[r][c] === '=';
}

// The solid tiles around a box, as boxes. A step moves the player much less than one tile, so the tiles
// next to it are the only ones it can touch.
export function solidsNear(level, box) {
  const solids = [];
  const c0 = Math.floor(box.x / TILE) - 1;
  const c1 = Math.floor((box.x + box.w) / TILE) + 1;
  const r0 = Math.floor(box.y / TILE) - 1;
  const r1 = Math.floor((box.y + box.h) / TILE) + 1;
  for (let r = r0; r <= r1; r += 1) {
    for (let c = c0; c <= c1; c += 1) {
      if (solidAt(level, c, r)) solids.push({ x: c * TILE, y: r * TILE, w: TILE, h: TILE });
    }
  }
  return solids;
}

// Mistakes that stop a level from loading: the game shows them instead of starting.
export function levelProblems(text) {
  const tiles = text.split('\n').map((row) => row.trim()).filter((row) => row.length > 0);
  const problems = [];
  if (tiles.length !== ROWS) problems.push(`The level must be ${ROWS} rows high: it has ${tiles.length}.`);
  if (tiles.length === 0) return problems;
  tiles.forEach((row, r) => {
    if (row.length !== tiles[0].length) {
      problems.push(`Row ${r + 1} has ${row.length} characters, but row 1 has ${tiles[0].length}.`);
    }
    const odd = [...row].find((ch) => !ALLOWED.includes(ch));
    if (odd) problems.push(`Row ${r + 1} uses "${odd}": only . # = P F C and ^ can be used.`);
  });
  for (const [ch, name] of [['P', 'start'], ['F', 'flag']]) {
    const places = [];
    tiles.forEach((row, r) => [...row].forEach((x, c) => { if (x === ch) places.push([r, c]); }));
    if (places.length !== 1) {
      problems.push(`The level needs exactly one ${ch} (the ${name}): it has ${places.length}.`);
    } else {
      const [r, c] = places[0];
      const below = r + 1 < tiles.length ? tiles[r + 1][c] : '.';
      if (below !== '#' && below !== '=') problems.push(`The ${ch} needs ground right under it (a # or =).`);
    }
  }
  return problems;
}
