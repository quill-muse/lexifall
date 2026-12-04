// LEXIFALL — boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused and
// game over.
//
// ?seed=N fixes the falling pattern. ?shot=start|play|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for
// a screenshot.
import { BANK_BUTTON, BEST_KEY, LIVES, ROUND_SECONDS, STEP, TRAY, TRAY_SIZE } from './config.js';
import { makeRng } from './random.js';
import { createWorld, EVENT_HIT, EVENT_OVER } from './world.js';
import { ACTION_BANK, ACTION_CONFIRM, ACTION_DROP, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(makeRng(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

/** The tray slot a field point falls in, or -1. */
function slotAt(point) {
  const total = TRAY_SIZE * TRAY.slot + (TRAY_SIZE - 1) * TRAY.gap;
  const startX = (1280 - total) / 2;
  if (point.y < TRAY.y || point.y > TRAY.y + TRAY.height) return -1;
  const offset = point.x - startX;
  if (offset < 0 || offset >= total) return -1;
  const slot = Math.floor(offset / (TRAY.slot + TRAY.gap));
  if (offset - slot * (TRAY.slot + TRAY.gap) > TRAY.slot) return -1;
  return slot;
}

function inBankButton(point) {
  return (
    point.x >= BANK_BUTTON.x
    && point.x <= BANK_BUTTON.x + BANK_BUTTON.width
    && point.y >= BANK_BUTTON.y
    && point.y <= BANK_BUTTON.y + BANK_BUTTON.height
  );
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. Catch letters, spell words. ${LIVES} lives, ${ROUND_SECONDS} seconds.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Round over. Score ${world.state.score}. ${world.state.wordsBanked} words banked. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    } else if (screen === SCREEN_PLAY) {
      if (actions & ACTION_BANK) {
        const points = world.bank();
        if (points > 0) announce(`Banked ${world.state.bankedWords.at(-1).word} for ${points} points.`);
      }
      if (actions & ACTION_DROP) world.dropLast();
    }
  }

  function handleClicks() {
    for (const point of input.takeClicks()) {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
        startGame();
      } else if (screen === SCREEN_PLAY) {
        if (inBankButton(point)) {
          const points = world.bank();
          if (points > 0) announce(`Banked ${world.state.bankedWords.at(-1).word} for ${points} points.`);
        } else {
          const slot = slotAt(point);
          if (slot !== -1) world.removeAt(slot);
        }
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, 0, null, true);
      return;
    }
    const events = world.step(STEP, input.direction(), input.pointerX(), false);
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_HIT) announce(world.state.lives === 1 ? 'Junk tile. 1 life left.' : `Junk tile. ${world.state.lives} lives left.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    handleClicks();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting letters fall unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Lexifall. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
