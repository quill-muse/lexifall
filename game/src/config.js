// LEXIFALL — every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A round lasts this long; the basket, the tray and the falling letters. */
export const ROUND_SECONDS = 90;
export const LIVES = 3;
export const TRAY_SIZE = 7;
export const MIN_WORD = 3;

/** The basket the player steers along the bottom to catch falling letters. */
export const BASKET = {
  width: 150,
  height: 30,
  y: 600,
  speed: 560,
  invulnerable: 1.5,
};

/** Falling letter tiles: size, speed, how often they appear, how fast that grows. */
export const TILE = {
  size: 46,
  speed: 200,
  speedPerLevel: 26,
  speedJitter: 60,
  interval: 0.95,
  intervalScale: 0.92,
  minInterval: 0.5,
  junkChance: 0.12,
  starChance: 0.06,
};

/** Seconds of play per level, and the last level: speeds and spawn rates stop growing there. */
export const LEVEL = { seconds: 15, max: 7 };

/** How many falling tiles can exist at once; the pool is allocated once, at boot. */
export const POOL_SIZE = 48;

/** Points: a banked word pays 10 per letter squared; the target word adds a bonus. */
export const SCORE = {
  perLetterSquared: 10,
  targetBonus: 100,
  starBonus: 25,
};

/** The tray slots and the BANK button, in field coordinates: the renderer draws them here
 * and the main loop reads clicks here, so the two can never drift apart. */
export const TRAY = { slot: 60, gap: 8, y: 652, height: 54 };
export const BANK_BUTTON = { x: 920, y: 650, width: 320, height: 58 };

export const PALETTE = {
  backdrop: '#10142a',
  skyTop: '#1a2140',
  skyBottom: '#10142a',
  star: '#c7d2fe',
  tile: '#f2c94c',
  tileText: '#231a05',
  tileEdge: '#a8821e',
  junk: '#5b6472',
  junkText: '#e5e7eb',
  starTile: '#b388ff',
  starText: '#2a1650',
  basket: '#2dd4bf',
  basketRim: '#0f766e',
  panel: '#1d2440',
  panelEdge: '#3b466e',
  text: '#eef1f5',
  muted: '#9aa3b8',
  good: '#4ade80',
  bad: '#f87171',
  accent: '#f2c94c',
  slotEmpty: '#232a45',
  slotEdge: '#3b466e',
  button: '#f2c94c',
  buttonText: '#231a05',
  buttonReady: '#4ade80',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'lexifall.best';
