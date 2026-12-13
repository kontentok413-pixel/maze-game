// Global configuration, visual palette, floor progression, and scoring constants.

export const GAME_TITLE = 'CHRONO LABYRINTH';
export const STORAGE_BEST_KEY = 'chrono_labyrinth_best_v1';
export const STEP_DT = 1 / 60;
export const MAX_FRAME_DT = 0.25;

export const TILE_WALL = 1;
export const TILE_FLOOR = 0;

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_CLEAR = 'clear';
export const SCREEN_OVER = 'over';

export const PALETTE = {
  bg: '#070b14',
  panelBg: '#0c1322',
  panelBorder: '#233554',
  wallTop: '#2a3d62',
  wallHighlight: '#5678b2',
  wallSide: '#17233b',
  wallUnseen: '#111a2d',
  floorBase: '#0f1729',
  floorLit: '#17233c',
  floorUnseen: '#090e1a',
  floorGrid: 'rgba(110, 150, 220, 0.08)',
  playerCore: '#ffcf48',
  playerGlow: '#ff9e2c',
  exitReady: '#19f0b8',
  exitLocked: '#f59e0b',
  keyColor: '#38bdf8',
  shardColor: '#fbbf24',
  hourglassColor: '#a78bfa',
  phaseColor: '#34d399',
  wardenColor: '#ff3b6b',
  wardenCone: 'rgba(255, 59, 107, 0.22)',
  gateColor: '#f43f5e',
  switchColor: '#22d3ee',
  warpA: '#8b5cf6',
  warpB: '#06b6d4',
  crumbleWarn: '#f97316',
  beaconColor: '#fde047',
  textPrimary: '#eef4ff',
  textMuted: '#8ba3c7',
  accentGold: '#fbbf24',
  accentCyan: '#22d3ee',
  accentMint: '#19f0b8',
  accentRed: '#ff4d6d',
};

export const PLAYER_CFG = {
  baseSpeed: 6.4, // tiles per second
  dashSpeed: 16.5,
  maxHearts: 3,
  invulnSeconds: 1.5,
  hitTimePenalty: 5.0,
  sightRadius: 4.6,
  sonarRadius: 6.4,
  sonarDuration: 4.0,
  initialPhase: 2,
  initialSonar: 2,
  initialBeacons: 5,
};

export const SCORING = {
  shardBase: 100,
  keyPickup: 250,
  hourglassPickup: 150,
  hourglassTimeBonus: 8.0,
  phasePickup: 75,
  floorClearBase: 600,
  parBonusPerSec: 25,
  exploreBonusMax: 300,
  efficiencyBonusMax: 300,
};

export const FLOORS = [
  {
    floor: 1,
    name: 'Threshold Gallery',
    cols: 15,
    rows: 11,
    keys: 1,
    wardens: 0,
    wardenSpeed: 2.2,
    gates: 0,
    crumbles: 0,
    warps: 0,
    shards: 6,
    hourglasses: 1,
    phasePickups: 1,
    parSeconds: 35,
    timeLimit: 95,
    braidRate: 0.16,
  },
  {
    floor: 2,
    name: "Warden's Corridor",
    cols: 19,
    rows: 13,
    keys: 1,
    wardens: 2,
    wardenSpeed: 2.5,
    gates: 1,
    crumbles: 0,
    warps: 0,
    shards: 9,
    hourglasses: 1,
    phasePickups: 2,
    parSeconds: 52,
    timeLimit: 120,
    braidRate: 0.2,
  },
  {
    floor: 3,
    name: 'Crumbling Causeway',
    cols: 23,
    rows: 15,
    keys: 2,
    wardens: 3,
    wardenSpeed: 2.8,
    gates: 1,
    crumbles: 6,
    warps: 0,
    shards: 12,
    hourglasses: 2,
    phasePickups: 2,
    parSeconds: 72,
    timeLimit: 150,
    braidRate: 0.22,
  },
  {
    floor: 4,
    name: 'Mirror Vaults',
    cols: 25,
    rows: 17,
    keys: 2,
    wardens: 4,
    wardenSpeed: 3.1,
    gates: 1,
    crumbles: 8,
    warps: 1,
    shards: 14,
    hourglasses: 2,
    phasePickups: 2,
    parSeconds: 92,
    timeLimit: 180,
    braidRate: 0.24,
  },
  {
    floor: 5,
    name: 'The Astral Sanctum',
    cols: 29,
    rows: 19,
    keys: 3,
    wardens: 5,
    wardenSpeed: 3.4,
    gates: 2,
    crumbles: 10,
    warps: 2,
    shards: 18,
    hourglasses: 2,
    phasePickups: 3,
    parSeconds: 118,
    timeLimit: 220,
    braidRate: 0.25,
  },
];

export function getFloorSpec(floorNumber) {
  if (floorNumber <= FLOORS.length) return FLOORS[floorNumber - 1];
  const extra = floorNumber - FLOORS.length;
  return {
    floor: floorNumber,
    name: `Abyssal Sector ${floorNumber}`,
    cols: 29,
    rows: 19,
    keys: 3,
    wardens: Math.min(8, 5 + extra),
    wardenSpeed: Math.min(4.4, 3.4 + extra * 0.2),
    gates: 2,
    crumbles: Math.min(16, 10 + extra * 2),
    warps: 2,
    shards: 18 + extra * 2,
    hourglasses: 2,
    phasePickups: 3,
    parSeconds: Math.max(95, 118 - extra * 4),
    timeLimit: Math.max(175, 220 - extra * 6),
    braidRate: 0.25,
  };
}
