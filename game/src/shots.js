// LEXIFALL — the screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a simple
// autopilot (chase the next letter of the target word, dodge junk and wrong letters,
// bank the moment the tray spells the target), so the frame is what a short game
// really looks like and the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { EVENT_OVER, KIND_JUNK } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 34;
const END_LIMIT_SECONDS = 600;
/** How close, in pixels, a falling tile must be to the basket before the pilot dodges it. */
const DODGE_Y = 260;
const DODGE_X = 100;

/**
 * Where the basket should head: the next target letter's tile when one is falling,
 * away from a junk or wrong tile about to land on it, else the middle of the field.
 * Danger zones are the x-intervals a threatening tile will cover when it lands; the
 * pilot picks the nearest x to its goal that sits outside every zone.
 */
function autopilot(world) {
  const state = world.state;
  const basket = state.basket;
  const centre = basket.x + basket.width / 2;
  const needed = state.target[world.trayPrefixLength()] ?? null;

  // The tile the pilot wants: the lowest falling tile carrying the next target letter.
  let wanted = null;
  if (needed !== null) {
    for (const tile of state.tiles) {
      if (!tile.active || tile.kind === KIND_JUNK || tile.letter !== needed) continue;
      if (wanted === null || tile.y > wanted.y) wanted = tile;
    }
  }
  let goal = wanted !== null ? wanted.x + wanted.width / 2 : FIELD.width / 2;

  // Tiles that will land on the basket soon and must not be caught: junk, stars and
  // letters the tray does not need. Each one forbids the x-interval it will cover.
  const zones = [];
  for (const tile of state.tiles) {
    if (!tile.active) continue;
    const gapY = basket.y - (tile.y + tile.height);
    if (gapY < 0 || gapY > DODGE_Y) continue;
    const isNeeded = tile.kind !== KIND_JUNK && needed !== null && tile.letter === needed;
    if (isNeeded) continue;
    zones.push([tile.x - DODGE_X / 2, tile.x + tile.width + DODGE_X / 2]);
  }
  for (const [from, to] of zones) {
    if (goal < from || goal > to) continue;
    const left = Math.max(basket.width / 2, from - basket.width / 2 - 4);
    const right = Math.min(FIELD.width - basket.width / 2, to + basket.width / 2 + 4);
    goal = Math.abs(left - goal) <= Math.abs(right - goal) ? left : right;
  }

  if (goal > centre + 10) return 1;
  if (goal < centre - 10) return -1;
  return 0;
}

/** One autopilot step: steer, then fix the tray and bank when the rules say so. */
function pilotStep(world, dt) {
  const state = world.state;
  const events = world.step(dt, autopilot(world), null, false);
  // A wrong letter slipped into the tray: drop it so the tray stays a target prefix.
  while (world.trayPrefixLength() < state.tray.length) world.dropLast();
  if (world.trayWord() === state.target) world.bank();
  return events;
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return
 * the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, 0, null, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    if (pilotStep(world, STEP) & EVENT_OVER) break;
  }
  // The last feedback line is the shot's proof the game talks back: keep it on screen.
  world.state.feedbackAge = 0;
  const over = world.state.over;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
