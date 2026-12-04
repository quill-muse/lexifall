// LEXIFALL — keyboard and pointer input. Held keys give a steering direction; one-shot
// presses (bank, drop, start, pause) are queued as bit flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice. Pointer moves
// steer the basket; pointer clicks are queued with their field coordinates, so the loop
// can tell a BANK click from a click on a tray slot.

import { FIELD } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_BANK = 4;
export const ACTION_DROP = 8;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space']);
const BANK = new Set(['Enter']);
const DROP = new Set(['Backspace', 'Delete']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(canvas) {
  let left = false;
  let right = false;
  let actions = 0;
  let pointerX = null;
  const clicks = [];

  /** Client pixels to field coordinates, honouring the renderer's letterboxing. */
  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    return {
      x: (clientX - rect.left - (rect.width - FIELD.width * scale) / 2) / scale,
      y: (clientY - rect.top - (rect.height - FIELD.height * scale) / 2) / scale,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (BANK.has(event.code)) {
      if (!event.repeat) actions |= ACTION_BANK;
    } else if (DROP.has(event.code)) {
      if (!event.repeat) actions |= ACTION_DROP;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
  });
  canvas.addEventListener('pointermove', (event) => {
    pointerX = toField(event.clientX, event.clientY).x;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const point = toField(event.clientX, event.clientY);
    pointerX = point.x;
    clicks.push(point);
  });

  return {
    /** -1 for left, 1 for right, 0 for neither or both. */
    direction() {
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    /** The pointer's field x, or null before the mouse has moved over the game. */
    pointerX() {
      return pointerX;
    },
    /** Clicks since the last call, as { x, y } field coordinates. */
    takeClicks() {
      return clicks.splice(0, clicks.length);
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
