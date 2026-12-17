// core/sim.js — the simulation CORE, free of DOM/rendering so it can run headless.
//
// Both the live game (game.js) and the fairness test harness (tools/fairness-sim.mjs)
// drive the EXACT same code through these functions, so what the bot measures is what
// players actually get. Pure logic only: no canvas, no document, no rendering.

import { BAL, BASE, STAR } from './balance.js';
import { PREY, spawnPrey, starTick } from '../entities/prey.js';

export const ROUND_MS = 60_000; // a round is always 60s

const { hypot, min, max, exp } = Math;

/**
 * Advance the seal one tick. `ctrl` is the unified control input:
 *   { px, py, active }  — pointer/touch target (world coords) + whether it's held
 *   { kx, ky }          — keyboard axis in [-1,1] (right−left, down−up)
 * Mutates `seal` (vx/vy/x/y/px/py). Identical to the original game.js seal physics.
 * ⚡ SH-13: пока `seal.buffT` > 0 (поимка молниевой звезды) скорость И разгон ×STAR.buffMult —
 * бафф живёт здесь, в общем ядре, чтобы игра и харнесс мерили одно и то же.
 */
export function stepSeal(seal, ctrl, dt, world) {
  seal.px = seal.x; seal.py = seal.y;
  const kx = ctrl.kx | 0, ky = ctrl.ky | 0;

  if (seal.buffT > 0) seal.buffT = max(0, seal.buffT - dt);
  const boost = seal.buffT > 0 ? STAR.buffMult : 1;
  const vMax = seal.maxSpeed * boost;
  const acc = seal.accel * boost;

  // 1) Pointer/touch ARRIVE steering
  if (ctrl.active) {
    const dx = ctrl.px - seal.x, dy = ctrl.py - seal.y;
    const dist = hypot(dx, dy) || 1;
    const stopR = max(16, seal.r * (0.55 + min(0.1, (1.0 - min(1, BAL.diag / BASE.diag)) * 0.25)));
    const slowR = max(stopR + 60, min(BAL.diag * 0.13, 180));
    let desiredSpeed;
    if (dist <= stopR) desiredSpeed = 0;
    else if (dist < slowR) desiredSpeed = vMax * ((dist - stopR) / (slowR - stopR));
    else desiredSpeed = vMax;

    const nx = dx / dist, ny = dy / dist;
    const dvx = nx * desiredSpeed - seal.vx, dvy = ny * desiredSpeed - seal.vy;
    const maxDeltaV = acc * dt;
    const dLen = hypot(dvx, dvy);
    if (dLen > 1e-4) { const k = min(1, maxDeltaV / dLen); seal.vx += dvx * k; seal.vy += dvy * k; }

    if (dist <= stopR && !(kx || ky)) {
      const damp = exp(-dt / 0.016);
      seal.vx *= damp; seal.vy *= damp;
      if (hypot(seal.vx, seal.vy) < 8) { seal.vx = 0; seal.vy = 0; }
    }
  }

  // 2) Keyboard thrust (Arrow/WASD)
  if (kx || ky) {
    const len = hypot(kx, ky) || 1;
    const thrust = acc * 0.70; // KB_THRUST — keep feel as-is
    seal.vx += (kx / len) * thrust * dt;
    seal.vy += (ky / len) * thrust * dt;
  }

  // Clamp overall speed (×boost во время баффа)
  { const sp = hypot(seal.vx, seal.vy); if (sp > vMax) { const k = vMax / sp; seal.vx *= k; seal.vy *= k; } }

  // A short glide after release. At 320 units/s the coast is about a body length.
  if (!ctrl.active && !(kx || ky)) {
    const drag = exp(-dt / 0.26);
    seal.vx *= drag; seal.vy *= drag;
  }

  // Integrate + clamp to world
  seal.x += seal.vx * dt; seal.y += seal.vy * dt;
  seal.x = max(seal.r, min(world.w - seal.r, seal.x));
  seal.y = max(seal.r, min(world.h - seal.r, seal.y));
  // Release the blocked keyboard axis so reversing at a wall responds on the next tick.
  if (!ctrl.active) {
    if ((seal.x === seal.r && seal.vx < 0) || (seal.x === world.w - seal.r && seal.vx > 0)) seal.vx = 0;
    if ((seal.y === seal.r && seal.vy < 0) || (seal.y === world.h - seal.r && seal.vy > 0)) seal.vy = 0;
  }
}

/**
 * Spawn-control tick: top up the prey to the (time-ramped) target population at a paced
 * cadence. Returns the new spawnTimer. Identical to the original game.js spawn control.
 */
export function spawnTick(spawnTimer, dt, timeLeft, world) {
  spawnTimer -= dt;
  // ⚡ SH-13: спавн молниевой звезды по раундовому расписанию (scheduleStar) — внутри
  // spawnTick, чтобы игра и харнесс шли ОДНИМ путём. RNG здесь не потребляется.
  starTick(ROUND_MS - max(0, timeLeft));
  const progress = 1 - max(0, timeLeft) / ROUND_MS; // 0..1
  const targetPop = min(BAL.maxPreyCap, Math.round(BAL.maxPreyCap * 0.6 + progress * BAL.maxPreyCap * 0.4));
  if (PREY.length < targetPop && spawnTimer <= 0) {
    const need = targetPop - PREY.length;
    spawnPrey(world, min(2, need));
    const catchup = need > 6 ? 0.35 : 0.55;
    const diagK = BAL.diag / BASE.diag;
    spawnTimer = catchup / max(0.85, min(1.3, diagK));
  }
  return spawnTimer;
}
