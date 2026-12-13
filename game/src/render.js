// High-contrast 2D Canvas renderer for the maze, lighting, minimap, HUD sidebar, and overlays.

import {
  GAME_TITLE,
  PALETTE,
  PLAYER_CFG,
  SCREEN_CLEAR,
  SCREEN_OVER,
  SCREEN_PAUSED,
  SCREEN_PLAY,
  SCREEN_TITLE,
  TILE_FLOOR,
  TILE_WALL,
} from './config.js';
import {
  UI_BEACON,
  UI_CONFIRM,
  UI_DASH,
  UI_MUTE,
  UI_PAUSE,
  UI_RESTART,
  UI_SONAR,
} from './input.js';

function formatClock(seconds) {
  const s = Math.max(0, seconds);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawDiamond(ctx, cx, cy, r) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.85, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.85, cy);
  ctx.closePath();
}

function drawHeart(ctx, cx, cy, size, filled) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.35);
  ctx.bezierCurveTo(-size * 0.9, -size * 0.25, -size * 0.55, -size * 0.95, 0, -size * 0.35);
  ctx.bezierCurveTo(size * 0.55, -size * 0.95, size * 0.9, -size * 0.25, 0, size * 0.35);
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = PALETTE.accentRed;
    ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(255, 77, 109, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

export function createRenderer(canvas, layoutState) {
  const ctx = canvas.getContext('2d');
  let width = 1280;
  let height = 720;

  function resizeIfNeeded() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(640, Math.round(rect.width || window.innerWidth));
    const cssH = Math.max(480, Math.round(rect.height || window.innerHeight));
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    width = cssW;
    height = cssH;
  }

  function computeLayout(level) {
    const sideW = Math.max(296, Math.min(352, Math.round(width * 0.275)));
    const pad = 18;
    const playAreaW = width - sideW - pad * 3;
    const playAreaH = height - pad * 2;
    const tileSize = Math.floor(Math.min(playAreaW / level.cols, playAreaH / level.rows));
    const mazeW = tileSize * level.cols;
    const mazeH = tileSize * level.rows;
    const boardX = Math.round(pad + (playAreaW - mazeW) / 2);
    const boardY = Math.round(pad + (playAreaH - mazeH) / 2);
    const sideX = width - sideW - pad;

    layoutState.board = {
      x: boardX,
      y: boardY,
      w: mazeW,
      h: mazeH,
      tileSize,
      cols: level.cols,
      rows: level.rows,
    };
    layoutState.sidebar = {
      x: sideX,
      y: pad,
      w: sideW,
      h: height - pad * 2,
    };
  }

  function drawMaze(world, timeNow, hoverTile) {
    const lv = world.level;
    const { x: bx, y: by, tileSize: ts } = layoutState.board;
    const p = world.player;

    // Subtle camera screen-shake on sentinel hit.
    ctx.save();
    if (world.shakeTimer > 0) {
      const mag = world.shakeTimer * 18;
      ctx.translate(
        Math.sin(timeNow * 55) * mag,
        Math.cos(timeNow * 48) * mag
      );
    }

    // Outer maze frame glow.
    drawRoundedRect(ctx, bx - 6, by - 6, layoutState.board.w + 12, layoutState.board.h + 12, 10);
    ctx.fillStyle = '#090f1d';
    ctx.fill();
    ctx.strokeStyle = world.player.inDeadEnd ? 'rgba(249, 115, 22, 0.65)' : '#1e3254';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw floors & walls per cell.
    const wallBevel = Math.max(2, Math.round(ts * 0.16));
    for (let y = 0; y < lv.rows; y += 1) {
      for (let x = 0; x < lv.cols; x += 1) {
        const idx = y * lv.cols + x;
        const px = bx + x * ts;
        const py = by + y * ts;
        const isWall = lv.grid[idx] === TILE_WALL;
        const isExp = world.explored[idx] === 1;
        const isVis = world.visible[idx] === 1;

        if (!isWall) {
          if (!isExp) {
            ctx.fillStyle = PALETTE.floorUnseen;
            ctx.fillRect(px, py, ts, ts);
          } else {
            ctx.fillStyle = isVis ? PALETTE.floorLit : PALETTE.floorBase;
            ctx.fillRect(px, py, ts, ts);
            ctx.strokeStyle = PALETTE.floorGrid;
            ctx.lineWidth = 1;
            ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);

            if (lv.deadEndScore[idx] >= 2 && isVis) {
              ctx.fillStyle = 'rgba(249, 115, 22, 0.06)';
              ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2);
            }
          }
        } else {
          if (!isExp) {
            // Veiled blueprint wall silhouette so maze structure stays readable.
            ctx.fillStyle = '#182744';
            ctx.fillRect(px, py, ts, ts);
            ctx.strokeStyle = 'rgba(98, 142, 214, 0.30)';
            ctx.lineWidth = 1;
            ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);
          } else {
            ctx.fillStyle = PALETTE.wallSide;
            ctx.fillRect(px, py, ts, ts);
            ctx.fillStyle = isVis ? '#324a76' : PALETTE.wallTop;
            ctx.fillRect(px + 1, py + 1, ts - 2, Math.max(2, ts - wallBevel));
            ctx.fillStyle = isVis ? '#6c92d4' : PALETTE.wallHighlight;
            ctx.fillRect(px + 1, py + 1, ts - 2, 2);
          }
        }
      }
    }

    // Draw Crumbling Tiles.
    for (const c of lv.crumbles) {
      const idx = c.y * lv.cols + c.x;
      if (!world.explored[idx]) continue;
      const cx = bx + c.x * ts;
      const cy = by + c.y * ts;
      if (c.state === 'solid') {
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx + ts * 0.2, cy + ts * 0.25);
        ctx.lineTo(cx + ts * 0.5, cy + ts * 0.55);
        ctx.lineTo(cx + ts * 0.8, cy + ts * 0.3);
        ctx.moveTo(cx + ts * 0.5, cy + ts * 0.55);
        ctx.lineTo(cx + ts * 0.35, cy + ts * 0.8);
        ctx.stroke();
      } else if (c.state === 'cracked') {
        ctx.fillStyle = 'rgba(249, 115, 22, 0.35)';
        ctx.fillRect(cx + 2, cy + 2, ts - 4, ts - 4);
      } else {
        ctx.fillStyle = '#05070d';
        ctx.fillRect(cx + 2, cy + 2, ts - 4, ts - 4);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx + 3, cy + 3, ts - 6, ts - 6);
      }
    }

    // Draw Warp Pads.
    for (const w of lv.warps) {
      const idx = w.y * lv.cols + w.x;
      if (!world.explored[idx]) continue;
      const cx = bx + (w.x + 0.5) * ts;
      const cy = by + (w.y + 0.5) * ts;
      const col = w.pairId === 1 ? PALETTE.warpA : PALETTE.warpB;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(timeNow * 2.2);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.32, 0, Math.PI * 1.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, ts * 0.18, Math.PI, Math.PI * 2.4);
      ctx.stroke();
      ctx.restore();
    }

    // Draw Switches & Laser Gates.
    for (const sw of lv.switches) {
      const idx = sw.y * lv.cols + sw.x;
      if (!world.explored[idx]) continue;
      const cx = bx + (sw.x + 0.5) * ts;
      const cy = by + (sw.y + 0.5) * ts;
      ctx.fillStyle = sw.activated ? 'rgba(34, 211, 238, 0.25)' : 'rgba(244, 63, 94, 0.25)';
      ctx.strokeStyle = sw.activated ? PALETTE.switchColor : PALETTE.gateColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, ts * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    for (const g of lv.gates) {
      if (g.open) continue;
      const idx = g.y * lv.cols + g.x;
      if (!world.explored[idx]) continue;
      const px = bx + g.x * ts;
      const py = by + g.y * ts;
      ctx.fillStyle = 'rgba(244, 63, 94, 0.24)';
      ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
      ctx.strokeStyle = PALETTE.gateColor;
      ctx.lineWidth = 2.5;
      for (let b = 0.25; b <= 0.75; b += 0.25) {
        ctx.beginPath();
        ctx.moveTo(px + ts * b, py + 3);
        ctx.lineTo(px + ts * b, py + ts - 3);
        ctx.stroke();
      }
    }

    // Draw Mouse Auto-Path & Hover Tile Preview.
    if (world.autoPath.length > 0) {
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(bx + (p.vx + 0.5) * ts, by + (p.vy + 0.5) * ts);
      for (const step of world.autoPath) {
        ctx.lineTo(bx + (step.x + 0.5) * ts, by + (step.y + 0.5) * ts);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (hoverTile && lv.grid[hoverTile.y * lv.cols + hoverTile.x] === TILE_FLOOR) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx + hoverTile.x * ts + 2, by + hoverTile.y * ts + 2, ts - 4, ts - 4);
    }

    // Draw Dropped Beacons.
    for (const b of world.beacons) {
      const cx = bx + (b.x + 0.5) * ts;
      const cy = by + (b.y + 0.5) * ts;
      const pulse = 0.5 + 0.5 * Math.sin(b.pulse * 4);
      ctx.fillStyle = `rgba(253, 224, 71, ${0.22 + pulse * 0.2})`;
      ctx.beginPath();
      ctx.arc(cx, cy, ts * (0.28 + pulse * 0.08), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.beaconColor;
      ctx.beginPath();
      ctx.arc(cx, cy, ts * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw Start pad marker.
    {
      const sx = bx + (lv.start.x + 0.5) * ts;
      const sy = by + (lv.start.y + 0.5) * ts;
      ctx.strokeStyle = 'rgba(139, 163, 199, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx - ts * 0.26, sy - ts * 0.26, ts * 0.52, ts * 0.52);
    }

    // Draw Exit Gate (ALWAYS subtly beacon-marked so the goal reads even through mist!).
    {
      const allKeys = lv.keys.every((k) => k.collected);
      const ex = bx + (lv.exit.x + 0.5) * ts;
      const ey = by + (lv.exit.y + 0.5) * ts;
      const pulse = 0.5 + 0.5 * Math.sin(timeNow * 4.5);
      const col = allKeys ? PALETTE.exitReady : PALETTE.exitLocked;

      const grad = ctx.createRadialGradient(ex, ey, ts * 0.08, ex, ey, ts * (0.72 + pulse * 0.16));
      grad.addColorStop(0, allKeys ? 'rgba(25, 240, 184, 0.58)' : 'rgba(245, 158, 11, 0.42)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ex, ey, ts * 0.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(timeNow * (allKeys ? 1.8 : 0.6));
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-ts * 0.27, -ts * 0.27, ts * 0.54, ts * 0.54);
      ctx.restore();

      ctx.fillStyle = col;
      drawDiamond(ctx, ex, ey, ts * 0.18);
      ctx.fill();

      if (ts >= 20) {
        ctx.font = `700 ${Math.max(9, Math.round(ts * 0.26))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = col;
        ctx.fillText(allKeys ? 'EXIT' : 'LOCKED', ex, ey - ts * 0.42);
      }
    }

    // Draw Pickups (Keys, Shards, Hourglasses, Phase Cells).
    for (const k of lv.keys) {
      if (k.collected) continue;
      const idx = k.y * lv.cols + k.x;
      if (!world.explored[idx] && !world.sonarWave) continue;
      const kx = bx + (k.x + 0.5) * ts;
      const ky = by + (k.y + 0.5) * ts + Math.sin(timeNow * 3.5 + k.id) * 2;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.beginPath();
      ctx.arc(kx, ky, ts * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.keyColor;
      drawDiamond(ctx, kx, ky, ts * 0.26);
      ctx.fill();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    for (const item of lv.pickups) {
      if (item.collected) continue;
      const idx = item.y * lv.cols + item.x;
      if (!world.explored[idx]) continue;
      const ix = bx + (item.x + 0.5) * ts;
      const iy = by + (item.y + 0.5) * ts + Math.sin(timeNow * 4 + item.id) * 1.5;

      if (item.kind === 'shard') {
        ctx.fillStyle = PALETTE.shardColor;
        drawDiamond(ctx, ix, iy, ts * 0.19);
        ctx.fill();
      } else if (item.kind === 'hourglass') {
        ctx.fillStyle = PALETTE.hourglassColor;
        ctx.beginPath();
        ctx.moveTo(ix - ts * 0.18, iy - ts * 0.22);
        ctx.lineTo(ix + ts * 0.18, iy - ts * 0.22);
        ctx.lineTo(ix - ts * 0.18, iy + ts * 0.22);
        ctx.lineTo(ix + ts * 0.18, iy + ts * 0.22);
        ctx.closePath();
        ctx.fill();
      } else if (item.kind === 'phase') {
        ctx.strokeStyle = PALETTE.phaseColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ix, iy, ts * 0.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = PALETTE.phaseColor;
        ctx.beginPath();
        ctx.arc(ix, iy, ts * 0.09, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Draw Patrolling Wardens + Sight Cones.
    for (const w of world.wardens) {
      const gx = Math.round(w.x);
      const gy = Math.round(w.y);
      const idx = gy * lv.cols + gx;
      const isRevealed = world.visible[idx] === 1 || world.sonarWave !== null;
      if (!isRevealed) continue;

      const wx = bx + (w.x + 0.5) * ts;
      const wy = by + (w.y + 0.5) * ts;
      const angle = Math.atan2(w.facingY, w.facingX);

      // Sight cone.
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(angle);
      ctx.fillStyle = w.alert > 0.3 ? 'rgba(255, 59, 107, 0.34)' : PALETTE.wardenCone;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, ts * 2.1, -0.45, 0.45);
      ctx.closePath();
      ctx.fill();

      // Sentinel chassis.
      ctx.fillStyle = PALETTE.wardenColor;
      ctx.beginPath();
      ctx.moveTo(ts * 0.34, 0);
      ctx.lineTo(-ts * 0.24, -ts * 0.26);
      ctx.lineTo(-ts * 0.14, 0);
      ctx.lineTo(-ts * 0.24, ts * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff1f2';
      ctx.beginPath();
      ctx.arc(ts * 0.08, 0, ts * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw Sonar Wave ring.
    if (world.sonarWave) {
      const sw = world.sonarWave;
      const progress = sw.timer / sw.duration;
      const r = ts * (1 + progress * PLAYER_CFG.sonarRadius);
      ctx.strokeStyle = `rgba(34, 211, 238, ${Math.max(0, 0.85 * (1 - progress))})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bx + (sw.x + 0.5) * ts, by + (sw.y + 0.5) * ts, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw Player Lantern Aura, Compass Pointer, and Explorer Avatar.
    {
      const px = bx + (p.vx + 0.5) * ts;
      const py = by + (p.vy + 0.5) * ts;
      const lantern = ctx.createRadialGradient(px, py, ts * 0.2, px, py, ts * PLAYER_CFG.sightRadius);
      lantern.addColorStop(0, 'rgba(255, 207, 72, 0.2)');
      lantern.addColorStop(0.5, 'rgba(255, 160, 48, 0.07)');
      lantern.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = lantern;
      ctx.beginPath();
      ctx.arc(px, py, ts * PLAYER_CFG.sightRadius, 0, Math.PI * 2);
      ctx.fill();

      // Compass tick pointing to nearest remaining Key or unlocked Exit.
      const nextKey = lv.keys.find((k) => !k.collected);
      const target = nextKey || lv.exit;
      const ang = Math.atan2(target.y - p.vy, target.x - p.vx);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = nextKey ? PALETTE.keyColor : PALETTE.exitReady;
      ctx.beginPath();
      ctx.moveTo(ts * 0.56, 0);
      ctx.lineTo(ts * 0.42, -ts * 0.11);
      ctx.lineTo(ts * 0.42, ts * 0.11);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const blink = p.invuln > 0 && Math.floor(timeNow * 18) % 2 === 0;
      if (!blink) {
        ctx.fillStyle = p.dashing ? '#34d399' : PALETTE.playerGlow;
        ctx.beginPath();
        ctx.arc(px, py, ts * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.dashing ? '#a7f3d0' : PALETTE.playerCore;
        ctx.beginPath();
        ctx.arc(px, py, ts * 0.22, 0, Math.PI * 2);
        ctx.fill();
        // Facing visor dot.
        ctx.fillStyle = '#0f1729';
        ctx.beginPath();
        ctx.arc(px + p.dirX * ts * 0.1, py + p.dirY * ts * 0.1, ts * 0.07, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Draw Particles & Popups.
    for (const pt of world.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(bx + (pt.x + 0.5) * ts, by + (pt.y + 0.5) * ts, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    for (const pop of world.popups) {
      const alpha = Math.max(0, pop.life / pop.maxLife);
      ctx.globalAlpha = alpha;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillStyle = '#060a12';
      ctx.fillText(pop.text, bx + (pop.x + 0.5) * ts + 1, by + (pop.y + 0.5) * ts + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, bx + (pop.x + 0.5) * ts, by + (pop.y + 0.5) * ts);
    }
    ctx.globalAlpha = 1;

    // Damage / Dead-end subtle edge flash.
    if (world.flashTimer > 0) {
      ctx.fillStyle = 'rgba(255, 59, 107, 0.22)';
      ctx.fillRect(bx, by, layoutState.board.w, layoutState.board.h);
    }
    if (p.inDeadEnd) {
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fb923c';
      ctx.fillText('DEAD-END BRANCH', bx + 10, by + 18);
    }

    ctx.restore();
  }

  function drawMinimap(world, mx, my, mw, mh, timeNow) {
    const lv = world.level;
    const p = world.player;

    drawRoundedRect(ctx, mx, my, mw, mh, 8);
    ctx.fillStyle = '#070c17';
    ctx.fill();
    ctx.strokeStyle = '#203252';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const cell = Math.floor(Math.min((mw - 16) / lv.cols, (mh - 16) / lv.rows));
    const mapW = cell * lv.cols;
    const mapH = cell * lv.rows;
    const ox = Math.round(mx + (mw - mapW) / 2);
    const oy = Math.round(my + (mh - mapH) / 2);

    for (let y = 0; y < lv.rows; y += 1) {
      for (let x = 0; x < lv.cols; x += 1) {
        const idx = y * lv.cols + x;
        if (world.explored[idx] === 0) continue;
        if (lv.grid[idx] === TILE_WALL) {
          ctx.fillStyle = '#334c7a';
        } else {
          ctx.fillStyle = world.visible[idx] ? '#1f3358' : '#132038';
        }
        ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
      }
    }

    // Keys on minimap (if explored or sonar active).
    for (const k of lv.keys) {
      if (k.collected) continue;
      if (world.explored[k.y * lv.cols + k.x] || world.sonarWave) {
        ctx.fillStyle = PALETTE.keyColor;
        ctx.fillRect(ox + k.x * cell + 1, oy + k.y * cell + 1, Math.max(3, cell - 2), Math.max(3, cell - 2));
      }
    }

    // Beacons on minimap.
    for (const b of world.beacons) {
      ctx.fillStyle = PALETTE.beaconColor;
      ctx.fillRect(ox + b.x * cell + 1, oy + b.y * cell + 1, Math.max(2, cell - 2), Math.max(2, cell - 2));
    }

    // Visible wardens on minimap.
    for (const w of world.wardens) {
      const gx = Math.round(w.x);
      const gy = Math.round(w.y);
      if (world.visible[gy * lv.cols + gx] || world.sonarWave) {
        ctx.fillStyle = PALETTE.wardenColor;
        ctx.beginPath();
        ctx.arc(ox + (w.x + 0.5) * cell, oy + (w.y + 0.5) * cell, Math.max(2.5, cell * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Exit Gate marker on minimap (always pulses softly so you know target wing).
    const allKeys = lv.keys.every((k) => k.collected);
    const pulse = 0.6 + 0.4 * Math.sin(timeNow * 5);
    ctx.fillStyle = allKeys ? PALETTE.exitReady : PALETTE.exitLocked;
    ctx.globalAlpha = world.explored[lv.exit.y * lv.cols + lv.exit.x] ? 1 : 0.45 * pulse + 0.25;
    ctx.beginPath();
    ctx.arc(
      ox + (lv.exit.x + 0.5) * cell,
      oy + (lv.exit.y + 0.5) * cell,
      Math.max(3, cell * 0.48),
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.globalAlpha = 1;

    // Player live marker.
    ctx.fillStyle = PALETTE.playerCore;
    ctx.beginPath();
    ctx.arc(
      ox + (p.vx + 0.5) * cell,
      oy + (p.vy + 0.5) * cell,
      Math.max(3.2, cell * 0.52),
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  function drawButton(x, y, w, h, label, sublabel, accent, action, enabled = true) {
    drawRoundedRect(ctx, x, y, w, h, 8);
    ctx.fillStyle = enabled ? '#131d33' : '#0b1120';
    ctx.fill();
    ctx.strokeStyle = enabled ? accent : '#1d2b45';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillStyle = enabled ? PALETTE.textPrimary : '#536888';
    ctx.fillText(label, x + 10, y + 18);

    if (sublabel) {
      ctx.textAlign = 'right';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillStyle = enabled ? accent : '#536888';
      ctx.fillText(sublabel, x + w - 10, y + 18);
    }

    layoutState.buttons.push({ x, y, w, h, action });
  }

  function drawSidebar(world, screen, bestScore, muted, timeNow) {
    const { x: sx, y: sy, w: sw, h: sh } = layoutState.sidebar;
    const lv = world.level;
    const p = world.player;

    drawRoundedRect(ctx, sx, sy, sw, sh, 12);
    ctx.fillStyle = PALETTE.panelBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const pad = 14;
    const innerW = sw - pad * 2;
    let cy = sy + pad;

    // Header: Title + Floor Badge.
    ctx.textAlign = 'left';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.accentGold;
    ctx.fillText(GAME_TITLE, sx + pad, cy + 14);

    ctx.textAlign = 'right';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.accentCyan;
    ctx.fillText(`BEST ${bestScore.toLocaleString('en-US')}`, sx + sw - pad, cy + 14);

    cy += 24;
    ctx.textAlign = 'left';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(`FLOOR ${world.floorNumber} · ${lv.spec.name.toUpperCase()}`, sx + pad, cy + 10);

    cy += 22;

    // Stats 2x2 Grid (Time, Moves, Score, Hearts/Keys).
    const boxW = Math.floor((innerW - 8) / 2);
    const boxH = 52;

    // Timer Box.
    drawRoundedRect(ctx, sx + pad, cy, boxW, boxH, 8);
    ctx.fillStyle = '#090f1d';
    ctx.fill();
    ctx.strokeStyle = world.timeRemaining < 20 ? PALETTE.accentRed : '#1e3050';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText('TIME LEFT', sx + pad + 10, cy + 15);
    ctx.font = '800 20px ui-monospace, monospace';
    ctx.fillStyle = world.timeRemaining < 20 ? PALETTE.accentRed : PALETTE.textPrimary;
    ctx.fillText(formatClock(world.timeRemaining), sx + pad + 10, cy + 39);

    // Moves Box.
    const mx2 = sx + pad + boxW + 8;
    drawRoundedRect(ctx, mx2, cy, boxW, boxH, 8);
    ctx.fillStyle = '#090f1d';
    ctx.fill();
    ctx.strokeStyle = '#1e3050';
    ctx.stroke();
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText('MOVES (FLOOR)', mx2 + 10, cy + 15);
    ctx.font = '800 20px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.accentCyan;
    ctx.fillText(`${world.moves}`, mx2 + 10, cy + 39);
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(`(${world.floorMoves})`, mx2 + boxW - 10, cy + 39);
    ctx.textAlign = 'left';

    cy += boxH + 8;

    // Score Box.
    drawRoundedRect(ctx, sx + pad, cy, boxW, boxH, 8);
    ctx.fillStyle = '#090f1d';
    ctx.fill();
    ctx.strokeStyle = '#1e3050';
    ctx.stroke();
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(world.combo > 1 ? `SCORE · x${world.combo}` : 'SCORE', sx + pad + 10, cy + 15);
    ctx.font = '800 20px ui-monospace, monospace';
    ctx.fillStyle = PALETTE.accentGold;
    ctx.fillText(world.score.toLocaleString('en-US'), sx + pad + 10, cy + 39);

    // Keys & Hearts Box.
    drawRoundedRect(ctx, mx2, cy, boxW, boxH, 8);
    ctx.fillStyle = '#090f1d';
    ctx.fill();
    ctx.strokeStyle = '#1e3050';
    ctx.stroke();
    const collectedKeys = lv.keys.filter((k) => k.collected).length;
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(`KEYS ${collectedKeys}/${lv.keys.length}`, mx2 + 10, cy + 15);
    for (let i = 0; i < PLAYER_CFG.maxHearts; i += 1) {
      drawHeart(ctx, mx2 + 19 + i * 22, cy + 34, 8, i < p.hearts);
    }
    for (let i = 0; i < lv.keys.length; i += 1) {
      ctx.fillStyle = i < collectedKeys ? PALETTE.keyColor : '#253759';
      drawDiamond(ctx, mx2 + boxW - 16 - i * 16, cy + 34, 6);
      ctx.fill();
    }

    cy += boxH + 12;

    // Minimap Header & Progress.
    const expPct = Math.min(100, Math.round((world.exploredCount / Math.max(1, lv.totalWalkable)) * 100));
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.fillText('SECTOR MAP', sx + pad, cy + 10);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.accentMint;
    ctx.fillText(`${expPct}% EXPLORED`, sx + sw - pad, cy + 10);
    ctx.textAlign = 'left';

    cy += 16;
    const mapH = Math.max(150, Math.min(220, sh - 395));
    drawMinimap(world, sx + pad, cy, innerW, mapH, timeNow);
    cy += mapH + 8;

    // Exploration progress bar.
    drawRoundedRect(ctx, sx + pad, cy, innerW, 6, 3);
    ctx.fillStyle = '#111c33';
    ctx.fill();
    if (expPct > 0) {
      drawRoundedRect(ctx, sx + pad, cy, Math.max(6, Math.round((innerW * expPct) / 100)), 6, 3);
      ctx.fillStyle = PALETTE.accentMint;
      ctx.fill();
    }

    cy += 14;

    // Tactical Tools Section.
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText('TACTICAL TOOLS (CLICK OR KEY)', sx + pad, cy + 9);
    cy += 15;

    const btnH = 28;
    drawButton(
      sx + pad,
      cy,
      innerW,
      btnH,
      '[SPACE] PHASE DASH',
      `x${p.phaseCharges}`,
      PALETTE.phaseColor,
      UI_DASH,
      p.phaseCharges > 0 && screen === SCREEN_PLAY
    );
    cy += btnH + 6;
    drawButton(
      sx + pad,
      cy,
      innerW,
      btnH,
      '[Q] SONAR PULSE',
      `x${p.sonarCharges}`,
      PALETTE.accentCyan,
      UI_SONAR,
      p.sonarCharges > 0 && !world.sonarWave && screen === SCREEN_PLAY
    );
    cy += btnH + 6;
    drawButton(
      sx + pad,
      cy,
      innerW,
      btnH,
      '[E] DROP BEACON',
      `x${p.beaconCharges}`,
      PALETTE.beaconColor,
      UI_BEACON,
      p.beaconCharges > 0 && screen === SCREEN_PLAY
    );
    cy += btnH + 10;

    // Bottom Controls Row: Pause, Restart, Mute.
    const smallW = Math.floor((innerW - 12) / 3);
    drawButton(sx + pad, cy, smallW, 28, screen === SCREEN_PAUSED ? '[P] PLAY' : '[P] PAUSE', '', '#94a3b8', UI_PAUSE);
    drawButton(sx + pad + smallW + 6, cy, smallW, 28, '[R] RESET', '', '#94a3b8', UI_RESTART);
    drawButton(
      sx + pad + (smallW + 6) * 2,
      cy,
      smallW,
      28,
      muted ? '[M] MUTE' : '[M] SFX',
      '',
      muted ? '#f87171' : '#34d399',
      UI_MUTE
    );
  }

  function drawOverlay(world, screen, bestScore) {
    if (screen === SCREEN_PLAY) return;

    const { x: bx, y: by, w: bw, h: bh } = layoutState.board;
    ctx.fillStyle = 'rgba(5, 9, 18, 0.72)';
    ctx.fillRect(bx - 6, by - 6, bw + 12, bh + 12);

    const cardW = Math.min(480, bw - 32);
    const cardH = screen === SCREEN_TITLE ? 360 : screen === SCREEN_PAUSED ? 200 : 320;
    const cx = Math.round(bx + (bw - cardW) / 2);
    const cy = Math.round(by + (bh - cardH) / 2);

    drawRoundedRect(ctx, cx, cy, cardW, cardH, 14);
    ctx.fillStyle = '#0e172a';
    ctx.fill();
    ctx.strokeStyle =
      screen === SCREEN_OVER
        ? PALETTE.accentRed
        : screen === SCREEN_CLEAR
        ? PALETTE.accentMint
        : PALETTE.accentGold;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    const midX = cx + cardW / 2;

    if (screen === SCREEN_TITLE) {
      ctx.font = '800 28px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.accentGold;
      ctx.fillText(GAME_TITLE, midX, cy + 52);

      ctx.font = '500 13px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText('Explore procedural vaults, unlock seals, outsmart sentinels.', midX, cy + 78);

      ctx.textAlign = 'left';
      const rows = [
        ['MOVE', 'WASD / Arrow Keys, or Click any tile to auto-navigate'],
        ['PHASE DASH', 'Space / Shift — leap 2 tiles or phase through thin walls'],
        ['SONAR PULSE', 'Q — illuminate distant corridors & ping nearest Key/Exit'],
        ['BEACON', 'E — drop glowing breadcrumbs at tricky forks'],
        ['GOAL', 'Collect cyan Key Seals to unlock the emerald Exit Portal'],
      ];
      let ry = cy + 114;
      for (const [k, desc] of rows) {
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.fillStyle = PALETTE.accentCyan;
        ctx.fillText(k, cx + 28, ry);
        ctx.font = '500 12px system-ui, sans-serif';
        ctx.fillStyle = PALETTE.textPrimary;
        ctx.fillText(desc, cx + 118, ry);
        ry += 28;
      }

      const btnW = 240;
      const btnH = 44;
      const btnX = midX - btnW / 2;
      const btnY = cy + cardH - 70;
      drawRoundedRect(ctx, btnX, btnY, btnW, btnH, 10);
      ctx.fillStyle = PALETTE.accentGold;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.fillStyle = '#0b101d';
      ctx.fillText('ENTER LABYRINTH', midX, btnY + 27);
      layoutState.buttons.push({ x: btnX, y: btnY, w: btnW, h: btnH, action: UI_CONFIRM });
    } else if (screen === SCREEN_PAUSED) {
      ctx.font = '800 26px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.accentCyan;
      ctx.fillText('PAUSED', midX, cy + 62);
      ctx.font = '500 14px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText('Press P, Esc, or click below to resume your run.', midX, cy + 94);

      const btnW = 200;
      const btnH = 42;
      const btnX = midX - btnW / 2;
      const btnY = cy + 126;
      drawRoundedRect(ctx, btnX, btnY, btnW, btnH, 10);
      ctx.fillStyle = PALETTE.accentCyan;
      ctx.fill();
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.fillStyle = '#07111f';
      ctx.fillText('RESUME RUN', midX, btnY + 26);
      layoutState.buttons.push({ x: btnX, y: btnY, w: btnW, h: btnH, action: UI_CONFIRM });
    } else if (screen === SCREEN_CLEAR && world.lastClearSummary) {
      const s = world.lastClearSummary;
      ctx.font = '800 25px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.accentMint;
      ctx.fillText(`FLOOR ${s.floor} CLEARED!`, midX, cy + 48);

      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText(s.name.toUpperCase(), midX, cy + 70);

      const lines = [
        ['Floor Time', `${s.floorTime.toFixed(1)}s (Par ${s.parSeconds}s)`, `+${s.timeBonus}`],
        ['Moves Taken', `${s.moves} (Optimal ${s.optimalLength})`, `+${s.efficiencyBonus}`],
        ['Map Explored', `${s.explorePct}%`, `+${s.exploreBonus}`],
        ['Total Score', `${s.totalScore.toLocaleString('en-US')}`, ''],
      ];
      let ly = cy + 114;
      for (const [label, val, bonus] of lines) {
        ctx.textAlign = 'left';
        ctx.font = '600 13px system-ui, sans-serif';
        ctx.fillStyle = PALETTE.textMuted;
        ctx.fillText(label, cx + 36, ly);
        ctx.font = '700 14px ui-monospace, monospace';
        ctx.fillStyle = PALETTE.textPrimary;
        ctx.fillText(val, cx + 165, ly);
        if (bonus) {
          ctx.textAlign = 'right';
          ctx.fillStyle = PALETTE.accentGold;
          ctx.fillText(bonus, cx + cardW - 36, ly);
        }
        ly += 30;
      }

      const btnW = 240;
      const btnH = 42;
      const btnX = midX - btnW / 2;
      const btnY = cy + cardH - 64;
      drawRoundedRect(ctx, btnX, btnY, btnW, btnH, 10);
      ctx.fillStyle = PALETTE.accentMint;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.fillStyle = '#061518';
      ctx.fillText(`DESCEND TO FLOOR ${s.floor + 1}`, midX, btnY + 26);
      layoutState.buttons.push({ x: btnX, y: btnY, w: btnW, h: btnH, action: UI_CONFIRM });
    } else if (screen === SCREEN_OVER) {
      ctx.font = '800 26px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.accentRed;
      ctx.fillText('RUN ENDED', midX, cy + 50);

      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.textPrimary;
      ctx.fillText(world.gameOverReason || 'Vault Collapsed', midX, cy + 78);

      const stats = [
        ['Floor Reached', `${world.floorNumber} · ${world.level.spec.name}`],
        ['Final Score', `${world.score.toLocaleString('en-US')} (Best ${bestScore.toLocaleString('en-US')})`],
        ['Total Moves', `${world.moves}`],
        ['Keys / Shards', `${world.totalKeys} Keys · ${world.totalShards} Shards`],
      ];
      let ly = cy + 118;
      for (const [k, v] of stats) {
        ctx.textAlign = 'left';
        ctx.font = '600 13px system-ui, sans-serif';
        ctx.fillStyle = PALETTE.textMuted;
        ctx.fillText(k, cx + 36, ly);
        ctx.font = '700 13px ui-monospace, monospace';
        ctx.fillStyle = PALETTE.textPrimary;
        ctx.fillText(v, cx + 165, ly);
        ly += 30;
      }

      const btnW = 230;
      const btnH = 42;
      const btnX = midX - btnW / 2;
      const btnY = cy + cardH - 64;
      drawRoundedRect(ctx, btnX, btnY, btnW, btnH, 10);
      ctx.fillStyle = PALETTE.accentGold;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.fillStyle = '#0b101d';
      ctx.fillText('PLAY NEW RUN', midX, btnY + 26);
      layoutState.buttons.push({ x: btnX, y: btnY, w: btnW, h: btnH, action: UI_CONFIRM });
    }
  }

  function draw(world, screen, bestScore, muted, hoverTile) {
    resizeIfNeeded();
    layoutState.buttons = [];
    layoutState.screen = screen;
    computeLayout(world.level);

    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, 0, width, height);

    const timeNow = world.elapsed || performance.now() / 1000;
    drawMaze(world, timeNow, hoverTile);
    drawSidebar(world, screen, bestScore, muted, timeNow);
    drawOverlay(world, screen, bestScore);
  }

  return { draw };
}
