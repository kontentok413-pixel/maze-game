// Core simulation state: player movement, Phase Dash, Sonar Pulse, fog of war,
// warden AI, crumbling tiles, warp pads, score/time accounting, and win/lose events.

import {
  getFloorSpec,
  PLAYER_CFG,
  SCORING,
  TILE_FLOOR,
  TILE_WALL,
} from './config.js';
import { CARDINALS, generateMazeLevel } from './mazeGen.js';

export const EVENT_STEP = 1 << 0;
export const EVENT_PICKUP = 1 << 1;
export const EVENT_KEY = 1 << 2;
export const EVENT_SWITCH = 1 << 3;
export const EVENT_WARP = 1 << 4;
export const EVENT_DASH = 1 << 5;
export const EVENT_SONAR = 1 << 6;
export const EVENT_HIT = 1 << 7;
export const EVENT_FLOOR_CLEAR = 1 << 8;
export const EVENT_GAME_OVER = 1 << 9;
export const EVENT_DEAD_END = 1 << 10;
export const EVENT_BEACON = 1 << 11;

export function createWorld(rng) {
  const state = {
    floorNumber: 1,
    level: null,
    player: {
      gx: 1,
      gy: 1,
      vx: 1,
      vy: 1,
      fromX: 1,
      fromY: 1,
      toX: 1,
      toY: 1,
      moving: false,
      moveProgress: 0,
      dashing: false,
      dirX: 1,
      dirY: 0,
      hearts: PLAYER_CFG.maxHearts,
      invuln: 0,
      phaseCharges: PLAYER_CFG.initialPhase,
      sonarCharges: PLAYER_CFG.initialSonar,
      beaconCharges: PLAYER_CFG.initialBeacons,
      warpCooldown: 0,
      inDeadEnd: false,
    },
    explored: null, // Uint8Array: 0 unseen, 1 explored
    visible: null, // Uint8Array: 0 fogged, 1 currently lit
    exploredCount: 0,
    wardens: [],
    beacons: [],
    autoPath: [],
    particles: [],
    popups: [],
    sonarWave: null, // { x, y, timer, duration }
    elapsed: 0,
    floorTime: 0,
    timeRemaining: 95,
    moves: 0,
    floorMoves: 0,
    score: 0,
    combo: 0,
    comboTimer: 0,
    totalShards: 0,
    totalKeys: 0,
    lastClearSummary: null,
    gameOverReason: '',
    shakeTimer: 0,
    flashTimer: 0,
    flashColor: '#ff3b6b',
  };

  function isBlockedForWalk(gx, gy) {
    const lv = state.level;
    if (gx < 0 || gx >= lv.cols || gy < 0 || gy >= lv.rows) return true;
    if (lv.grid[gy * lv.cols + gx] === TILE_WALL) return true;
    const gate = lv.gates.find((g) => g.x === gx && g.y === gy && !g.open);
    if (gate) return true;
    const crumble = lv.crumbles.find((c) => c.x === gx && c.y === gy && c.state === 'broken');
    if (crumble) return true;
    return false;
  }

  function hasLineOfSight(x0, y0, x1, y1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 2;
    if (steps === 0) return true;
    const lv = state.level;
    for (let i = 1; i < steps; i += 1) {
      const sx = Math.round(x0 + (dx * i) / steps);
      const sy = Math.round(y0 + (dy * i) / steps);
      if (sx === x1 && sy === y1) return true;
      if (lv.grid[sy * lv.cols + sx] === TILE_WALL) return false;
    }
    return true;
  }

  function updateVisibility() {
    const lv = state.level;
    state.visible.fill(0);
    const px = Math.round(state.player.vx);
    const py = Math.round(state.player.vy);
    const r = state.sonarWave ? PLAYER_CFG.sonarRadius : PLAYER_CFG.sightRadius;
    const rSq = r * r;
    const minX = Math.max(0, Math.floor(px - r));
    const maxX = Math.min(lv.cols - 1, Math.ceil(px + r));
    const minY = Math.max(0, Math.floor(py - r));
    const maxY = Math.min(lv.rows - 1, Math.ceil(py + r));

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dSq = (x - px) * (x - px) + (y - py) * (y - py);
        if (dSq > rSq) continue;
        const idx = y * lv.cols + x;
        const revealBySonar = state.sonarWave !== null && dSq <= PLAYER_CFG.sonarRadius * PLAYER_CFG.sonarRadius;
        if (!revealBySonar && !hasLineOfSight(px, py, x, y)) continue;
        state.visible[idx] = 1;
        if (state.explored[idx] === 0) {
          state.explored[idx] = 1;
          if (lv.grid[idx] === TILE_FLOOR) {
            state.exploredCount += 1;
          }
        }
      }
    }
  }

  function spawnParticles(wx, wy, color, count = 12, speed = 2.8) {
    for (let i = 0; i < count; i += 1) {
      const ang = rng.next() * Math.PI * 2;
      const spd = (0.35 + rng.next() * 0.85) * speed;
      state.particles.push({
        x: wx,
        y: wy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35 + rng.next() * 0.35,
        maxLife: 0.7,
        size: 2.2 + rng.next() * 2.8,
        color,
      });
    }
  }

  function spawnPopup(wx, wy, text, color) {
    state.popups.push({
      x: wx,
      y: wy - 0.35,
      text,
      color,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  function loadFloor(floorNumber, keepStats = true) {
    const spec = getFloorSpec(floorNumber);
    const level = generateMazeLevel(spec, rng);
    state.floorNumber = floorNumber;
    state.level = level;
    state.explored = new Uint8Array(level.cols * level.rows);
    state.visible = new Uint8Array(level.cols * level.rows);
    state.exploredCount = 0;

    state.player.gx = level.start.x;
    state.player.gy = level.start.y;
    state.player.vx = level.start.x;
    state.player.vy = level.start.y;
    state.player.fromX = level.start.x;
    state.player.fromY = level.start.y;
    state.player.toX = level.start.x;
    state.player.toY = level.start.y;
    state.player.moving = false;
    state.player.moveProgress = 0;
    state.player.dashing = false;
    state.player.invuln = 0;
    state.player.warpCooldown = 0;
    state.player.inDeadEnd = false;

    if (!keepStats) {
      state.player.hearts = PLAYER_CFG.maxHearts;
      state.player.phaseCharges = PLAYER_CFG.initialPhase;
      state.player.sonarCharges = PLAYER_CFG.initialSonar;
      state.player.beaconCharges = PLAYER_CFG.initialBeacons;
      state.elapsed = 0;
      state.moves = 0;
      state.score = 0;
      state.combo = 0;
      state.comboTimer = 0;
      state.totalShards = 0;
      state.totalKeys = 0;
      state.gameOverReason = '';
      state.lastClearSummary = null;
    } else {
      // Replenish +1 sonar and +1 beacon each floor so tools stay active.
      state.player.sonarCharges = Math.min(4, state.player.sonarCharges + 1);
      state.player.beaconCharges = Math.min(6, state.player.beaconCharges + 1);
    }

    state.floorTime = 0;
    state.timeRemaining = spec.timeLimit;
    state.floorMoves = 0;
    state.beacons = [];
    state.autoPath = [];
    state.particles = [];
    state.popups = [];
    state.sonarWave = null;

    state.wardens = level.wardens.map((w) => {
      const p0 = w.waypoints[0];
      const p1 = w.waypoints[1];
      return {
        id: w.id,
        waypoints: w.waypoints,
        segIndex: 0,
        dir: 1,
        t: 0,
        x: p0.x,
        y: p0.y,
        facingX: Math.sign(p1.x - p0.x),
        facingY: Math.sign(p1.y - p0.y),
        speed: w.speed,
        alert: 0,
      };
    });

    updateVisibility();
  }

  function resetRun(startFloor = 1) {
    loadFloor(startFloor, false);
  }

  function findExploredPathTo(targetX, targetY) {
    const lv = state.level;
    const sx = state.player.gx;
    const sy = state.player.gy;
    if (sx === targetX && sy === targetY) return [];
    const targetIdx = targetY * lv.cols + targetX;
    if (lv.grid[targetIdx] !== TILE_FLOOR || state.explored[targetIdx] === 0) return [];
    if (isBlockedForWalk(targetX, targetY)) return [];

    const startIdx = sy * lv.cols + sx;
    const dist = new Int32Array(lv.cols * lv.rows).fill(-1);
    const parent = new Int32Array(lv.cols * lv.rows).fill(-1);
    const queue = [startIdx];
    dist[startIdx] = 0;
    let head = 0;

    while (head < queue.length) {
      const cur = queue[head++];
      if (cur === targetIdx) break;
      const cx = cur % lv.cols;
      const cy = Math.floor(cur / lv.cols);
      for (const d of CARDINALS) {
        const nx = cx + d.dx;
        const ny = cy + d.dy;
        if (nx <= 0 || nx >= lv.cols - 1 || ny <= 0 || ny >= lv.rows - 1) continue;
        const nIdx = ny * lv.cols + nx;
        if (dist[nIdx] !== -1 || state.explored[nIdx] === 0) continue;
        if (isBlockedForWalk(nx, ny)) continue;
        dist[nIdx] = dist[cur] + 1;
        parent[nIdx] = cur;
        queue.push(nIdx);
      }
    }

    if (parent[targetIdx] === -1) return [];
    const path = [];
    let cur = targetIdx;
    while (cur !== startIdx && cur !== -1) {
      path.push({ x: cur % lv.cols, y: Math.floor(cur / lv.cols) });
      cur = parent[cur];
    }
    path.reverse();
    return path;
  }

  function setAutoPathTo(targetX, targetY) {
    const lv = state.level;
    const path = findExploredPathTo(targetX, targetY);
    if (path.length > 0) {
      state.autoPath = path;
      return true;
    }

    // If clicked an adjacent walkable tile (even in fog edge), step right onto it.
    const dx = targetX - state.player.gx;
    const dy = targetY - state.player.gy;
    if (Math.abs(dx) + Math.abs(dy) === 1 && !isBlockedForWalk(targetX, targetY)) {
      state.autoPath = [{ x: targetX, y: targetY }];
      return true;
    }

    // Otherwise navigate to the closest explored walkable tile toward the click.
    let bestTile = null;
    let bestDist = Infinity;
    for (let y = 1; y < lv.rows - 1; y += 1) {
      for (let x = 1; x < lv.cols - 1; x += 1) {
        const idx = y * lv.cols + x;
        if (state.explored[idx] === 0 || isBlockedForWalk(x, y)) continue;
        const d = Math.abs(x - targetX) + Math.abs(y - targetY);
        if (d < bestDist) {
          bestDist = d;
          bestTile = { x, y };
        }
      }
    }
    if (bestTile && (bestTile.x !== state.player.gx || bestTile.y !== state.player.gy)) {
      const frontierPath = findExploredPathTo(bestTile.x, bestTile.y);
      if (frontierPath.length > 0) {
        state.autoPath = frontierPath;
        return true;
      }
    }

    // If already at the frontier closest to the click, step one walkable tile in that direction.
    const tryDirs = Math.abs(dx) >= Math.abs(dy)
      ? [{ x: Math.sign(dx), y: 0 }, { x: 0, y: Math.sign(dy) }]
      : [{ x: 0, y: Math.sign(dy) }, { x: Math.sign(dx), y: 0 }];
    for (const dir of tryDirs) {
      if (dir.x === 0 && dir.y === 0) continue;
      const nx = state.player.gx + dir.x;
      const ny = state.player.gy + dir.y;
      if (!isBlockedForWalk(nx, ny)) {
        state.autoPath = [{ x: nx, y: ny }];
        return true;
      }
    }
    return false;
  }

  function triggerSonar() {
    if (state.player.sonarCharges <= 0 || state.sonarWave) return false;
    state.player.sonarCharges -= 1;
    state.sonarWave = {
      x: state.player.vx,
      y: state.player.vy,
      timer: 0,
      duration: PLAYER_CFG.sonarDuration,
    };
    updateVisibility();
    spawnParticles(state.player.vx, state.player.vy, '#22d3ee', 16, 4.2);
    spawnPopup(state.player.vx, state.player.vy, 'SONAR PING', '#22d3ee');
    return true;
  }

  function triggerBeacon() {
    if (state.player.beaconCharges <= 0) return false;
    const exists = state.beacons.some(
      (b) => b.x === state.player.gx && b.y === state.player.gy
    );
    if (exists) return false;
    state.player.beaconCharges -= 1;
    state.beacons.push({ x: state.player.gx, y: state.player.gy, pulse: 0 });
    spawnParticles(state.player.gx, state.player.gy, '#fde047', 10, 2.0);
    spawnPopup(state.player.gx, state.player.gy, 'BEACON SET', '#fde047');
    return true;
  }

  function triggerPhaseDash(dirX, dirY) {
    const p = state.player;
    if (p.phaseCharges <= 0 || p.moving) return false;
    const dx = dirX !== 0 || dirY !== 0 ? dirX : p.dirX;
    const dy = dirX !== 0 || dirY !== 0 ? dirY : p.dirY;
    if (dx === 0 && dy === 0) return false;
    const lv = state.level;

    // Can phase across a 1-tile wall (landing 2 tiles away) OR sprint 2 tiles along a corridor!
    const x1 = p.gx + dx;
    const y1 = p.gy + dy;
    const x2 = p.gx + dx * 2;
    const y2 = p.gy + dy * 2;

    let dest = null;
    if (!isBlockedForWalk(x2, y2)) {
      dest = { x: x2, y: y2, throughWall: lv.grid[y1 * lv.cols + x1] === TILE_WALL };
    } else if (!isBlockedForWalk(x1, y1)) {
      dest = { x: x1, y: y1, throughWall: false };
    }
    if (!dest) return false;

    p.phaseCharges -= 1;
    p.fromX = p.gx;
    p.fromY = p.gy;
    p.toX = dest.x;
    p.toY = dest.y;
    p.gx = dest.x;
    p.gy = dest.y;
    p.moving = true;
    p.moveProgress = 0;
    p.dashing = true;
    p.dirX = dx;
    p.dirY = dy;
    state.moves += 1;
    state.floorMoves += 1;
    state.autoPath = [];
    spawnParticles(p.fromX, p.fromY, '#34d399', 14, 3.6);
    spawnPopup(dest.x, dest.y, dest.throughWall ? 'PHASE SHIFT!' : 'DASH!', '#34d399');
    return true;
  }

  function handleTileEntry(gx, gy) {
    let events = EVENT_STEP;
    const lv = state.level;
    const p = state.player;

    // Dead-end detection feedback.
    const deadDepth = lv.deadEndScore[gy * lv.cols + gx];
    if (deadDepth >= 2 && !p.inDeadEnd) {
      p.inDeadEnd = true;
      events |= EVENT_DEAD_END;
    } else if (deadDepth === 0) {
      p.inDeadEnd = false;
    }

    // Collect Keys.
    for (const k of lv.keys) {
      if (!k.collected && k.x === gx && k.y === gy) {
        k.collected = true;
        state.totalKeys += 1;
        state.score += SCORING.keyPickup;
        events |= EVENT_KEY;
        spawnParticles(gx, gy, '#38bdf8', 22, 3.8);
        spawnPopup(gx, gy, `KEY SEAL +${SCORING.keyPickup}`, '#38bdf8');
      }
    }

    // Activate Switches.
    for (const sw of lv.switches) {
      if (!sw.activated && sw.x === gx && sw.y === gy) {
        sw.activated = true;
        for (const gate of lv.gates) {
          if (gate.id === sw.id) {
            gate.open = true;
            spawnParticles(gate.x, gate.y, '#22d3ee', 20, 3.5);
          }
        }
        state.score += 120;
        events |= EVENT_SWITCH;
        spawnParticles(gx, gy, '#22d3ee', 16, 3.2);
        spawnPopup(gx, gy, 'GATE UNLOCKED!', '#22d3ee');
      }
    }

    // Collect Pickups.
    for (const item of lv.pickups) {
      if (item.collected || item.x !== gx || item.y !== gy) continue;
      item.collected = true;
      events |= EVENT_PICKUP;
      if (item.kind === 'shard') {
        state.combo += 1;
        state.comboTimer = 7.0;
        state.totalShards += 1;
        const pts = SCORING.shardBase + (state.combo - 1) * 25;
        state.score += pts;
        spawnParticles(gx, gy, '#fbbf24', 12, 2.8);
        spawnPopup(gx, gy, state.combo > 1 ? `+${pts} x${state.combo}` : `+${pts}`, '#fbbf24');
      } else if (item.kind === 'hourglass') {
        state.timeRemaining += SCORING.hourglassTimeBonus;
        state.score += SCORING.hourglassPickup;
        spawnParticles(gx, gy, '#a78bfa', 16, 3.2);
        spawnPopup(gx, gy, `+${SCORING.hourglassTimeBonus}s CHRONO`, '#a78bfa');
      } else if (item.kind === 'phase') {
        p.phaseCharges = Math.min(5, p.phaseCharges + 1);
        state.score += SCORING.phasePickup;
        spawnParticles(gx, gy, '#34d399', 14, 3.0);
        spawnPopup(gx, gy, '+1 PHASE', '#34d399');
      }
    }

    // Warp Pads.
    if (p.warpCooldown <= 0) {
      const warp = lv.warps.find((w) => w.x === gx && w.y === gy);
      if (warp) {
        p.gx = warp.targetX;
        p.gy = warp.targetY;
        p.vx = warp.targetX;
        p.vy = warp.targetY;
        p.fromX = warp.targetX;
        p.fromY = warp.targetY;
        p.toX = warp.targetX;
        p.toY = warp.targetY;
        p.moving = false;
        p.warpCooldown = 1.2;
        state.autoPath = [];
        events |= EVENT_WARP;
        spawnParticles(gx, gy, '#8b5cf6', 14, 3.2);
        spawnParticles(warp.targetX, warp.targetY, '#06b6d4', 18, 3.6);
        spawnPopup(warp.targetX, warp.targetY, 'WARP LINK', '#22d3ee');
      }
    }

    // Check Exit Gate.
    const allKeysCollected = lv.keys.every((k) => k.collected);
    if (allKeysCollected && p.gx === lv.exit.x && p.gy === lv.exit.y) {
      const timeBonus = Math.max(0, Math.round((lv.spec.parSeconds - state.floorTime) * SCORING.parBonusPerSec));
      const exploreRatio = Math.min(1, state.exploredCount / lv.totalWalkable);
      const exploreBonus = Math.round(exploreRatio * SCORING.exploreBonusMax);
      const efficiencyRatio = Math.min(1, lv.optimalLength / Math.max(1, state.floorMoves));
      const efficiencyBonus = Math.round(efficiencyRatio * SCORING.efficiencyBonusMax);
      const totalClearBonus = SCORING.floorClearBase + timeBonus + exploreBonus + efficiencyBonus;
      state.score += totalClearBonus;

      state.lastClearSummary = {
        floor: state.floorNumber,
        name: lv.spec.name,
        floorTime: state.floorTime,
        parSeconds: lv.spec.parSeconds,
        moves: state.floorMoves,
        optimalLength: lv.optimalLength,
        explorePct: Math.round(exploreRatio * 100),
        timeBonus,
        exploreBonus,
        efficiencyBonus,
        totalClearBonus,
        totalScore: state.score,
      };
      spawnParticles(p.gx, p.gy, '#19f0b8', 32, 4.8);
      events |= EVENT_FLOOR_CLEAR;
    }

    return events;
  }

  function applyWardenHit() {
    const p = state.player;
    if (p.invuln > 0) return 0;
    p.hearts = Math.max(0, p.hearts - 1);
    p.invuln = PLAYER_CFG.invulnSeconds;
    state.combo = 0;
    state.timeRemaining = Math.max(0, state.timeRemaining - PLAYER_CFG.hitTimePenalty);
    state.shakeTimer = 0.35;
    state.flashTimer = 0.25;
    state.flashColor = '#ff3b6b';
    spawnParticles(p.vx, p.vy, '#ff3b6b', 20, 4.0);
    spawnPopup(p.vx, p.vy, `-1 HEART (-${PLAYER_CFG.hitTimePenalty}s)`, '#ff4d6d');

    if (p.hearts <= 0) {
      state.gameOverReason = 'Intercepted by a Labyrinth Sentinel';
      return EVENT_HIT | EVENT_GAME_OVER;
    }
    return EVENT_HIT;
  }

  function step(dt, intent) {
    let events = 0;
    const lv = state.level;
    const p = state.player;

    state.elapsed += dt;
    state.floorTime += dt;
    state.timeRemaining = Math.max(0, state.timeRemaining - dt);

    if (state.timeRemaining <= 0) {
      state.gameOverReason = 'Chrono Vault Timer Expired';
      return EVENT_GAME_OVER;
    }

    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.warpCooldown > 0) p.warpCooldown = Math.max(0, p.warpCooldown - dt);
    if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    if (state.flashTimer > 0) state.flashTimer = Math.max(0, state.flashTimer - dt);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 0;
    }

    if (state.sonarWave) {
      state.sonarWave.timer += dt;
      if (state.sonarWave.timer >= state.sonarWave.duration) {
        state.sonarWave = null;
        updateVisibility();
      }
    }

    // Update crumbling floor tiles.
    for (const c of lv.crumbles) {
      if (c.state === 'cracked') {
        c.timer -= dt;
        if (c.timer <= 0) {
          c.state = 'broken';
          c.timer = 4.2;
          spawnParticles(c.x, c.y, '#f97316', 8, 2.2);
        }
      } else if (c.state === 'broken') {
        c.timer -= dt;
        if (c.timer <= 0) {
          c.state = 'solid';
          c.timer = 0;
        }
      }
    }

    // Action triggers (Sonar, Beacon, Dash).
    if (intent.sonar && triggerSonar()) events |= EVENT_SONAR;
    if (intent.beacon && triggerBeacon()) events |= EVENT_BEACON;
    if (intent.dash && triggerPhaseDash(intent.dx, intent.dy)) events |= EVENT_DASH;

    // Manual direction cancels mouse autoPath.
    if (intent.dx !== 0 || intent.dy !== 0) {
      state.autoPath = [];
    }

    // Start next grid step if idle.
    if (!p.moving) {
      let stepX = intent.dx;
      let stepY = intent.dy;
      if (stepX === 0 && stepY === 0 && state.autoPath.length > 0) {
        const nextTile = state.autoPath[0];
        stepX = Math.sign(nextTile.x - p.gx);
        stepY = Math.sign(nextTile.y - p.gy);
      }

      if (stepX !== 0 || stepY !== 0) {
        const tryMove = (dx, dy) => {
          const nx = p.gx + dx;
          const ny = p.gy + dy;
          if (isBlockedForWalk(nx, ny)) return false;
          // Leaving a solid crumbling tile triggers its crack countdown!
          const prevCrumble = lv.crumbles.find((c) => c.x === p.gx && c.y === p.gy && c.state === 'solid');
          if (prevCrumble) {
            prevCrumble.state = 'cracked';
            prevCrumble.timer = 0.45;
          }
          p.fromX = p.gx;
          p.fromY = p.gy;
          p.toX = nx;
          p.toY = ny;
          p.gx = nx;
          p.gy = ny;
          p.dirX = dx;
          p.dirY = dy;
          p.moving = true;
          p.moveProgress = 0;
          p.dashing = false;
          state.moves += 1;
          state.floorMoves += 1;
          if (state.autoPath.length > 0 && state.autoPath[0].x === nx && state.autoPath[0].y === ny) {
            state.autoPath.shift();
          }
          return true;
        };

        if (!tryMove(stepX, stepY)) {
          state.autoPath = [];
        }
      }
    }

    // Advance player interpolation.
    if (p.moving) {
      const speed = p.dashing ? PLAYER_CFG.dashSpeed : PLAYER_CFG.baseSpeed;
      const segDist = Math.max(1, Math.hypot(p.toX - p.fromX, p.toY - p.fromY));
      p.moveProgress += (speed * dt) / segDist;
      if (p.moveProgress >= 1) {
        p.vx = p.toX;
        p.vy = p.toY;
        p.moving = false;
        p.moveProgress = 0;
        p.dashing = false;
        updateVisibility();
        events |= handleTileEntry(p.gx, p.gy);
      } else {
        p.vx = p.fromX + (p.toX - p.fromX) * p.moveProgress;
        p.vy = p.fromY + (p.toY - p.fromY) * p.moveProgress;
        updateVisibility();
      }
    }

    // Update patrolling wardens and check collision/sight cone.
    for (const w of state.wardens) {
      const a = w.waypoints[w.segIndex];
      const nextSeg = w.segIndex + w.dir;
      const b = w.waypoints[nextSeg];
      if (a && b) {
        const segLen = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        w.t += (w.speed * dt) / segLen;
        if (w.t >= 1) {
          w.t = 0;
          w.segIndex = nextSeg;
          if (w.segIndex === w.waypoints.length - 1) w.dir = -1;
          else if (w.segIndex === 0) w.dir = 1;
          const na = w.waypoints[w.segIndex];
          const nb = w.waypoints[w.segIndex + w.dir];
          w.x = na.x;
          w.y = na.y;
          if (nb) {
            w.facingX = Math.sign(nb.x - na.x);
            w.facingY = Math.sign(nb.y - na.y);
          }
        } else {
          w.x = a.x + (b.x - a.x) * w.t;
          w.y = a.y + (b.y - a.y) * w.t;
          w.facingX = Math.sign(b.x - a.x);
          w.facingY = Math.sign(b.y - a.y);
        }
      }

      const distToPlayer = Math.hypot(w.x - p.vx, w.y - p.vy);
      if (distToPlayer < 0.62 && !p.dashing) {
        events |= applyWardenHit();
      }
      w.alert = distToPlayer < 3.2 ? Math.min(1, w.alert + dt * 4) : Math.max(0, w.alert - dt * 2);
    }

    // Update beacons, particles, and floating popups.
    for (const b of state.beacons) b.pulse += dt;
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.92;
      pt.vy *= 0.92;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.popups.length - 1; i >= 0; i -= 1) {
      const pop = state.popups[i];
      pop.y -= dt * 0.75;
      pop.life -= dt;
      if (pop.life <= 0) state.popups.splice(i, 1);
    }

    return events;
  }

  return {
    state,
    resetRun,
    loadFloor,
    step,
    setAutoPathTo,
    triggerSonar,
    triggerBeacon,
    triggerPhaseDash,
    updateVisibility,
  };
}
