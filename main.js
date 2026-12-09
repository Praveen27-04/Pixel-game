// main.js: the page. It runs the game loop, reads the keys, takes coins, hurts on spikes, plays the sounds
// and shows the best scores. The physics is the finished one from Leap Lab (physics.js); the level is in
// level.js, the drawing in draw.js, the scores in scores.js and the sounds in audio.js. TODO 8 is here.
import { NEVER, STEP, cameraTarget, newPlayer, overlaps, updatePlayer } from './physics.js';
import { LEVEL, TILE, levelProblems, parseLevel, solidsNear } from './level.js';
import { VIEW_W, drawScene, fitCanvas } from './draw.js';
import { COIN_POINTS, addScore, cleanName, loadBoard, qualifies, saveBoard, scoreFor } from './scores.js';
import { createSoundManager } from './audio.js';

const $ = (selector) => document.querySelector(selector);

const KEYS = {
  ArrowLeft: 'left', a: 'left', A: 'left',
  ArrowRight: 'right', d: 'right', D: 'right',
  ' ': 'jump', ArrowUp: 'jump', w: 'jump', W: 'jump',
};
const HEARTS = 3;               // hearts at the start: spikes and pits each take one
const BLINK_STEPS = 120;        // after a hurt, one second (120 steps) in which spikes do no harm
const SAFE_GAP = 24;            // a place to come back to after a hurt must be this far from spikes
const NAME_KEY = 'coin-run-name';

const ctx = fitCanvas($('#view'));
const problems = levelProblems(LEVEL);
const level = problems.length === 0 ? parseLevel(LEVEL) : null;
const held = { left: false, right: false, jump: false };
const storage = openStorage();

let shownTodo = Infinity;       // the earliest TODO the page has met (see showProblem)
let sounds = null;              // the sound manager from audio.js, made in start()
let board = [];                 // the best scores, read in start()
let jumpPressed = false;        // jump went down since the last step: it counts for one step only
let player = null;              // the player now, and one step ago (the drawing glides between them)
let before = null;
let safe = null;                // where the player last stood on the ground, away from spikes
let state = 'ready';            // 'ready', 'playing', 'paused', 'won' or 'over'
let stored = 0;                 // seconds saved up towards the next step
let lastTime = null;
let steps = 0;                  // physics steps since the start: steps * STEP is the time played
let hearts = HEARTS;
let coins = 0;
let taken = [];                 // taken[i] is true once coin i of level.coins is collected
let blinking = 0;               // steps of blinking left after a hurt
let cameraX = 0;
let boxes = new URLSearchParams(window.location.search).has('boxes');
let result = null;              // the run that just ended: { coins, hearts, seconds, finished, score }

// In the browser's console, type coinRun.board to see the best scores, or coinRun.player to see the player.
// After changing the saved scores by hand (localStorage.setItem('coin-run-scores', '...')), coinRun.reload()
// reads them again, so you can see what loadBoard does with them.
window.coinRun = {
  get player() { return player; },
  get level() { return level; },
  get state() { return state; },
  get board() { return board; },
  reload() {
    board = attempt(() => loadBoard(storage), []);
    return board;
  },
};

// ---------------------------------------------------------------- starting and ending a run
function reset() {
  player = newPlayer(level.start.x, level.start.y);
  before = player;
  safe = { x: player.x, y: player.y };
  state = 'ready';
  stored = 0;
  steps = 0;
  hearts = HEARTS;
  coins = 0;
  taken = level.coins.map(() => false);
  blinking = 0;
  cameraX = 0;
  jumpPressed = false;
  releaseAll();
  closePanel();
  $('.stage').classList.remove('hit', 'won');
  showHud();
  overlay('Collect coins, jump over spikes and reach the flag. Press an arrow key to start, or L for the '
    + 'best scores.');
}

function play() {
  state = 'playing';
  overlay('');
}

function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    overlay('Paused. Press P to go on.');
  } else if (state === 'paused') {
    play();
  }
}

function hurt() {
  hearts -= 1;
  sound('hurt');
  replay($('.stage'), 'hit');
  if (hearts <= 0) {
    endRun(false);
    return;
  }
  player = newPlayer(safe.x, safe.y);
  before = player;
  blinking = BLINK_STEPS;
}

function endRun(finished) {
  state = finished ? 'won' : 'over';
  sound(finished ? 'win' : 'gameover');
  if (finished) replay($('.stage'), 'won');
  const run = { coins, hearts: Math.max(hearts, 0), seconds: Math.round(steps * STEP * 10) / 10, finished };
  result = { ...run, score: attempt(() => scoreFor(run), null) };        // TODO 1 in scores.js
  showHud();
  openResult();
}

// ---------------------------------------------------------------- the game loop (as in Leap Lab)
function frame(now) {
  const elapsed = lastTime === null ? 0 : Math.min((now - lastTime) / 1000, 0.25);
  lastTime = now;
  if (state === 'playing') {
    stored += elapsed;
    while (state === 'playing' && stored >= STEP) {
      stored -= STEP;
      tick();
    }
    const target = cameraTarget(player, VIEW_W, level.width);
    cameraX += (target - cameraX) * (1 - Math.exp(-10 * elapsed));
  }
  const alpha = state === 'playing' ? stored / STEP : 1;
  const solids = boxes ? solidsNear(level, player) : [];
  const left = level.coins.filter((coin, i) => !taken[i]);
  drawScene(ctx, { level, player, before, alpha, cameraX, time: now, boxes, solids, coins: left,
    blink: blinking > 0 });
  showHud();
  requestAnimationFrame(safeFrame);
}

// One step: the physics, then the jump sound, coins, pits, spikes and the flag.
function tick() {
  before = player;
  const input = { left: held.left, right: held.right, jump: held.jump, jumpPressed };
  jumpPressed = false;
  player = updatePlayer(player, input, solidsNear(level, player));
  steps += 1;
  if (player.sinceJump === NEVER) sound('jump');  // only a jump in this step leaves sinceJump exactly NEVER
  takeCoins();
  if (blinking > 0) blinking -= 1;
  if (player.y > level.height + 2 * TILE) {
    hurt();
  } else if (blinking === 0 && level.spikes.some((s) => overlaps(player, s))) {
    hurt();
  } else {
    if (player.onGround && !nearSpikes(player)) safe = { x: player.x, y: player.y };
    if (overlaps(player, level.flag)) endRun(true);
  }
}

function takeCoins() {
  level.coins.forEach((coin, i) => {
    if (taken[i] || !overlaps(player, coin)) return;
    taken[i] = true;
    coins += 1;
    sound('coin');
    replay($('#score'), 'bump');
  });
}

function nearSpikes(p) {
  const wide = { x: p.x - SAFE_GAP, y: p.y, w: p.w + 2 * SAFE_GAP, h: p.h };
  return level.spikes.some((s) => overlaps(wide, s));
}

// ---------------------------------------------------------------- the score panel
// At the end of a run: the result, then either a box for the name (when the score makes the top 5) or the
// table as it is.
function openResult() {
  const title = result.finished ? 'You reached the flag' : 'Game over';
  let text = `${result.coins} of ${level.coins.length} coins`;
  if (result.finished) {
    text += `, ${result.hearts} ${result.hearts === 1 ? 'heart' : 'hearts'} left, ${result.seconds} seconds`;
  }
  openPanel(title, result.score === null ? `${text}.` : `Score ${result.score}: ${text}.`);
  const makesIt = result.score !== null && attempt(() => qualifies(board, result.score), false);   // TODO 4
  $('#name-form').hidden = !makesIt;
  if (makesIt) {
    $('#name').value = readSetting(NAME_KEY) || '';
    $('#name').focus();
    note('A place on the table: type your name and press Save.');
  } else if (result.score !== null && result.score > 0 && board.length > 0) {
    note(`Not in the top 5 this time: the table starts at ${board[board.length - 1].score}.`);
  }
  attempt(() => showBoard(board, -1), null);
}

function saveName(event) {
  event.preventDefault();
  const name = attempt(() => cleanName($('#name').value), null);                     // TODO 2
  if (name === null) return;
  const entry = { name, score: result.score, coins: result.coins, seconds: result.seconds,
    finished: result.finished };
  const next = attempt(() => addScore(board, entry), null);                            // TODO 3
  if (next === null) return;
  board = next;
  saveSetting(NAME_KEY, name);
  $('#name-form').hidden = true;
  note(saveBoard(storage, board) ? 'Saved. Your row is the one in colour.'
    : 'This browser does not let the page keep scores, so the table lasts until the page closes.');
  attempt(() => showBoard(board, board.indexOf(entry)), null);                        // TODO 8
  $('#again').focus();
}

function openScores() {
  if (state === 'playing') togglePause();
  openPanel('Best scores', 'The 5 best runs on this browser.');
  $('#name-form').hidden = true;
  attempt(() => showBoard(board, -1), null);
}

function openPanel(title, text) {
  $('#panel-title').textContent = title;
  $('#panel-text').textContent = text;
  note('');
  if (!$('#panel').open) $('#panel').showModal();
}

function closePanel() {
  if ($('#panel').open) $('#panel').close();
}

function note(text) {
  $('#panel-note').textContent = text;
}

// TODO 8: show the board in the table of the score panel. Empty #board-rows first, then add one row (tr) for
// each entry, with five cells (td): the place (1 to 5), the name, the score, the coins, and the time with one
// decimal and an s, like 47.8 s. Put the text in with textContent, never innerHTML: names are typed by
// players, and textContent shows a name such as <b>Max</b> as it is instead of running it as HTML. Give the
// row of board[highlight] the class 'mine' (highlight is -1 when no row is new). An empty board gets one row
// with one cell, its colSpan 5 and its class 'empty', saying 'No scores yet. Reach the flag to set one.'
// tbody.insertRow() adds a row and gives it back; row.insertCell() does the same for a cell.
function showBoard(rows, highlight) {
  const body = $('#board-rows');
  body.replaceChildren();
  if (!rows.length) {
    const row = body.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 5;
    cell.className = 'empty';
    cell.textContent = 'No scores yet. Reach the flag to set one.';
    return;
  }
  rows.forEach((entry, index) => {
    const row = body.insertRow();
    if (index === highlight) row.className = 'mine';
    const values = [index + 1, entry.name, entry.score, entry.coins, `${Number(entry.seconds).toFixed(1)} s`];
    for (const value of values) row.insertCell().textContent = String(value);
  });
}

// ---------------------------------------------------------------- input
function press(action, fresh) {
  if (state === 'won' || state === 'over') return;
  held[action] = true;
  if (action === 'jump' && fresh) jumpPressed = true;
  if (state !== 'playing') play();
}

function releaseAll() {
  held.left = false;
  held.right = false;
  held.jump = false;
}

function onKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest && event.target.closest('input')) return;  // typing a name, not playing
  attempt(() => sounds && sounds.unlock(), null);  // browsers allow sound only after a key or a click
  const key = event.key.toLowerCase();
  if ($('#panel').open) {
    if (key === 'r') reset();
    return;
  }
  const action = KEYS[event.key];
  if (action) {
    event.preventDefault();                   // arrow keys and Space would scroll the page
    press(action, !event.repeat);
  } else if (key === 'p' || key === 'escape') {
    togglePause();
  } else if (key === 'r') {
    reset();
  } else if (key === 'b') {
    boxes = !boxes;
  } else if (key === 'm') {
    toggleSound();
  } else if (key === 'l') {
    openScores();
  }
}

function toggleSound() {
  if (!sounds) return;
  attempt(() => sounds.toggleMute(), null);
  showSoundButton();
}

function showSoundButton() {
  const on = Boolean(sounds) && !sounds.muted;
  $('#sound').textContent = on ? 'Sound on' : 'Sound off';
  $('#sound').setAttribute('aria-pressed', String(on));
}

// ---------------------------------------------------------------- the page around the game
function showHud() {
  $('#score').textContent = state === 'won' || state === 'over' ? (result.score ?? coins * COIN_POINTS)
    : coins * COIN_POINTS;
  $('#coins').textContent = `${coins} / ${level.coins.length}`;
  $('#hearts').textContent = '\u2665'.repeat(Math.max(hearts, 0)) || '-';
  $('#time').textContent = (steps * STEP).toFixed(1);
}

function overlay(text) {
  $('#overlay').hidden = text === '';
  $('#overlay-text').textContent = text;
}

function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function sound(name) {
  if (sounds) attempt(() => sounds.play(name), 0);
}

// localStorage, or a stand-in that forgets on reload when the browser blocks it.
function openStorage() {
  try {
    window.localStorage.getItem(NAME_KEY);
    return window.localStorage;
  } catch {
    const data = new Map();
    return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
  }
}

function readSetting(key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function saveSetting(key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    // nothing to do: the name is only a help for next time
  }
}

// A TODO that is not written yet: say so on the page, and keep the game going. The note shows the earliest
// TODO the page has met.
function showProblem(err) {
  const box = $('#todo-note');
  const todo = /^TODO (\d+)/.exec(err.message);
  if (todo) {
    const n = Number(todo[1]);
    if (n > shownTodo) return;
    shownTodo = n;
    let where = ' (in audio.js)';
    if (err.message.includes('main.js')) where = '';
    else if (n <= 5) where = ' (in scores.js)';
    box.textContent = `${err.message}${where}. Write it, save, and reload the page. node check.mjs shows what `
      + 'it must do.';
  } else {
    box.textContent = `Something went wrong: ${err.message}. Press F12 and open the Console to see where.`;
  }
  box.hidden = false;
}

function attempt(action, fallback) {
  try {
    return action();
  } catch (err) {
    showProblem(err);
    return fallback;
  }
}

const safeFrame = (now) => attempt(() => frame(now), null);

// ---------------------------------------------------------------- wiring
function start() {
  if (!level) {
    overlay(`The level in level.js does not load: ${problems.join(' ')}`);
    return;
  }
  sounds = attempt(() => createSoundManager(() => new AudioContext(), storage), null);   // TODO 7
  board = attempt(() => loadBoard(storage), []);                                         // TODO 5
  reset();
  showSoundButton();
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', (event) => {
    const action = KEYS[event.key];
    if (action) held[action] = false;
  });
  document.addEventListener('pointerdown', () => attempt(() => sounds && sounds.unlock(), null));
  for (const button of document.querySelectorAll('.touch button')) {
    const action = button.dataset.action;
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      press(action, true);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) {
      button.addEventListener(type, () => { held[action] = false; });
    }
  }
  $('#name-form').addEventListener('submit', saveName);
  $('#again').addEventListener('click', reset);
  $('#close').addEventListener('click', closePanel);
  $('#panel').addEventListener('close', () => {
    if (state === 'won' || state === 'over') overlay('Press R to play again, or L for the best scores.');
  });
  $('#scores').addEventListener('click', openScores);
  $('#sound').addEventListener('click', toggleSound);
  $('#restart').addEventListener('click', reset);
  window.addEventListener('blur', () => {
    releaseAll();
    if (state === 'playing') togglePause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') togglePause();
  });
  requestAnimationFrame(safeFrame);
}

start();
