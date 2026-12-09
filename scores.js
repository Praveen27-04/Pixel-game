// scores.js: the score of a run and the table of the 5 best, kept in the browser with localStorage. Nothing
// here touches the page, so check.mjs can test every function on its own.
//
// One entry of the table: { name, score, coins, seconds, finished }
//   name: the player's name (at most 12 characters), score: the points, coins: coins collected,
//   seconds: the time played, finished: true if the run reached the flag.
// The table (the "board") is a list of entries, best first, never more than MAX_ENTRIES long.

export const MAX_ENTRIES = 5;
export const BOARD_KEY = 'coin-run-scores';     // where the board is kept in localStorage
export const COIN_POINTS = 10;
export const FLAG_POINTS = 100;
export const HEART_POINTS = 25;
export const TIME_LIMIT = 120;                  // the time bonus is 1 point for each whole second under this

// TODO 1: the score of a run. run is { coins, hearts, seconds, finished }:
//   every coin is worth COIN_POINTS;
//   only a run that reached the flag (finished) also gets FLAG_POINTS, HEART_POINTS for every heart left,
//   and a time bonus: TIME_LIMIT minus the whole seconds played (Math.floor), but never below 0.
// So 12 coins, 2 hearts left and the flag at 47.8 seconds is 120 + 100 + 50 + 73 = 343.
export function scoreFor(run) {
  const coins = Number.isFinite(run?.coins) ? run.coins : 0;
  let total = coins * COIN_POINTS;
  if (run?.finished) {
    const hearts = Number.isFinite(run.hearts) ? run.hearts : 0;
    const seconds = Number.isFinite(run.seconds) ? run.seconds : TIME_LIMIT;
    total += FLAG_POINTS + hearts * HEART_POINTS + Math.max(0, TIME_LIMIT - Math.floor(seconds));
  }
  return total;
}

// TODO 2: a tidy name for the table, from whatever the player typed. In this order:
//   1. take out every character that is not a letter, a digit, a space, - or _ (letters of every language
//      count, with their accents and vowel signs: /[^\p{L}\p{M}\p{N} _-]/gu matches everything else);
//   2. turn every run of spaces into one space, and trim the spaces at both ends;
//   3. keep at most 12 characters, and trim again (cutting may leave a space at the end);
//   4. if nothing is left, give back 'Player'.
export function cleanName(text) {
  const cleaned = String(text ?? '').replace(/[^\p{L}\p{M}\p{N} _-]/gu, '')
    .replace(/ +/g, ' ').trim().slice(0, 12).trim();
  return cleaned || 'Player';
}

// TODO 3: add an entry to the board. Give back a NEW board, best score first, with at most MAX_ENTRIES
// entries: the lowest ones drop off the end. An entry with the same score as one already there goes below
// it (the older score keeps its place). Do not change the board you were given.
export function addScore(board, entry) {
  return [...board, entry].sort((a, b) => b.score - a.score).slice(0, MAX_ENTRIES);
}

// TODO 4: would this score get onto the board? A score of 0 never does. Any other score does while the
// board has fewer than MAX_ENTRIES entries; on a full board it must beat the lowest score (equal is not enough,
// see TODO 3).
export function qualifies(board, score) {
  if (!Number.isFinite(score) || score <= 0) return false;
  return board.length < MAX_ENTRIES || score > board[board.length - 1].score;
}

// TODO 5: read the board back from storage (localStorage in the browser; a stand-in in check.mjs). The text
// under BOARD_KEY was written by saveBoard below, but it may be missing, broken, or changed by hand, and
// storage itself can fail. Never throw: give back [] whenever the text is missing, is not valid JSON, or is not
// a list. From a list, keep only entries whose name is a string and whose score is a number (Number.isFinite),
// then sort them best first and keep at most MAX_ENTRIES.
export function loadBoard(storage) {
  try {
    const text = storage.getItem(BOARD_KEY);
    if (!text) return [];
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => entry && typeof entry.name === 'string'
      && typeof entry.score === 'number' && Number.isFinite(entry.score))
      .sort((a, b) => b.score - a.score).slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

// Saves the board as JSON text under BOARD_KEY. Gives back false if the browser refused (storage can be
// switched off, or full), so the game can say the scores will not be kept.
export function saveBoard(storage, board) {
  try {
    storage.setItem(BOARD_KEY, JSON.stringify(board));
    return true;
  } catch {
    return false;
  }
}
