// draw.js: paints Coin Run on the canvas: the sky, the hills, the tiles, the spikes, the coins, the flag and
// the player. You do not need to change this file. With the boxes on (press B), it also outlines the player's
// box and the solid tiles near it, as in Leap Lab.
import { TILE, solidAt } from './level.js';

export const VIEW_W = 30 * TILE;                // the view is 30 tiles across (960 pixels)
export const VIEW_H = 14 * TILE;                // and 14 tiles down (448 pixels)

const LOOK = {
  skyTop: '#8fd0fb', skyLow: '#e4f5ff', cloud: 'rgba(255, 255, 255, 0.9)',
  farHill: '#b4e0c6', nearHill: '#86cca0',
  dirt: '#9a6a45', speck: '#85593a', grass: '#62c466', grassDark: '#3f9a4a',
  plank: '#e3a75f', plankDark: '#b4773a',
  pole: '#4f5d6b', flag: '#ffcf3f', flagDark: '#e5a91c',
  body: '#ff6b57', bodyDark: '#d9493a', belly: '#ffd8cb', eye: '#ffffff', pupil: '#1d2433',
  box: '#00a372', solid: '#ff9f1c', arrow: '#2b59c3',
  coin: '#ffd23f', coinDark: '#d99a12', shine: '#fff6cc', spike: '#c3ccd6', spikeDark: '#7d8996',
};

// A canvas has two sizes: its size on the page (CSS pixels) and the number of dots it holds. On a screen with
// a devicePixelRatio of 2, the canvas gets 2 x 2 dots for every CSS pixel, so the picture stays sharp. Gives
// back the 2D context to draw with, measured in CSS pixels.
export function fitCanvas(canvas) {
  const ratio = window.devicePixelRatio || 1;
  canvas.width = VIEW_W * ratio;
  canvas.height = VIEW_H * ratio;
  canvas.style.aspectRatio = `${VIEW_W} / ${VIEW_H}`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
}

// scene: { level, player, before, alpha, cameraX, time, boxes, solids, coins, blink }. coins is the list of
// coins still to take; blink hides the player now and then, just after it was hurt. The player is drawn alpha
// of the way from before (one step ago) to player (now), so it glides even on screens faster than the physics.
export function drawScene(ctx, scene) {
  const camera = Math.round(scene.cameraX);
  drawSky(ctx, camera, scene.time);
  ctx.save();
  ctx.translate(-camera, 0);                    // from here on, x is measured in the level, not the view
  drawTiles(ctx, scene.level, camera);
  for (const s of scene.level.spikes) if (s.x + s.w > camera && s.x < camera + VIEW_W) drawSpikes(ctx, s);
  for (const c of scene.coins) if (c.x + c.w > camera && c.x < camera + VIEW_W) drawCoin(ctx, c, scene.time);
  if (scene.level.flag) drawFlag(ctx, scene.level.flag, scene.time);
  const p = between(scene.before, scene.player, scene.alpha);
  if (!scene.blink || Math.floor(scene.time / 90) % 2 === 0) drawPlayer(ctx, p);
  if (scene.boxes) drawBoxes(ctx, p, scene.solids);
  ctx.restore();
}

// Spikes: three steel teeth in the lower half of the tile, on top of the ground below.
function drawSpikes(ctx, s) {
  for (let i = 0; i < 3; i += 1) {
    const left = s.x - 2 + i * 9.3;
    ctx.fillStyle = LOOK.spikeDark;
    ctx.beginPath();
    ctx.moveTo(left, s.y + s.h);
    ctx.lineTo(left + 5.5, s.y);
    ctx.lineTo(left + 11, s.y + s.h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = LOOK.spike;
    ctx.beginPath();
    ctx.moveTo(left + 2.5, s.y + s.h);
    ctx.lineTo(left + 5.5, s.y + 4);
    ctx.lineTo(left + 6.5, s.y + s.h);
    ctx.closePath();
    ctx.fill();
  }
}

// A coin turns slowly: its width follows a cosine, so it looks like a disc spinning on its edge.
function drawCoin(ctx, c, time) {
  const cx = c.x + c.w / 2;
  const cy = c.y + c.h / 2 + Math.sin(time / 300 + c.x) * 1.5;
  const turn = Math.abs(Math.cos(time / 380 + c.x * 0.05));
  const rx = Math.max(2, (c.w / 2) * turn);
  ctx.fillStyle = LOOK.coinDark;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx + 1, c.h / 2 + 1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = LOOK.coin;
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(1, rx - 1.5), c.h / 2 - 1.5, 0, 0, Math.PI * 2);
  ctx.fill();
  if (turn > 0.45) {
    ctx.fillStyle = LOOK.shine;
    ctx.fillRect(cx - rx * 0.35, cy - 4, Math.max(1.5, rx * 0.22), 8);
  }
}

function between(a, b, alpha) {
  return { ...b, x: a.x + (b.x - a.x) * alpha, y: a.y + (b.y - a.y) * alpha };
}

// ---------------------------------------------------------------- the background
// Far things move less than near ones when the camera moves (parallax): the far hills at a quarter of its
// speed, the near hills at half, and the clouds at a tenth, while they drift on their own.
function drawSky(ctx, camera, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, LOOK.skyTop);
  sky.addColorStop(1, LOOK.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = LOOK.cloud;
  const span = VIEW_W + 260;
  for (let i = 0; i < 5; i += 1) {
    const x = ((((i * 250 + time * 0.008 - camera * 0.1) % span) + span) % span) - 130;
    cloud(ctx, x, 54 + (i % 3) * 36, 1 - (i % 2) * 0.3);
  }
  hills(ctx, camera * 0.25, 292, 44, 0.009, LOOK.farHill);
  hills(ctx, camera * 0.5, 338, 30, 0.015, LOOK.nearHill);
}

function cloud(ctx, x, y, s) {
  ctx.beginPath();
  ctx.ellipse(x, y, 34 * s, 13 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(x - 20 * s, y + 3 * s, 20 * s, 10 * s, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 3 * s, y - 9 * s, 19 * s, 13 * s, 0, 0, Math.PI * 2);
  ctx.fill();
}

function hills(ctx, shift, base, height, wave, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  for (let x = 0; x <= VIEW_W; x += 8) {
    const t = (x + shift) * wave;
    ctx.lineTo(x, base - height * (0.65 * Math.sin(t) + 0.35 * Math.sin(t * 2.3 + 1)));
  }
  ctx.lineTo(VIEW_W, VIEW_H);
  ctx.closePath();
  ctx.fill();
}

// ---------------------------------------------------------------- the level
// Only the columns in view are drawn: a long level costs no more than a short one.
function drawTiles(ctx, level, camera) {
  const first = Math.max(0, Math.floor(camera / TILE));
  const last = Math.min(level.cols - 1, Math.floor((camera + VIEW_W) / TILE));
  for (let r = 0; r < level.rows; r += 1) {
    for (let c = first; c <= last; c += 1) {
      const ch = level.tiles[r][c];
      if (ch === '#') ground(ctx, c, r, r > 0 && !solidAt(level, c, r - 1));
      if (ch === '=') plank(ctx, c, r, level.tiles[r][c - 1] === '=', level.tiles[r][c + 1] === '=');
    }
  }
}

function ground(ctx, c, r, grassy) {
  const x = c * TILE;
  const y = r * TILE;
  ctx.fillStyle = LOOK.dirt;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = LOOK.speck;
  for (let i = 0; i < 3; i += 1) {              // specks in the same places every frame
    const n = (c * 73 + r * 151 + i * 89) % 641;
    ctx.fillRect(x + 3 + (n % 24), y + 10 + ((n >> 2) % 18), 4, 3);
  }
  if (!grassy) return;
  ctx.fillStyle = LOOK.grassDark;
  ctx.fillRect(x, y, TILE, 10);
  ctx.fillStyle = LOOK.grass;
  ctx.fillRect(x, y, TILE, 7);
  for (let i = 0; i < 3; i += 1) ctx.fillRect(x + 4 + i * 10 + (c % 3), y + 7, 3, 4 + ((c + i) % 2) * 2);
}

function plank(ctx, c, r, joinLeft, joinRight) {
  const x = c * TILE;
  const y = r * TILE;
  ctx.fillStyle = LOOK.plankDark;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = LOOK.plank;
  const left = joinLeft ? 0 : 3;
  const right = joinRight ? 0 : 3;
  ctx.fillRect(x + left, y + 3, TILE - left - right, TILE - 6);
  ctx.fillStyle = LOOK.plankDark;
  ctx.fillRect(x, y + 12, TILE, 2);
  ctx.fillRect(x, y + 21, TILE, 2);
  if (!joinLeft) ctx.fillRect(x + 6, y + 6, 3, 3);
  if (!joinRight) ctx.fillRect(x + TILE - 9, y + 6, 3, 3);
}

function drawFlag(ctx, flag, time) {
  const x = flag.x + 4;
  const top = flag.y + 6;
  ctx.fillStyle = LOOK.pole;
  ctx.fillRect(x, top, 4, flag.h - 6);
  ctx.fillRect(x - 5, flag.y + flag.h - 5, 14, 5);
  const wave = Math.sin(time / 170) * 4;
  ctx.fillStyle = LOOK.flagDark;
  ctx.beginPath();
  ctx.moveTo(x + 4, top + 4);
  ctx.quadraticCurveTo(x + 22, top + 6 + wave, x + 40, top + 16 + wave);
  ctx.quadraticCurveTo(x + 22, top + 24 - wave / 2, x + 4, top + 30);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = LOOK.flag;
  ctx.beginPath();
  ctx.moveTo(x + 4, top + 4);
  ctx.quadraticCurveTo(x + 20, top + 5 + wave, x + 36, top + 14 + wave);
  ctx.quadraticCurveTo(x + 20, top + 19 - wave / 2, x + 4, top + 24);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 2, top - 1, 5, 0, Math.PI * 2);
  ctx.fill();
}

// ---------------------------------------------------------------- the player
// In the air the player stretches a little with its speed (squash and stretch): it looks more alive, and
// only the drawing changes, never the box the physics uses.
function drawPlayer(ctx, p) {
  const stretch = p.onGround ? 0 : Math.min(Math.abs(p.vy) / 5000, 0.14);
  const h = p.h * (1 + stretch);
  const w = p.w * (1 - stretch * 0.6);
  const x = p.x + (p.w - w) / 2;
  const y = p.y + p.h - h;                      // the feet stay where the box says
  ctx.fillStyle = LOOK.bodyDark;
  ctx.beginPath();
  ctx.roundRect(x, y + 2, w, h - 2, 8);
  ctx.fill();
  ctx.fillStyle = LOOK.body;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h - 3, 8);
  ctx.fill();
  ctx.fillStyle = LOOK.belly;
  ctx.beginPath();
  ctx.roundRect(x + w * 0.24 + p.facing * 2, y + h * 0.52, w * 0.52, h * 0.28, 5);
  ctx.fill();
  const eyeY = y + h * 0.3;
  for (const dx of [-4.5, 4.5]) {               // the eyes look the way the player faces
    const ex = x + w / 2 + dx + p.facing * 3;
    ctx.fillStyle = LOOK.eye;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 3.3, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = LOOK.pupil;
    ctx.beginPath();
    ctx.arc(ex + p.facing * 1.3, eyeY + 0.6, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

// The boxes the physics works with: the player's box (green), the solid tiles near it (orange), and the
// velocity as an arrow (blue) that shows where the player would be a tenth of a second from now.
function drawBoxes(ctx, p, solids) {
  ctx.lineWidth = 2;
  for (const s of solids) {
    ctx.fillStyle = 'rgba(255, 159, 28, 0.2)';
    ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.strokeStyle = LOOK.solid;
    ctx.strokeRect(s.x + 1, s.y + 1, s.w - 2, s.h - 2);
  }
  ctx.strokeStyle = LOOK.box;
  ctx.strokeRect(p.x, p.y, p.w, p.h);
  const cx = p.x + p.w / 2;
  const cy = p.y + p.h / 2;
  const ex = cx + p.vx * 0.1;
  const ey = cy + p.vy * 0.1;
  if (Math.hypot(ex - cx, ey - cy) < 4) return;
  const angle = Math.atan2(ey - cy, ex - cx);
  ctx.strokeStyle = LOOK.arrow;
  ctx.fillStyle = LOOK.arrow;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex - 9 * Math.cos(angle - 0.45), ey - 9 * Math.sin(angle - 0.45));
  ctx.lineTo(ex - 9 * Math.cos(angle + 0.45), ey - 9 * Math.sin(angle + 0.45));
  ctx.closePath();
  ctx.fill();
}
