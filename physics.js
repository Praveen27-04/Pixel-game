// physics.js: how the player moves, the finished physics from Leap Lab (Task 6). Nothing here touches the
// page. Distances are in pixels, times in seconds, speeds in pixels per second, and y grows
// downwards, as on every screen: a negative vy means moving up.
//
// A box is { x, y, w, h }: its top-left corner, its width and its height. The player is a box with more:
//   { x, y, w, h, vx, vy, onGround, sinceGround, sinceJump, facing }
// vx and vy are the velocity, onGround says whether the player stands on something, sinceGround and
// sinceJump are seconds since the player last stood on the ground and last pressed jump, and facing is 1
// (right) or -1 (left).

export const STEP = 1 / 120;                    // the physics moves in steps of 1/120 of a second
export const GRAVITY = 2000;                    // pixels per second, every second
export const LOW_JUMP = 3;                      // gravity is 3 times as strong while rising with jump let go
export const MAX_FALL = 900;                    // the fastest fall
export const MOVE_ACCEL = 2400;                 // speeding up on the ground
export const AIR_ACCEL = 1500;                  // speeding up in the air (less control)
export const FRICTION = 2600;                   // slowing down on the ground with no key held
export const AIR_FRICTION = 500;                // slowing down in the air with no key held
export const MAX_SPEED = 250;                   // the fastest run
export const JUMP_SPEED = 660;                  // the upward speed of a jump
export const COYOTE_TIME = 0.08;                // a jump still works this long after running off an edge
export const JUMP_BUFFER = 0.1;                 // a jump pressed this long before landing still happens
export const NEVER = 99;                        // "long ago", for sinceGround and sinceJump

export function newPlayer(x, y) {
  return {
    x, y, w: 22, h: 30, vx: 0, vy: 0, onGround: false, sinceGround: NEVER, sinceJump: NEVER, facing: 1,
  };
}

// Moves value towards target by at most amount, and never past it. approach(0, 250, 20) is 20,
// approach(240, 250, 20) is 250 and approach(-30, 0, 50) is 0.
export function approach(value, target, amount) {
  if (value < target) return Math.min(value + amount, target);
  return Math.max(value - amount, target);
}

// Do two boxes overlap? Boxes that only touch, edge to edge, do NOT overlap: a player standing on
// the ground touches it, and must still be free to walk. Two boxes overlap when each one starts before the
// other one ends, across (x) and down (y):
//   a.x < b.x + b.w, and b.x < a.x + a.w, and a.y < b.y + b.h, and b.y < a.y + a.h
export function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// Running, with inertia: the speed changes a little at each step, not all at once. Give back a
// NEW player with a new vx (and facing):
//   only right held: vx approaches MAX_SPEED by accel * dt, and facing is 1
//   only left held: vx approaches -MAX_SPEED by accel * dt, and facing is -1
//   neither, or both: vx approaches 0 by friction * dt
// On the ground, accel is MOVE_ACCEL and friction is FRICTION; in the air, AIR_ACCEL and AIR_FRICTION.
export function applyInput(player, input, dt) {
  const accel = player.onGround ? MOVE_ACCEL : AIR_ACCEL;
  const friction = player.onGround ? FRICTION : AIR_FRICTION;
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir === 0) return { ...player, vx: approach(player.vx, 0, friction * dt) };
  return { ...player, vx: approach(player.vx, dir * MAX_SPEED, accel * dt), facing: dir };
}

// Gravity. Give back a NEW player whose vy has grown by GRAVITY * dt, but never past MAX_FALL.
// Variable jump height: while the player is still rising (vy below 0) and jump is NOT held, gravity is
// LOW_JUMP times as strong, so letting go early makes a lower jump.
export function applyGravity(player, input, dt) {
  const strength = player.vy < 0 && !input.jump ? GRAVITY * LOW_JUMP : GRAVITY;
  return { ...player, vy: Math.min(player.vy + strength * dt, MAX_FALL) };
}

// Jumping, kindly. Give back a NEW player:
//   1. sinceGround: 0 if the player is on the ground, otherwise sinceGround + dt.
//   2. sinceJump: 0 if jump was pressed in this step (input.jumpPressed), otherwise sinceJump + dt.
//   3. The player jumps when sinceJump is at most JUMP_BUFFER (jump was pressed a moment ago) and sinceGround
//      is at most COYOTE_TIME (the player stood on the ground a moment ago). A jump sets vy to -JUMP_SPEED,
//      onGround to false, and both sinceJump and sinceGround to NEVER, so one press makes one jump.
export function tryJump(player, input, dt) {
  const sinceGround = player.onGround ? 0 : player.sinceGround + dt;
  const sinceJump = input.jumpPressed ? 0 : player.sinceJump + dt;
  if (sinceJump <= JUMP_BUFFER && sinceGround <= COYOTE_TIME) {
    return { ...player, vy: -JUMP_SPEED, onGround: false, sinceGround: NEVER, sinceJump: NEVER };
  }
  return { ...player, sinceGround, sinceJump };
}

// Move the player by its velocity for dt seconds, and stop it at solid boxes. Move one axis at a
// time, and give back a NEW player:
//   1. Across: x grows by vx * dt. For every solid the player now overlaps: moving right (vx above 0), put
//      the player's right edge on the solid's left edge (x = solid.x - w); moving left, put its left edge on
//      the solid's right edge (x = solid.x + solid.w). Either way vx becomes 0.
//   2. Down: y grows by vy * dt, and onGround becomes false. For every solid the player now overlaps:
//      falling (vy above 0), put its feet on the solid's top (y = solid.y - h) and set onGround to true;
//      rising, put its head under the solid (y = solid.y + solid.h). Either way vy becomes 0.
export function moveAndCollide(player, solids, dt) {
  const p = { ...player, x: player.x + player.vx * dt };
  for (const s of solids) {
    if (!overlaps(p, s)) continue;
    p.x = p.vx > 0 ? s.x - p.w : s.x + s.w;
    p.vx = 0;
  }
  p.y += p.vy * dt;
  p.onGround = false;
  for (const s of solids) {
    if (!overlaps(p, s)) continue;
    if (p.vy > 0) {
      p.y = s.y - p.h;
      p.onGround = true;
    } else {
      p.y = s.y + s.h;
    }
    p.vy = 0;
  }
  return p;
}

// One step of the player: run, jump, fall, then move and collide. solidsNear (in level.js) gives the solid
// tiles around the player, so the game never tests every tile of the level.
export function updatePlayer(player, input, solids, dt = STEP) {
  let p = applyInput(player, input, dt);
  p = tryJump(p, input, dt);
  p = applyGravity(p, input, dt);
  return moveAndCollide(p, solids, dt);
}

// Where the camera should be: the x of the left edge of the view, so that the middle of the player
// is in the middle of the view. But never show past the ends of the level: keep it from 0 to
// levelWidth - viewWidth. When the level is narrower than the view, give back 0.
export function cameraTarget(player, viewWidth, levelWidth) {
  const centred = player.x + player.w / 2 - viewWidth / 2;
  return Math.max(0, Math.min(centred, levelWidth - viewWidth));
}
