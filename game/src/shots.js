// Deterministic ?shot=cover|title|deep|clear scene staging using real simulation and BFS routing.

import {
  SCREEN_CLEAR,
  SCREEN_OVER,
  SCREEN_PLAY,
  SCREEN_TITLE,
  STEP_DT,
} from './config.js';
import { bfsDistances, reconstructPath } from './mazeGen.js';
import { EVENT_FLOOR_CLEAR, EVENT_GAME_OVER } from './world.js';

function findDynamicStep(world, targetX, targetY) {
  const lv = world.state.level;
  const p = world.state.player;
  if (p.gx === targetX && p.gy === targetY) return { step: null, wait: false };

  const blocked = new Set();
  for (const g of lv.gates) {
    if (!g.open) blocked.add(g.y * lv.cols + g.x);
  }
  for (const c of lv.crumbles) {
    if (c.state === 'broken') blocked.add(c.y * lv.cols + c.x);
  }

  // Prefer routes keeping clear of wardens.
  const dangerBlocked = new Set(blocked);
  for (const w of world.state.wardens) {
    const wx = Math.round(w.x);
    const wy = Math.round(w.y);
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = wx + dx;
        const ny = wy + dy;
        if (nx === p.gx && ny === p.gy) continue;
        if (nx === targetX && ny === targetY) continue;
        if (nx > 0 && nx < lv.cols - 1 && ny > 0 && ny < lv.rows - 1) {
          dangerBlocked.add(ny * lv.cols + nx);
        }
      }
    }
  }

  let res = bfsDistances(lv.grid, lv.cols, lv.rows, p.gx, p.gy, dangerBlocked);
  let path = reconstructPath(res.parent, lv.cols, p.gx, p.gy, targetX, targetY);
  if (path.length >= 2) return { step: path[1], wait: false };

  // No warden-free path right now: check direct path and pause if next step walks into a warden.
  res = bfsDistances(lv.grid, lv.cols, lv.rows, p.gx, p.gy, blocked);
  path = reconstructPath(res.parent, lv.cols, p.gx, p.gy, targetX, targetY);
  if (path.length < 2) return { step: null, wait: false };

  const next = path[1];
  const wardenClose = world.state.wardens.some(
    (w) => Math.hypot(w.x - next.x, w.y - next.y) < 1.85
  );
  return { step: next, wait: wardenClose };
}

function navigateTargets(world, targets, maxSeconds, opts = {}) {
  const { sonarAt = -1, beaconAt = -1, stopAfterClear = true } = opts;
  let tIdx = 0;
  const totalSteps = Math.floor(maxSeconds / STEP_DT);

  for (let i = 0; i < totalSteps; i += 1) {
    const p = world.state.player;
    while (tIdx < targets.length && p.gx === targets[tIdx].x && p.gy === targets[tIdx].y && !p.moving) {
      tIdx += 1;
    }

    let dx = 0;
    let dy = 0;
    let dash = false;
    if (tIdx < targets.length && !p.moving) {
      const plan = findDynamicStep(world, targets[tIdx].x, targets[tIdx].y);
      if (plan.step) {
        const sdx = Math.sign(plan.step.x - p.gx);
        const sdy = Math.sign(plan.step.y - p.gy);
        if (plan.wait) {
          // If a warden is close ahead and we can safely Phase Dash 2 tiles past it, do so; else wait!
          const tx = p.gx + sdx * 2;
          const ty = p.gy + sdy * 2;
          const lv = world.state.level;
          const landingSafe =
            tx > 0 &&
            tx < lv.cols - 1 &&
            ty > 0 &&
            ty < lv.rows - 1 &&
            lv.grid[ty * lv.cols + tx] === 0 &&
            !world.state.wardens.some((w) => Math.hypot(w.x - tx, w.y - ty) < 1.2);
          if (p.phaseCharges > 0 && landingSafe) {
            dx = sdx;
            dy = sdy;
            dash = true;
          }
        } else {
          dx = sdx;
          dy = sdy;
        }
      }
    }

    const sonar = sonarAt >= 0 && i === sonarAt;
    const beacon = beaconAt >= 0 && i === beaconAt;
    const events = world.step(STEP_DT, { dx, dy, dash, sonar, beacon });
    if (stopAfterClear && (events & (EVENT_FLOOR_CLEAR | EVENT_GAME_OVER))) {
      return events;
    }
    if (tIdx >= targets.length && !p.moving && (sonarAt < 0 || i > sonarAt + 8)) {
      return events;
    }
  }
  return 0;
}

export function stageScreenshotScene(shotName, world) {
  if (shotName === 'title') {
    world.resetRun(1);
    world.step(STEP_DT * 18, { dx: 0, dy: 0, dash: false, sonar: false, beacon: false });
    return { screen: SCREEN_TITLE, bestScore: 2840 };
  }

  if (shotName === 'cover') {
    // Active Floor 2 run: Key collected (Exit unlocked in emerald!), live minimap filling, sonar pulsing.
    world.resetRun(2);
    const lv = world.state.level;
    const targets = [
      ...lv.pickups.filter((p) => p.kind === 'shard').slice(0, 2),
      ...lv.keys,
    ];
    navigateTargets(world, targets, 24, {
      beaconAt: Math.floor(3.5 / STEP_DT),
    });
    for (let i = 0; i < 42; i += 1) {
      world.step(STEP_DT, { dx: 0, dy: 0, dash: false, sonar: i === 22, beacon: false });
    }
    return { screen: SCREEN_PLAY, bestScore: 3420 };
  }

  if (shotName === 'deep') {
    // Active Floor 4 Mirror Vaults: warps, crumbles, wardens, multiple keys, partial exploration.
    world.resetRun(4);
    world.state.score = 3180;
    const lv = world.state.level;
    const targets = [
      ...lv.pickups.slice(0, 2),
      ...lv.keys.slice(0, 1),
    ];
    navigateTargets(world, targets, 14.0, {
      beaconAt: Math.floor(4.5 / STEP_DT),
      sonarAt: Math.floor(13.2 / STEP_DT),
    });
    return { screen: SCREEN_PLAY, bestScore: 4950 };
  }

  if (shotName === 'clear') {
    // Clean Floor 2 completion with hearts intact and full Floor Clear breakdown modal.
    world.resetRun(2);
    world.state.score = 1850;
    const lv = world.state.level;
    const targets = [
      ...lv.pickups.filter((p) => p.kind === 'shard').slice(0, 2),
      ...lv.keys,
      lv.exit,
    ];
    navigateTargets(world, targets, 75, { beaconAt: Math.floor(3.0 / STEP_DT) });
    return {
      screen: world.state.lastClearSummary ? SCREEN_CLEAR : SCREEN_OVER,
      bestScore: Math.max(3420, world.state.score),
    };
  }

  world.resetRun(1);
  return { screen: SCREEN_PLAY, bestScore: 0 };
}
