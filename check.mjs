// check.mjs: checks your code the way a reviewer would.
//
// Run it in this folder:
//
//     node check.mjs
//
// Each line says PASS or FAIL, and a FAIL line says what came back instead. It loads your files fresh
// every time, so just run it again after a change. The checks call your functions with values of their
// own and never touch the page, so they run without a browser. You do not need to change this file.

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const SECONDS = 5;                                // the most time one check may take
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- what the checks use
const CHECKS = [];

function check(name, fn) {
  CHECKS.push({ name, fn });
}

class Failed extends Error {}

function fail(message) {
  throw new Failed(message);
}

function show(value) {
  const text = inspect(value, { depth: 5, breakLength: Infinity, maxArrayLength: 40, maxStringLength: 200 });
  return text.length > 400 ? `${text.slice(0, 400)} (and more)` : text;
}

// expect(actual, wanted): the same value, compared all the way down (arrays and objects too).
function expect(actual, wanted, what = '') {
  if (!isDeepStrictEqual(actual, wanted)) {
    fail(`${what ? `${what}: ` : ''}got ${show(actual)}, expected ${show(wanted)}`);
  }
}

// ok(test, message): fail with the message when the test is false.
function ok(test, message) {
  if (!test) fail(message);
}

// near(actual, wanted): numbers equal to within a small tolerance (for sums of decimals).
function near(actual, wanted, what = '', tolerance = 1e-6) {
  if (typeof actual !== 'number' || !(Math.abs(actual - wanted) <= tolerance)) {
    fail(`${what ? `${what}: ` : ''}got ${show(actual)}, expected ${wanted}`);
  }
}

// throws(fn, what): the call must throw an Error; gives back its message.
function throws(fn, what) {
  try {
    fn();
  } catch (err) {
    if (err instanceof Failed || isTodo(err)) throw err;
    return String(err && err.message);
  }
  return fail(`${what}: expected an error, but it gave an answer instead`);
}

// randomFrom(0.5, 0.1): a stand-in for Math.random that gives these numbers in turn, then again.
function randomFrom(...values) {
  let i = 0;
  const random = () => {
    random.calls += 1;
    const v = values[i % values.length];
    i += 1;
    return v;
  };
  random.calls = 0;
  return random;
}

// fakeStorage(): a stand-in for localStorage. Like the real one, it keeps every value as text.
function fakeStorage(start = {}) {
  const data = new Map(Object.entries(start).map(([k, v]) => [k, String(v)]));
  return {
    data,
    get length() { return data.size; },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => (data.has(String(k)) ? data.get(String(k)) : null),
    setItem: (k, v) => { data.set(String(k), String(v)); },
    removeItem: (k) => { data.delete(String(k)); },
    clear: () => { data.clear(); },
  };
}

// load('./game.js'): your module, loaded fresh, or a message that says why it would not load.
async function load(file) {
  try {
    return await import(`${pathToFileURL(path.join(HERE, file)).href}?fresh=${Date.now()}`);
  } catch (err) {
    parentPort.postMessage({ type: 'fatal', text: `${file} could not be loaded, so no check ran.\n${describe(err)}` });
    setInterval(() => {}, 60000);              // wait here until the supervisor stops this thread
    return new Promise(() => {});
  }
}

function isTodo(err) {
  return err instanceof Error && /^TODO \d+/.test(err.message);
}

// Where an error happened in your files: "game.js line 42".
function whereIn(err) {
  for (const line of String(err && err.stack).split('\n')) {
    const m = line.match(/file:\/\/\/?(.+?):(\d+):\d+\)?$/);
    if (!m) continue;
    const name = path.basename(decodeURIComponent(m[1]).replace(/\?fresh=\d+$/, ''));
    if (name !== 'check.mjs') return `${name} line ${m[2]}`;
  }
  return '';
}

function describe(err) {
  if (err instanceof Failed) return err.message;
  if (isTodo(err)) return `not written yet: ${err.message}`;
  if (!(err instanceof Error)) return `your code threw ${show(err)}, not an Error`;
  const where = whereIn(err);
  let text = `${err.name}: ${err.message}${where ? ` (${where})` : ''}`;
  if (err.name === 'ReferenceError' && /\b(document|window|localStorage|requestAnimationFrame)\b/.test(err.message)) {
    text += '\nThe checks run without a page: keep code that uses the page in main.js';
  } else if (err.name === 'SyntaxError' && !where) {
    const at = String(err.stack).split('\n')[0];
    if (at.includes('file:')) text += `\nat ${at.replace(/^file:\/\/\/?/, '')}`;
  }
  return text;
}

// ---------------------------------------------------------------- the supervisor (the first thread)
// The checks run in a second thread, so a loop that never ends can be stopped after SECONDS and the
// checks after it still run.
function runFrom(from) {
  return new Promise((resolve) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { from }, stdout: true, stderr: true });
    let total = 0;
    let passed = 0;
    let current = null;
    let logs = [];
    let timer = null;
    let settled = false;
    const finish = (stoppedAt) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      resolve({ total, passed, stoppedAt });
    };
    const report = (good, name, detail) => {
      console.log(`  ${good ? 'PASS' : 'FAIL'}  ${name}`);
      if (detail) for (const line of detail.split('\n')) console.log(`        ${line}`);
      for (const line of logs.slice(0, 5)) console.log(`        console.log in your code: ${line}`);
      if (logs.length > 5) console.log(`        (and ${logs.length - 5} more console.log lines)`);
      logs = [];
    };
    worker.stdout.on('data', (d) => process.stdout.write(d));
    worker.stderr.on('data', (d) => process.stdout.write(d));
    worker.on('message', (m) => {
      if (m.type === 'total') total = m.n;
      if (m.type === 'log') logs.push(m.text);
      if (m.type === 'fatal') {
        console.log(m.text);
        finish(null);
      }
      if (m.type === 'start') {
        current = m;
        clearTimeout(timer);
        timer = setTimeout(() => {
          report(false, m.name, `still running after ${SECONDS} seconds: look for a loop that never ends`);
          finish(m.i);
        }, SECONDS * 1000);
      }
      if (m.type === 'result') {
        clearTimeout(timer);
        current = null;
        if (m.ok) passed += 1;
        report(m.ok, m.name, m.detail);
      }
    });
    worker.on('error', (err) => {
      if (settled) return;
      if (current) {
        report(false, current.name, describe(err));
        finish(current.i);
      } else {
        console.log(describe(err));
        finish(null);
      }
    });
    worker.on('exit', () => {
      if (current && !settled) {
        report(false, current.name, 'it waited for something that never happened (a Promise that never settles?)');
        finish(current.i);
      } else {
        finish(null);
      }
    });
  });
}

if (isMainThread) {
  console.log('Checking your code\n');
  let from = 0;
  let total = 0;
  let passed = 0;
  for (;;) {
    const r = await runFrom(from);
    total = Math.max(total, r.total);
    passed += r.passed;
    if (r.stoppedAt === null) break;
    from = r.stoppedAt + 1;
  }
  if (total > 0) console.log(`\n${passed} of ${total} checks passed.`);
  process.exit(total > 0 && passed === total ? 0 : 1);
}

// ---------------------------------------------------------------- the checks (the second thread)
for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
  console[level] = (...args) => parentPort.postMessage({
    type: 'log', text: args.map((a) => (typeof a === 'string' ? a : show(a))).join(' ').slice(0, 300),
  });
}

const scores = await load('./scores.js');
const audio = await load('./audio.js');
const lvl = await load('./level.js');
const { BOARD_KEY, MAX_ENTRIES } = scores;
const { MUTE_KEY, SOUNDS } = audio;

const E = (name, score, more = {}) => ({ name, score, coins: 3, seconds: 40.5, finished: true, ...more });
const names = (board) => board.map((e) => `${e.name} ${e.score}`);
const copyOf = (value) => JSON.parse(JSON.stringify(value));
// A storage that fails, like localStorage in a browser that blocks it.
const brokenStorage = () => ({
  getItem() { throw new Error('storage is blocked'); },
  setItem() { throw new Error('storage is blocked'); },
});

// A pretend AudioContext: it makes nothing, but writes down every call, so the checks can read them back.
function fakeAudio(now = 2, state = 'running') {
  const made = [];
  const param = (log) => ({
    value: 0,
    setValueAtTime: (v, t) => { log.push(['set', v, t]); },
    exponentialRampToValueAtTime: (v, t) => { log.push(['exp', v, t]); },
    linearRampToValueAtTime: (v, t) => { log.push(['lin', v, t]); },
  });
  const node = (kind) => {
    const n = { kind, links: [], connect(to) { n.links.push(to); return to; }, disconnect() {} };
    made.push(n);
    return n;
  };
  return {
    currentTime: now,
    state,
    resumed: 0,
    destination: { kind: 'speakers' },
    made,
    resume() { this.resumed += 1; this.state = 'running'; return Promise.resolve(); },
    createOscillator() {
      const o = node('oscillator');
      o.type = 'sine';
      o.freqLog = [];
      o.frequency = param(o.freqLog);
      o.start = (t) => { o.startAt = t; };
      o.stop = (t) => { o.stopAt = t; };
      return o;
    },
    createGain() {
      const g = node('gain');
      g.gainLog = [];
      g.gain = param(g.gainLog);
      return g;
    },
  };
}
const oscillators = (ctx) => ctx.made.filter((n) => n.kind === 'oscillator');
const gains = (ctx) => ctx.made.filter((n) => n.kind === 'gain');

// ---------------------------------------------------------------- written for you
check('parseLevel finds the 20 coins and the 5 spikes of the level, as boxes', () => {
  const level = lvl.parseLevel(lvl.LEVEL);
  expect([level.coins.length, level.spikes.length], [20, 5], '[coins, spikes]');
  ok(level.coins.some((coin) => coin.x === 360 && coin.y === 328 && coin.w === 16 && coin.h === 16),
    'the coin in column 11, row 10 should be the box { x: 360, y: 328, w: 16, h: 16 }');
  expect(level.spikes[0], { x: 164, y: 368, w: 24, h: 16 }, 'the first spikes (column 5, row 11)');
  expect(lvl.levelProblems(lvl.LEVEL), [], 'levelProblems(LEVEL)');
});

check('SOUNDS has jump, coin, hurt, win and gameover, each a list of tones', () => {
  expect(Object.keys(SOUNDS).sort(), ['coin', 'gameover', 'hurt', 'jump', 'win']);
  for (const [name, tones] of Object.entries(SOUNDS)) {
    ok(Array.isArray(tones) && tones.every((t) => t.freq > 0 && t.length > 0), `${name} should be a list of tones`);
  }
});

check('saveBoard writes the board as JSON text under coin-run-scores', () => {
  const storage = fakeStorage();
  ok(scores.saveBoard(storage, [E('Asha', 300)]) === true, 'saveBoard should give back true');
  expect(JSON.parse(storage.getItem(BOARD_KEY)), [E('Asha', 300)], 'the text saved, read back');
  ok(scores.saveBoard(brokenStorage(), []) === false, 'saveBoard on a blocked storage should give back false');
});

// ---------------------------------------------------------------- TODO 1
check('scoreFor gives 10 points a coin, and only that for a run that did not reach the flag', () => {
  expect(scores.scoreFor({ coins: 7, hearts: 0, seconds: 33.2, finished: false }), 70, '7 coins, game over');
  expect(scores.scoreFor({ coins: 0, hearts: 2, seconds: 5, finished: false }), 0, 'no coins, no flag');
});

check('scoreFor at the flag adds 100, 25 a heart left and 120 minus the whole seconds', () => {
  expect(scores.scoreFor({ coins: 12, hearts: 2, seconds: 47.8, finished: true }), 343, '12 coins, 2 hearts, 47.8 s');
  expect(scores.scoreFor({ coins: 20, hearts: 3, seconds: 12, finished: true }), 483, '20 coins, 3 hearts, 12 s');
});

check('scoreFor gives no time bonus after 120 seconds (never a negative one)', () => {
  expect(scores.scoreFor({ coins: 4, hearts: 1, seconds: 200.5, finished: true }), 165, '4 coins, 1 heart, 200.5 s');
});

// ---------------------------------------------------------------- TODO 2
check('cleanName trims, joins spaces and keeps letters of any language, digits, spaces, - and _', () => {
  expect(scores.cleanName('  Ritu   Verma  '), 'Ritu Verma', "'  Ritu   Verma  '");
  expect(scores.cleanName('<b>Max</b>!!'), 'bMaxb', "'<b>Max</b>!!'");
  expect(scores.cleanName('Anu_07-x'), 'Anu_07-x', "'Anu_07-x'");
  expect(scores.cleanName('\u0905\u092E\u093F\u0924'), '\u0905\u092E\u093F\u0924', 'a name in Devanagari');
});

check("cleanName keeps at most 12 characters, and gives 'Player' for an empty name", () => {
  expect(scores.cleanName('Abcdefghijklmnop'), 'Abcdefghijkl', 'a name of 16 letters');
  expect(scores.cleanName('Sky Walker Jones'), 'Sky Walker J', "'Sky Walker Jones'");
  expect(scores.cleanName('Abcdefghijk lm'), 'Abcdefghijk', 'a cut that ends in a space');
  expect(['', '   ', '!!!'].map(scores.cleanName), ['Player', 'Player', 'Player'], "'', '   ' and '!!!'");
});

// ---------------------------------------------------------------- TODO 3
check('addScore puts a new score in its place, best first', () => {
  const board = [E('Asha', 400), E('Bilal', 250), E('Chen', 90)];
  expect(names(scores.addScore(board, E('Dev', 300))), ['Asha 400', 'Dev 300', 'Bilal 250', 'Chen 90']);
  expect(names(scores.addScore([], E('Dev', 300))), ['Dev 300'], 'adding to an empty board');
});

check('addScore keeps only the best 5, and an equal score goes below the older one', () => {
  const full = [E('A', 500), E('B', 400), E('C', 300), E('D', 200), E('E', 100)];
  expect(names(scores.addScore(full, E('New', 350))), ['A 500', 'B 400', 'New 350', 'C 300', 'D 200'],
    'a full board and a score of 350');
  expect(names(scores.addScore(full, E('Tie', 300))), ['A 500', 'B 400', 'C 300', 'Tie 300', 'D 200'],
    'a full board and a score of 300, equal to C');
  expect(scores.addScore(full, E('Low', 50)).length, MAX_ENTRIES, 'length after a score too low for the table');
});

check('addScore gives back a new board and leaves the old one as it was', () => {
  const board = [E('Asha', 400), E('Bilal', 250)];
  const saved = copyOf(board);
  const after = scores.addScore(board, E('Dev', 300));
  ok(after !== board, 'addScore should give back a new list');
  expect(board, saved, 'the board passed in, afterwards');
});

// ---------------------------------------------------------------- TODO 4
check('qualifies: any score above 0 makes a board with fewer than 5 entries; 0 never does', () => {
  const three = [E('A', 500), E('B', 400), E('C', 300)];
  expect([scores.qualifies([], 10), scores.qualifies(three, 1), scores.qualifies(three, 0), scores.qualifies([], 0)],
    [true, true, false, false], 'qualifies([], 10), (three, 1), (three, 0), ([], 0)');
});

check('qualifies: on a full board a score must beat the lowest one; equal is not enough', () => {
  const full = [E('A', 500), E('B', 400), E('C', 300), E('D', 200), E('E', 100)];
  expect([101, 100, 99, 900].map((s) => scores.qualifies(full, s)), [true, false, false, true],
    'scores 101, 100, 99 and 900 against a lowest score of 100');
});

// ---------------------------------------------------------------- TODO 5
check('loadBoard gives [] when nothing is saved, and reads back what saveBoard wrote', () => {
  expect(scores.loadBoard(fakeStorage()), [], 'an empty storage');
  const storage = fakeStorage();
  const board = [E('Asha', 400), E('Bilal', 250)];
  scores.saveBoard(storage, board);
  expect(scores.loadBoard(storage), board, 'after saveBoard');
});

check('loadBoard gives [] for broken text, for anything that is not a list, and for a blocked storage', () => {
  for (const text of ['{not json', '"hello"', '42', '{"name":"Asha","score":5}', 'null']) {
    expect(scores.loadBoard(fakeStorage({ [BOARD_KEY]: text })), [], `the text ${text}`);
  }
  expect(scores.loadBoard(brokenStorage()), [], 'a storage that throws');
});

check('loadBoard drops broken entries, then sorts best first and keeps 5', () => {
  const saved = [E('Low', 10), null, { name: 'NoScore' }, E('A', 500), { name: 7, score: 9 }, E('B', 400),
    E('Text', '300'), E('C', 300), E('D', 200), E('E', 100), 'Asha'];
  const board = scores.loadBoard(fakeStorage({ [BOARD_KEY]: JSON.stringify(saved) }));
  expect(names(board), ['A 500', 'B 400', 'C 300', 'D 200', 'E 100']);
});

// ---------------------------------------------------------------- TODO 6
check('playTone connects an oscillator of the type asked for, through a gain, to the speakers', () => {
  const ctx = fakeAudio();
  const osc = audio.playTone(ctx, { freq: 440, length: 0.2, type: 'triangle', volume: 0.3 });
  expect([oscillators(ctx).length, gains(ctx).length], [1, 1], '[oscillators made, gains made]');
  const [o] = oscillators(ctx);
  const [g] = gains(ctx);
  ok(osc === o, 'playTone should give back the oscillator');
  expect(o.type, 'triangle', 'the oscillator type');
  ok(o.links.includes(g), 'the oscillator should be connected to the gain');
  ok(g.links.includes(ctx.destination), 'the gain should be connected to audio.destination');
});

check('playTone starts at currentTime + at and stops length seconds later', () => {
  const ctx = fakeAudio(2);
  audio.playTone(ctx, { freq: 440, at: 0.5, length: 0.25 });
  const [o] = oscillators(ctx);
  near(o.startAt, 2.5, 'start time');
  near(o.stopAt, 2.75, 'stop time', 0.03);
});

check('playTone sets the pitch at the start, and slides to "to" by the end when it is given', () => {
  const ctx = fakeAudio(1);
  audio.playTone(ctx, { freq: 300, to: 600, length: 0.1 });
  const [o] = oscillators(ctx);
  expect(o.freqLog[0], ['set', 300, 1], 'the first frequency call');
  const ramp = o.freqLog.find((e) => e[0] === 'exp');
  ok(ramp && ramp[1] === 600 && Math.abs(ramp[2] - 1.1) < 1e-9, `the slide to 600 by 1.1: got ${show(o.freqLog)}`);
  const plain = fakeAudio(1);
  audio.playTone(plain, { freq: 300, length: 0.1 });
  expect(oscillators(plain)[0].freqLog, [['set', 300, 1]], 'the frequency calls with no "to"');
});

check('playTone fades in to the volume in 0.01 s and out to 0.0001 by the end', () => {
  const ctx = fakeAudio(1);
  audio.playTone(ctx, { freq: 440, length: 0.2, volume: 0.3 });
  const log = gains(ctx)[0].gainLog;
  ok(log.length === 3, `three volume calls are expected: got ${show(log)}`);
  ok(log[0][0] === 'set' && log[0][1] <= 0.001 && Math.abs(log[0][2] - 1) < 1e-9, `first: ${show(log[0])}`);
  ok(log[1][0] === 'exp' && log[1][1] === 0.3 && Math.abs(log[1][2] - 1.01) < 1e-9, `second: ${show(log[1])}`);
  ok(log[2][0] === 'exp' && log[2][1] <= 0.001 && Math.abs(log[2][2] - 1.2) < 1e-9, `third: ${show(log[2])}`);
});

check("playTone's defaults: type 'square', at 0 and volume 0.1", () => {
  const ctx = fakeAudio(3);
  audio.playTone(ctx, { freq: 523, length: 0.1 });
  const [o] = oscillators(ctx);
  expect([o.type, o.startAt, gains(ctx)[0].gainLog[1][1]], ['square', 3, 0.1], '[type, start, volume]');
});

// ---------------------------------------------------------------- TODO 7
check('a sound manager plays nothing before unlock(), and makes no AudioContext until then', () => {
  let made = 0;
  const sounds = audio.createSoundManager(() => { made += 1; return fakeAudio(); }, fakeStorage());
  expect([sounds.play('coin'), made], [0, 0], '[play(coin), contexts made] before unlock()');
});

check('unlock() makes one AudioContext however often it is called, and resumes a suspended one', () => {
  const contexts = [];
  const sounds = audio.createSoundManager(() => { const c = fakeAudio(1, 'suspended'); contexts.push(c); return c; },
    fakeStorage());
  sounds.unlock();
  sounds.unlock();
  expect(contexts.length, 1, 'contexts made after two unlock() calls');
  ok(contexts[0].resumed >= 1, 'a suspended context should be resumed');
});

check('play(name) plays every tone of that sound and gives back how many; unknown names play nothing', () => {
  const ctx = fakeAudio();
  const sounds = audio.createSoundManager(() => ctx, fakeStorage());
  sounds.unlock();
  expect(sounds.play('coin'), SOUNDS.coin.length, 'play(coin)');
  expect(oscillators(ctx).map((o) => o.freqLog[0][1]), SOUNDS.coin.map((t) => t.freq), 'the pitches played');
  expect(sounds.play('boing'), 0, 'play(boing)');
});

check('toggleMute silences play() and saves 1 or 0 under coin-run-muted; a new manager starts muted', () => {
  const storage = fakeStorage();
  const ctx = fakeAudio();
  const sounds = audio.createSoundManager(() => ctx, storage);
  sounds.unlock();
  expect([sounds.muted, sounds.toggleMute(), sounds.muted, storage.getItem(MUTE_KEY)], [false, true, true, '1'],
    '[muted, toggleMute(), muted, the saved setting]');
  expect(sounds.play('jump'), 0, 'play(jump) while muted');
  expect(audio.createSoundManager(() => fakeAudio(), storage).muted, true, 'muted, for a new manager');
  expect([sounds.toggleMute(), storage.getItem(MUTE_KEY), sounds.play('jump')], [false, '0', 1],
    '[toggleMute(), the saved setting, play(jump)] after turning the sound back on');
});

check('a sound manager works on a blocked storage: not muted, and toggleMute does not throw', () => {
  const sounds = audio.createSoundManager(() => fakeAudio(), brokenStorage());
  expect([sounds.muted, sounds.toggleMute()], [false, true], '[muted, toggleMute()]');
});

parentPort.postMessage({ type: 'total', n: CHECKS.length });
for (let i = workerData.from; i < CHECKS.length; i += 1) {
  const { name, fn } = CHECKS[i];
  parentPort.postMessage({ type: 'start', i, name });
  let detail = null;
  try {
    await fn();
  } catch (err) {
    detail = describe(err);
  }
  parentPort.postMessage({ type: 'result', i, name, ok: detail === null, detail });
}
