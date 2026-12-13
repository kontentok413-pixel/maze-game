// Unified keyboard, mouse click-to-move, and HUD button input controller.

export const UI_NONE = 0;
export const UI_CONFIRM = 1 << 0;
export const UI_PAUSE = 1 << 1;
export const UI_RESTART = 1 << 2;
export const UI_MUTE = 1 << 3;
export const UI_SONAR = 1 << 4;
export const UI_DASH = 1 << 5;
export const UI_BEACON = 1 << 6;

export function createInput(canvas, layoutState) {
  const heldDirs = [];
  let queuedDir = null;
  let pendingActions = UI_NONE;
  let queuedTileClick = null;
  let hoverTile = null;

  const keyDirMap = {
    ArrowUp: { dx: 0, dy: -1, code: 'U' },
    KeyW: { dx: 0, dy: -1, code: 'U' },
    ArrowRight: { dx: 1, dy: 0, code: 'R' },
    KeyD: { dx: 1, dy: 0, code: 'R' },
    ArrowDown: { dx: 0, dy: 1, code: 'D' },
    KeyS: { dx: 0, dy: 1, code: 'D' },
    ArrowLeft: { dx: -1, dy: 0, code: 'L' },
    KeyA: { dx: -1, dy: 0, code: 'L' },
  };

  function addHeld(dir) {
    if (!heldDirs.some((d) => d.code === dir.code)) {
      heldDirs.push(dir);
    }
    queuedDir = dir;
  }

  function removeHeld(dir) {
    for (let i = heldDirs.length - 1; i >= 0; i -= 1) {
      if (heldDirs[i].code === dir.code) heldDirs.splice(i, 1);
    }
  }

  function clientToCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  function findHitButton(cx, cy) {
    const buttons = layoutState.buttons || [];
    for (let i = buttons.length - 1; i >= 0; i -= 1) {
      const b = buttons[i];
      if (cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) {
        return b;
      }
    }
    return null;
  }

  function canvasToTile(cx, cy) {
    const board = layoutState.board;
    if (!board || board.tileSize <= 0) return null;
    const gx = Math.floor((cx - board.x) / board.tileSize);
    const gy = Math.floor((cy - board.y) / board.tileSize);
    if (gx < 0 || gx >= board.cols || gy < 0 || gy >= board.rows) return null;
    return { x: gx, y: gy };
  }

  window.addEventListener('keydown', (e) => {
    const dir = keyDirMap[e.code];
    if (dir) {
      e.preventDefault();
      addHeld(dir);
      return;
    }
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault();
      if (!e.repeat) pendingActions |= UI_DASH;
    } else if (e.code === 'KeyQ' && !e.repeat) {
      pendingActions |= UI_SONAR;
    } else if (e.code === 'KeyE' && !e.repeat) {
      pendingActions |= UI_BEACON;
    } else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) {
      pendingActions |= UI_CONFIRM;
    } else if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
      pendingActions |= UI_PAUSE;
    } else if (e.code === 'KeyR' && !e.repeat) {
      pendingActions |= UI_RESTART;
    } else if (e.code === 'KeyM' && !e.repeat) {
      pendingActions |= UI_MUTE;
    }
  });

  window.addEventListener('keyup', (e) => {
    const dir = keyDirMap[e.code];
    if (dir) removeHeld(dir);
  });

  window.addEventListener('blur', () => {
    heldDirs.length = 0;
  });

  canvas.addEventListener('pointermove', (e) => {
    const pos = clientToCanvas(e.clientX, e.clientY);
    const btn = findHitButton(pos.x, pos.y);
    if (btn) {
      hoverTile = null;
      canvas.style.cursor = 'pointer';
      return;
    }
    const tile = canvasToTile(pos.x, pos.y);
    hoverTile = tile;
    canvas.style.cursor = tile ? 'crosshair' : 'default';
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const pos = clientToCanvas(e.clientX, e.clientY);
    const btn = findHitButton(pos.x, pos.y);
    if (btn) {
      pendingActions |= btn.action;
      return;
    }
    if (layoutState.screen !== 'play') {
      pendingActions |= UI_CONFIRM;
      return;
    }
    const tile = canvasToTile(pos.x, pos.y);
    if (tile) queuedTileClick = tile;
  });

  function readIntent() {
    const latest = heldDirs.length > 0 ? heldDirs[heldDirs.length - 1] : queuedDir;
    queuedDir = null;
    const actions = pendingActions;
    const click = queuedTileClick;
    pendingActions = UI_NONE;
    queuedTileClick = null;
    return {
      dx: latest ? latest.dx : 0,
      dy: latest ? latest.dy : 0,
      dash: Boolean(actions & UI_DASH),
      sonar: Boolean(actions & UI_SONAR),
      beacon: Boolean(actions & UI_BEACON),
      actions,
      click,
    };
  }

  function getHoverTile() {
    return hoverTile;
  }

  return { readIntent, getHoverTile };
}
