// Procedural braided maze generator, topology analyzer, and guaranteed-solvable feature placement.

import { TILE_FLOOR, TILE_WALL } from './config.js';

export const CARDINALS = [
  { dx: 0, dy: -1, name: 'N' },
  { dx: 1, dy: 0, name: 'E' },
  { dx: 0, dy: 1, name: 'S' },
  { dx: -1, dy: 0, name: 'W' },
];

export function cellKey(x, y) {
  return `${x},${y}`;
}

export function bfsDistances(grid, cols, rows, startX, startY, blockedSet = null) {
  const dist = new Int32Array(cols * rows).fill(-1);
  const parent = new Int32Array(cols * rows).fill(-1);
  const startIdx = startY * cols + startX;
  if (grid[startIdx] !== TILE_FLOOR) return { dist, parent };

  const queue = [startIdx];
  dist[startIdx] = 0;
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    const nextDist = dist[cur] + 1;

    for (const dir of CARDINALS) {
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      if (nx <= 0 || nx >= cols - 1 || ny <= 0 || ny >= rows - 1) continue;
      const nIdx = ny * cols + nx;
      if (grid[nIdx] !== TILE_FLOOR || dist[nIdx] !== -1) continue;
      if (blockedSet && blockedSet.has(nIdx)) continue;
      dist[nIdx] = nextDist;
      parent[nIdx] = cur;
      queue.push(nIdx);
    }
  }
  return { dist, parent };
}

export function reconstructPath(parent, cols, startX, startY, endX, endY) {
  const startIdx = startY * cols + startX;
  const endIdx = endY * cols + endX;
  if (startIdx === endIdx) return [{ x: startX, y: startY }];
  if (parent[endIdx] === -1) return [];
  const path = [];
  let cur = endIdx;
  while (cur !== -1) {
    path.push({ x: cur % cols, y: Math.floor(cur / cols) });
    if (cur === startIdx) break;
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

function countFloorNeighbors(grid, cols, x, y) {
  let count = 0;
  for (const d of CARDINALS) {
    if (grid[(y + d.dy) * cols + (x + d.dx)] === TILE_FLOOR) count += 1;
  }
  return count;
}

function computeDeadEndDepths(grid, cols, rows) {
  const deg = new Int8Array(cols * rows);
  const depth = new Int16Array(cols * rows);
  const queue = [];

  for (let y = 1; y < rows - 1; y += 1) {
    for (let x = 1; x < cols - 1; x += 1) {
      const idx = y * cols + x;
      if (grid[idx] !== TILE_FLOOR) continue;
      const d = countFloorNeighbors(grid, cols, x, y);
      deg[idx] = d;
      if (d <= 1) {
        depth[idx] = 1;
        queue.push(idx);
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    for (const dir of CARDINALS) {
      const nx = cx + dir.dx;
      const ny = cy + dir.dy;
      const nIdx = ny * cols + nx;
      if (grid[nIdx] !== TILE_FLOOR || deg[nIdx] <= 1) continue;
      deg[nIdx] -= 1;
      if (deg[nIdx] === 1) {
        depth[nIdx] = depth[cur] + 1;
        queue.push(nIdx);
      }
    }
  }

  // Flip depth so 1 = branch entry, higher = deeper into dead-end toward tip.
  const maxD = new Int16Array(cols * rows);
  for (let y = 1; y < rows - 1; y += 1) {
    for (let x = 1; x < cols - 1; x += 1) {
      const idx = y * cols + x;
      if (depth[idx] > 0) maxD[idx] = depth[idx];
    }
  }
  return maxD;
}

function carvePerfectMaze(cols, rows, rng) {
  const grid = new Uint8Array(cols * rows).fill(TILE_WALL);
  const visited = new Uint8Array(cols * rows);
  const stack = [{ x: 1, y: 1, lastDir: -1 }];
  grid[1 * cols + 1] = TILE_FLOOR;
  visited[1 * cols + 1] = 1;

  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const choices = [];
    for (let i = 0; i < CARDINALS.length; i += 1) {
      const d = CARDINALS[i];
      const nx = top.x + d.dx * 2;
      const ny = top.y + d.dy * 2;
      if (nx > 0 && nx < cols - 1 && ny > 0 && ny < rows - 1 && !visited[ny * cols + nx]) {
        choices.push({ i, d, nx, ny });
      }
    }
    if (choices.length === 0) {
      stack.pop();
      continue;
    }

    // Slight corridor straightness bias so paths feel architectural and legible.
    let picked = null;
    const straight = choices.find((c) => c.i === top.lastDir);
    if (straight && rng.next() < 0.48) {
      picked = straight;
    } else {
      picked = rng.pick(choices);
    }

    grid[(top.y + picked.d.dy) * cols + (top.x + picked.d.dx)] = TILE_FLOOR;
    grid[picked.ny * cols + picked.nx] = TILE_FLOOR;
    visited[picked.ny * cols + picked.nx] = 1;
    stack.push({ x: picked.nx, y: picked.ny, lastDir: picked.i });
  }
  return grid;
}

function braidDeadEnds(grid, cols, rows, rng, braidRate) {
  const candidates = [];
  for (let y = 1; y < rows - 1; y += 2) {
    for (let x = 1; x < cols - 1; x += 2) {
      if (countFloorNeighbors(grid, cols, x, y) === 1) {
        candidates.push({ x, y });
      }
    }
  }
  const shuffled = rng.shuffle(candidates);
  const target = Math.floor(shuffled.length * braidRate);
  let opened = 0;
  const addedPassages = [];

  for (const cell of shuffled) {
    if (opened >= target) break;
    if (countFloorNeighbors(grid, cols, cell.x, cell.y) !== 1) continue;
    const wallChoices = [];
    for (const d of CARDINALS) {
      const wx = cell.x + d.dx;
      const wy = cell.y + d.dy;
      const nx = cell.x + d.dx * 2;
      const ny = cell.y + d.dy * 2;
      if (nx <= 0 || nx >= cols - 1 || ny <= 0 || ny >= rows - 1) continue;
      if (grid[wy * cols + wx] === TILE_WALL && grid[ny * cols + nx] === TILE_FLOOR) {
        wallChoices.push({ wx, wy, nx, ny });
      }
    }
    if (wallChoices.length > 0) {
      const pick = rng.pick(wallChoices);
      grid[pick.wy * cols + pick.wx] = TILE_FLOOR;
      addedPassages.push({ x: pick.wx, y: pick.wy });
      opened += 1;
    }
  }
  return addedPassages;
}

function buildWardenPatrols(grid, cols, rows, distFromStart, rng, count, speed, occupied) {
  const patrols = [];
  const floorCells = [];
  for (let y = 1; y < rows - 1; y += 1) {
    for (let x = 1; x < cols - 1; x += 1) {
      const idx = y * cols + x;
      if (grid[idx] !== TILE_FLOOR) continue;
      if (distFromStart[idx] < 7) continue;
      if (occupied.has(idx)) continue;
      floorCells.push({ x, y });
    }
  }

  for (const start of rng.shuffle(floorCells)) {
    if (patrols.length >= count) break;
    const tooClose = patrols.some(
      (p) => Math.abs(p.waypoints[0].x - start.x) + Math.abs(p.waypoints[0].y - start.y) < 5
    );
    if (tooClose) continue;

    // Build a connected 4-to-7 tile patrol route from this anchor.
    const waypoints = [{ x: start.x, y: start.y }];
    let cx = start.x;
    let cy = start.y;
    let prevDir = null;

    for (let step = 0; step < 6; step += 1) {
      const dirs = rng.shuffle(CARDINALS);
      let nextStep = null;
      for (const d of dirs) {
        if (prevDir && d.dx === -prevDir.dx && d.dy === -prevDir.dy) continue;
        const nx = cx + d.dx;
        const ny = cy + d.dy;
        const idx = ny * cols + nx;
        if (grid[idx] !== TILE_FLOOR || distFromStart[idx] < 5) continue;
        if (waypoints.some((w) => w.x === nx && w.y === ny)) continue;
        nextStep = { x: nx, y: ny, d };
        break;
      }
      if (!nextStep) break;
      waypoints.push({ x: nextStep.x, y: nextStep.y });
      cx = nextStep.x;
      cy = nextStep.y;
      prevDir = nextStep.d;
    }

    if (waypoints.length >= 3) {
      patrols.push({
        id: patrols.length + 1,
        waypoints,
        speed,
      });
    }
  }
  return patrols;
}

export function generateMazeLevel(spec, rng) {
  const { cols, rows } = spec;
  const grid = carvePerfectMaze(cols, rows, rng);
  const shortcutPassages = braidDeadEnds(grid, cols, rows, rng, spec.braidRate);

  const start = { x: 1, y: 1 };
  const { dist, parent } = bfsDistances(grid, cols, rows, start.x, start.y);

  // Pick Exit at the farthest reachable odd cell.
  let exit = { x: cols - 2, y: rows - 2 };
  let maxDist = -1;
  for (let y = 1; y < rows - 1; y += 2) {
    for (let x = 1; x < cols - 1; x += 2) {
      const d = dist[y * cols + x];
      if (d > maxDist) {
        maxDist = d;
        exit = { x, y };
      }
    }
  }

  const optimalPath = reconstructPath(parent, cols, start.x, start.y, exit.x, exit.y);
  const deadEndScore = computeDeadEndDepths(grid, cols, rows);

  const occupied = new Set([start.y * cols + start.x, exit.y * cols + exit.x]);

  // Collect candidate floor cells sorted by distance and branch diversity.
  const oddCells = [];
  for (let y = 1; y < rows - 1; y += 2) {
    for (let x = 1; x < cols - 1; x += 2) {
      const idx = y * cols + x;
      if (occupied.has(idx) || dist[idx] < 4) continue;
      oddCells.push({ x, y, idx, dist: dist[idx], dead: deadEndScore[idx] > 0 });
    }
  }

  // Place Key Seals well spread apart across the maze.
  const keys = [];
  const keyPool = rng.shuffle(oddCells.filter((c) => c.dist >= Math.floor(maxDist * 0.3)));
  for (const c of keyPool) {
    if (keys.length >= spec.keys) break;
    const wellSpaced = keys.every(
      (k) => Math.abs(k.x - c.x) + Math.abs(k.y - c.y) >= 6
    );
    if (!wellSpaced && keys.length > 0) continue;
    keys.push({ id: keys.length + 1, x: c.x, y: c.y, collected: false });
    occupied.add(c.idx);
  }
  // Fallback if tight grid didn't satisfy spacing.
  for (const c of keyPool) {
    if (keys.length >= spec.keys) break;
    if (occupied.has(c.idx)) continue;
    keys.push({ id: keys.length + 1, x: c.x, y: c.y, collected: false });
    occupied.add(c.idx);
  }

  // Place Switch + Shortcut Laser Gates on braided loop passages (guaranteed zero softlock!).
  const gates = [];
  const switches = [];
  const optimalSet = new Set(optimalPath.map((p) => p.y * cols + p.x));
  const gateCandidates = rng.shuffle(
    shortcutPassages.filter((p) => !occupied.has(p.y * cols + p.x))
  );
  for (const g of gateCandidates) {
    if (gates.length >= spec.gates) break;
    const gIdx = g.y * cols + g.x;
    // Verify maze remains 100% solvable even if this gate starts closed.
    const testBlocked = new Set([...gates.map((x) => x.y * cols + x.x), gIdx]);
    const check = bfsDistances(grid, cols, rows, start.x, start.y, testBlocked);
    if (check.dist[exit.y * cols + exit.x] === -1) continue;
    if (keys.some((k) => check.dist[k.y * cols + k.x] === -1)) continue;

    // Place matching switch on a reachable tile before/away from gate.
    const swPool = rng.shuffle(
      oddCells.filter(
        (c) => !occupied.has(c.idx) && check.dist[c.idx] >= 3 && check.dist[c.idx] <= Math.floor(maxDist * 0.65)
      )
    );
    if (swPool.length === 0) continue;
    const sw = swPool[0];
    const groupId = gates.length + 1;
    gates.push({ id: groupId, x: g.x, y: g.y, open: false });
    switches.push({ id: groupId, x: sw.x, y: sw.y, activated: false });
    occupied.add(gIdx);
    occupied.add(sw.idx);
  }

  // Place Warp Pads (linked teleport pairs across distant wings).
  const warps = [];
  const warpPool = rng.shuffle(oddCells.filter((c) => !occupied.has(c.idx) && c.dist >= 5));
  for (let w = 0; w < spec.warps; w += 1) {
    const a = warpPool.find((c) => !occupied.has(c.idx));
    if (!a) break;
    const b = warpPool.find(
      (c) => !occupied.has(c.idx) && c.idx !== a.idx && Math.abs(c.x - a.x) + Math.abs(c.y - a.y) >= 10
    );
    if (!b) break;
    const pairId = w + 1;
    warps.push({ id: `w${pairId}a`, pairId, x: a.x, y: a.y, targetX: b.x, targetY: b.y });
    warps.push({ id: `w${pairId}b`, pairId, x: b.x, y: b.y, targetX: a.x, targetY: a.y });
    occupied.add(a.idx);
    occupied.add(b.idx);
  }

  // Place Crumbling Floor Tiles (on non-critical or loop-friendly cells; they crack & reform after 4.5s).
  const crumbles = [];
  const crumbleCandidates = rng.shuffle(
    oddCells.filter((c) => !occupied.has(c.idx) && !optimalSet.has(c.idx) && c.dist >= 4)
  );
  for (const c of crumbleCandidates) {
    if (crumbles.length >= spec.crumbles) break;
    crumbles.push({ x: c.x, y: c.y, state: 'solid', timer: 0 });
    occupied.add(c.idx);
  }

  // Place Pickups (Hourglasses, Phase Cells, Amber Shards) — favoring dead ends and detours!
  const pickups = [];
  const pickupPool = oddCells
    .filter((c) => !occupied.has(c.idx))
    .sort((a, b) => Number(b.dead) - Number(a.dead));

  const deadPool = rng.shuffle(pickupPool.filter((c) => c.dead));
  const openPool = rng.shuffle(pickupPool.filter((c) => !c.dead));
  const orderedPickups = [...deadPool, ...openPool];

  let placedHours = 0;
  let placedPhase = 0;
  let placedShards = 0;
  for (const c of orderedPickups) {
    if (occupied.has(c.idx)) continue;
    if (placedHours < spec.hourglasses) {
      pickups.push({ id: pickups.length + 1, kind: 'hourglass', x: c.x, y: c.y, collected: false });
      occupied.add(c.idx);
      placedHours += 1;
    } else if (placedPhase < spec.phasePickups) {
      pickups.push({ id: pickups.length + 1, kind: 'phase', x: c.x, y: c.y, collected: false });
      occupied.add(c.idx);
      placedPhase += 1;
    } else if (placedShards < spec.shards) {
      pickups.push({ id: pickups.length + 1, kind: 'shard', x: c.x, y: c.y, collected: false });
      occupied.add(c.idx);
      placedShards += 1;
    } else {
      break;
    }
  }

  const wardens = buildWardenPatrols(
    grid,
    cols,
    rows,
    dist,
    rng,
    spec.wardens,
    spec.wardenSpeed,
    occupied
  );

  let totalWalkable = 0;
  for (let i = 0; i < grid.length; i += 1) {
    if (grid[i] === TILE_FLOOR) totalWalkable += 1;
  }

  return {
    spec,
    cols,
    rows,
    grid,
    start,
    exit,
    optimalLength: Math.max(1, optimalPath.length - 1),
    optimalPath,
    deadEndScore,
    totalWalkable,
    keys,
    gates,
    switches,
    warps,
    crumbles,
    pickups,
    wardens,
  };
}
