// Game bootstrap, fixed-timestep loop, audio/input wiring, and localStorage persistence.

import {
  MAX_FRAME_DT,
  SCREEN_CLEAR,
  SCREEN_OVER,
  SCREEN_PAUSED,
  SCREEN_PLAY,
  SCREEN_TITLE,
  STEP_DT,
  STORAGE_BEST_KEY,
} from './config.js';
import { createRng } from './random.js';
import {
  createWorld,
  EVENT_BEACON,
  EVENT_DASH,
  EVENT_DEAD_END,
  EVENT_FLOOR_CLEAR,
  EVENT_GAME_OVER,
  EVENT_HIT,
  EVENT_KEY,
  EVENT_PICKUP,
  EVENT_SONAR,
  EVENT_STEP,
  EVENT_SWITCH,
  EVENT_WARP,
} from './world.js';
import { createAudio } from './audio.js';
import {
  createInput,
  UI_CONFIRM,
  UI_MUTE,
  UI_PAUSE,
  UI_RESTART,
} from './input.js';
import { createRenderer } from './render.js';
import { stageScreenshotScene } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

const layoutState = {
  board: { x: 0, y: 0, w: 0, h: 0, tileSize: 0, cols: 15, rows: 11 },
  sidebar: { x: 0, y: 0, w: 320, h: 680 },
  buttons: [],
  screen: SCREEN_TITLE,
};

const rng = createRng(seed);
const world = createWorld(rng);
const audio = createAudio();
const input = createInput(canvas, layoutState);
const renderer = createRenderer(canvas, layoutState);

function readBestScore() {
  try {
    return Number.parseInt(window.localStorage.getItem(STORAGE_BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function writeBestScore(val) {
  try {
    window.localStorage.setItem(STORAGE_BEST_KEY, String(val));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function announce(msg) {
  statusEl.textContent = msg;
}

function runShotMode(shotName) {
  const staged = stageScreenshotScene(shotName, world);
  let frames = 0;
  function paint() {
    renderer.draw(world.state, staged.screen, staged.bestScore, false, null);
    frames += 1;
    if (frames < 2) {
      requestAnimationFrame(paint);
    } else {
      window.__shotReady = true;
    }
  }
  requestAnimationFrame(paint);
}

function runLiveGame() {
  world.resetRun(1);
  let screen = SCREEN_TITLE;
  let bestScore = readBestScore();
  let accumulator = 0;
  let lastTime = performance.now();

  function updateBestIfHigher() {
    if (world.state.score > bestScore) {
      bestScore = world.state.score;
      writeBestScore(bestScore);
    }
  }

  function startNewRun(keepInitialTitleFloor = false) {
    audio.unlock();
    if (!keepInitialTitleFloor) {
      world.resetRun(1);
    } else {
      world.state.floorTime = 0;
      world.state.elapsed = 0;
      world.state.timeRemaining = world.state.level.spec.timeLimit;
    }
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Floor 1 started. Collect the cyan key seals and reach the exit portal.');
  }

  function advanceNextFloor() {
    audio.unlock();
    const nextFloor = world.state.floorNumber + 1;
    world.loadFloor(nextFloor, true);
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Floor ${nextFloor}: ${world.state.level.spec.name}.`);
  }

  function playEventsAudio(events) {
    if (events & EVENT_STEP) audio.playStep(world.state.combo);
    if (events & EVENT_PICKUP) audio.playShard(world.state.combo);
    if (events & EVENT_KEY) audio.playKey();
    if (events & EVENT_SWITCH) audio.playSwitch();
    if (events & EVENT_WARP) audio.playWarp();
    if (events & EVENT_DASH) audio.playDash();
    if (events & EVENT_SONAR) audio.playSonar();
    if (events & EVENT_BEACON) audio.playBeacon();
    if (events & EVENT_DEAD_END) audio.playDeadEnd();
    if (events & EVENT_HIT) audio.playHit();
    if (events & EVENT_FLOOR_CLEAR) audio.playFloorClear();
    if (events & EVENT_GAME_OVER) audio.playGameOver();
  }

  function handleUiAndStep(intent) {
    const { actions, click } = intent;

    if (actions & UI_MUTE) {
      audio.toggleMute();
    }
    if (actions & UI_RESTART) {
      startNewRun();
      return;
    }
    if (actions & UI_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Game paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Game resumed.');
      }
      return;
    }
    if (actions & UI_CONFIRM) {
      if (screen === SCREEN_TITLE) {
        startNewRun(true);
        return;
      }
      if (screen === SCREEN_OVER) {
        startNewRun(false);
        return;
      }
      if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Game resumed.');
        return;
      }
      if (screen === SCREEN_CLEAR) {
        advanceNextFloor();
        return;
      }
    }

    if (screen !== SCREEN_PLAY) return;

    if (click) {
      audio.unlock();
      world.setAutoPathTo(click.x, click.y);
    }

    if (intent.dx !== 0 || intent.dy !== 0 || intent.dash || intent.sonar || intent.beacon) {
      audio.unlock();
    }

    const events = world.step(STEP_DT, intent);
    playEventsAudio(events);

    if (events & EVENT_FLOOR_CLEAR) {
      updateBestIfHigher();
      screen = SCREEN_CLEAR;
      announce(`Floor ${world.state.floorNumber} cleared! Score ${world.state.score}.`);
    } else if (events & EVENT_GAME_OVER) {
      updateBestIfHigher();
      screen = SCREEN_OVER;
      announce(`Run ended: ${world.state.gameOverReason}. Final score ${world.state.score}.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const delta = Math.min((now - lastTime) / 1000, MAX_FRAME_DT);
    lastTime = now;

    const intent = input.readIntent();

    if (screen === SCREEN_PLAY) {
      accumulator += delta;
      let usedImmediate = false;
      while (accumulator >= STEP_DT && screen === SCREEN_PLAY) {
        const stepIntent = usedImmediate
          ? { dx: intent.dx, dy: intent.dy, dash: false, sonar: false, beacon: false, actions: 0, click: null }
          : intent;
        handleUiAndStep(stepIntent);
        usedImmediate = true;
        accumulator -= STEP_DT;
      }
      if (!usedImmediate) {
        // Ensure UI buttons (pause/reset/mute/click) still respond immediately even on sub-16ms frames.
        handleUiAndStep({ ...intent, dx: 0, dy: 0 });
      }
    } else {
      accumulator = 0;
      handleUiAndStep(intent);
    }

    renderer.draw(world.state, screen, bestScore, audio.isMuted(), input.getHoverTile());
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Game paused.');
    }
  });

  announce('Chrono Labyrinth ready. Press Enter or click to start.');
  requestAnimationFrame(frame);
}

if (shotParam) {
  runShotMode(shotParam);
} else {
  runLiveGame();
}
