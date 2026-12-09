# Coin Run

Leap Lab grows into a finished game: coins to collect, spikes and three hearts, sounds made with the Web Audio API, and a table of the 5 best scores kept in the browser.

**Built for:** Workora Game Development, Task 7 (Local Leaderboard & SFX)

**Play it:** PASTE YOUR GITHUB PAGES ADDRESS HERE

![Coin Run in a browser](screenshot.png)

## What it does

- Twenty coins to collect and spikes to jump over, with three hearts
- Sounds for jumping, coins, getting hurt, winning and game over, made by the browser itself
- A sound manager that waits for the first key press, and a mute switch that is remembered
- A score from the coins, the hearts left and the time
- The 5 best scores with names, kept in localStorage and safe from broken saved data
- A score panel over the game, with a box for your name when you make the table

## Running it locally

You need Node.js 20 or newer for the small web server and the checks. There is nothing to install with npm.

1. In this folder, run `node serve.mjs`.
2. Open http://localhost:8080 in your browser.
3. Arrow keys or A and D run; Space, W or Up jumps. P pauses, R restarts, M turns the sound on or off, and L shows the best scores.
4. Run the checks: `node check.mjs`.

## How I checked it

- Ran `node check.mjs`: all 26 supplied checks passed.
- Ran `node --check scores.js`, `node --check audio.js` and `node --check main.js`: no JavaScript syntax errors.
- The game still needs a final browser play-through before submission: test jump, coin, hurt, win, game-over sounds, mute persistence, name entry and scores after reloading.

## What this project taught me

I learned how to create short sound effects with the Web Audio API and how to save structured score data as JSON in localStorage. The trickiest part was handling unavailable or damaged saved data safely. Next, I would test the game on different screen sizes and browsers.
