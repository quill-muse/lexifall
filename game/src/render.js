// LEXIFALL — drawing only: the world's state and the current screen in, pixels out.
// The 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. A night-sky gradient, flat tiles and panels, canvas text
// for the HUD and the panels. Text that holds a number is rebuilt only when the
// number changes, so a frame allocates nothing.
import { BANK_BUTTON, FIELD, FONT, LIVES, PALETTE, TRAY, TRAY_SIZE } from './config.js';
import { KIND_JUNK, KIND_STAR } from './world.js';
import { isKnownWord } from './words.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 780, line: 32 };
const TARGET_LETTER = { size: 36, gap: 6, y: 66 };
/** Fixed stars for the night sky: scattered by a small integer hash, so every frame draws the same sky. */
const STARS = [];
for (let index = 0; index < 70; index += 1) {
  STARS.push({
    x: ((index * 2654435761) >>> 0) % FIELD.width,
    y: ((index * 40503 + 12345) >>> 0) % 560,
    r: 1 + (index % 3) * 0.6,
  });
}

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('Score ');
  const wordsLabel = cachedLabel('Words ');
  const timeLabel = cachedLabel('');
  const finalLabel = cachedLabel('Score ');
  const bestLabel = cachedLabel('Best ');
  const bankedLabel = cachedLabel('');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, bold) {
    const key = `${size}${bold ? 'b' : ''}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? '700 ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function roundRect(x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
  }

  function drawSky() {
    const gradient = context.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(1, PALETTE.skyBottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.star;
    for (const star of STARS) {
      context.globalAlpha = 0.35 + (star.x % 5) * 0.12;
      context.beginPath();
      context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // A small moon, top right, for the night-rain mood.
    context.fillStyle = '#f8f3d8';
    context.beginPath();
    context.arc(1150, 84, 30, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.skyTop;
    context.beginPath();
    context.arc(1162, 76, 26, 0, Math.PI * 2);
    context.fill();
  }

  function drawTiles(state) {
    for (const tile of state.tiles) {
      if (!tile.active) continue;
      const cx = tile.x + tile.width / 2;
      const cy = tile.y + tile.height / 2;
      context.fillStyle = tile.kind === KIND_JUNK ? PALETTE.junk : tile.kind === KIND_STAR ? PALETTE.starTile : PALETTE.tile;
      roundRect(tile.x, tile.y, tile.width, tile.height, 9);
      context.fill();
      context.fillStyle = tile.kind === KIND_JUNK ? PALETTE.junkText : tile.kind === KIND_STAR ? PALETTE.starText : PALETTE.tileText;
      context.textBaseline = 'middle';
      text(tile.letter, cx, cy + 1, 30, context.fillStyle, 'center', true);
      context.textBaseline = 'alphabetic';
    }
  }

  function drawBasket(state) {
    const basket = state.basket;
    // Blink while invulnerable after a junk hit: hidden on every other tenth of a second.
    if (basket.invulnerable !== 0 && Math.floor(basket.invulnerable * 10) % 2 === 0) return;
    context.fillStyle = PALETTE.basket;
    roundRect(basket.x, basket.y, basket.width, basket.height, 8);
    context.fill();
    context.fillStyle = PALETTE.basketRim;
    context.fillRect(basket.x, basket.y, basket.width, 7);
    // A catch glow above the rim, so the player sees where letters land.
    context.globalAlpha = 0.25;
    context.fillStyle = PALETTE.basket;
    context.fillRect(basket.x - 6, basket.y - 6, basket.width + 12, 6);
    context.globalAlpha = 1;
  }

  function drawTray(state) {
    const total = TRAY_SIZE * TRAY.slot + (TRAY_SIZE - 1) * TRAY.gap;
    const startX = (FIELD.width - total) / 2;
    for (let slot = 0; slot < TRAY_SIZE; slot += 1) {
      const x = startX + slot * (TRAY.slot + TRAY.gap);
      const caught = state.tray[slot];
      if (caught) {
        context.fillStyle = caught.star ? PALETTE.starTile : PALETTE.tile;
        roundRect(x, TRAY.y, TRAY.slot, TRAY.height, 9);
        context.fill();
        context.fillStyle = caught.star ? PALETTE.starText : PALETTE.tileText;
        context.textBaseline = 'middle';
        text(caught.letter, x + TRAY.slot / 2, TRAY.y + TRAY.height / 2 + 1, 30, context.fillStyle, 'center', true);
        context.textBaseline = 'alphabetic';
      } else {
        context.strokeStyle = PALETTE.slotEdge;
        context.setLineDash([6, 5]);
        roundRect(x, TRAY.y, TRAY.slot, TRAY.height, 9);
        context.stroke();
        context.setLineDash([]);
      }
    }
  }

  function drawBankButton(state) {
    const word = state.tray.map((tile) => tile.letter).join('');
    const ready = state.tray.length >= 3 && isKnownWord(word);
    context.fillStyle = ready ? PALETTE.buttonReady : PALETTE.button;
    roundRect(BANK_BUTTON.x, BANK_BUTTON.y, BANK_BUTTON.width, BANK_BUTTON.height, 12);
    context.fill();
    context.textBaseline = 'middle';
    text(ready ? 'BANK IT!  ⏎' : 'BANK  ⏎', BANK_BUTTON.x + BANK_BUTTON.width / 2, BANK_BUTTON.y + BANK_BUTTON.height / 2 + 1, 28, PALETTE.buttonText, 'center', true);
    context.textBaseline = 'alphabetic';
  }

  function formatTime(seconds) {
    const whole = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }

  function drawHud(state) {
    context.textBaseline = 'top';
    text(scoreLabel(state.score), 24, 18, 28, PALETTE.text, 'left', true);
    text(wordsLabel(state.wordsBanked), 210, 18, 28, PALETTE.muted, 'left');
    text(timeLabel(formatTime(state.timeLeft)), FIELD.width / 2, 18, 28, state.timeLeft <= 10 ? PALETTE.bad : PALETTE.text, 'center', true);
    let hearts = '';
    for (let life = 0; life < LIVES; life += 1) hearts += life < state.lives ? '♥' : '♡';
    text(hearts, FIELD.width - 24, 18, 28, '#f87171', 'right', true);
  }

  function drawTarget(state) {
    const label = 'TARGET  +100';
    context.textBaseline = 'middle';
    text('TARGET', 24, TARGET_LETTER.y + TARGET_LETTER.size / 2, 22, PALETTE.muted, 'left', true);
    const labelWidth = 96;
    let matched = 0;
    while (
      matched < state.tray.length
      && matched < state.target.length
      && !state.tray[matched].star
      && state.tray[matched].letter === state.target[matched]
    ) matched += 1;
    for (let index = 0; index < state.target.length; index += 1) {
      const x = 24 + labelWidth + index * (TARGET_LETTER.size + TARGET_LETTER.gap);
      const caught = index < matched;
      context.fillStyle = caught ? PALETTE.good : PALETTE.slotEmpty;
      roundRect(x, TARGET_LETTER.y, TARGET_LETTER.size, TARGET_LETTER.size, 7);
      context.fill();
      if (!caught) {
        context.strokeStyle = PALETTE.slotEdge;
        roundRect(x, TARGET_LETTER.y, TARGET_LETTER.size, TARGET_LETTER.size, 7);
        context.stroke();
      }
      text(state.target[index], x + TARGET_LETTER.size / 2, TARGET_LETTER.y + TARGET_LETTER.size / 2 + 1, 22, caught ? '#052e16' : PALETTE.muted, 'center', true);
    }
    const after = 24 + labelWidth + state.target.length * (TARGET_LETTER.size + TARGET_LETTER.gap) + 10;
    text('+100 bonus when banked', after, TARGET_LETTER.y + TARGET_LETTER.size / 2, 20, PALETTE.accent, 'left');
    context.textBaseline = 'alphabetic';
  }

  function drawFeedback(state) {
    if (!state.feedback || state.feedbackAge > 3.5) return;
    const color = state.feedback.tone === 'good' ? PALETTE.good : PALETTE.bad;
    context.textBaseline = 'middle';
    text(state.feedback.text, FIELD.width / 2, 158, 34, color, 'center', true);
    context.textBaseline = 'alphabetic';
  }

  function drawPanel(title, lines, prompt, titleColor) {
    const height = 120 + lines.length * PANEL.line + 74;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, PANEL.width, height, 16);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    roundRect(x, y, PANEL.width, height, 16);
    context.stroke();
    context.lineWidth = 1;
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 52, titleColor ?? PALETTE.text, 'center', true);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 122 + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 24, PALETTE.accent, 'center', true);
  }

  const TITLE_LINES = [
    'Catch the rain. Spell the word.',
    'Letters rain from the sky — steer the basket and catch the ones you need.',
    'Caught letters fill your 7-slot tray. ENTER (or BANK) banks a real word.',
    'Longer words pay more: a word scores 10 × its length squared.',
    '★ Wild tiles count as any letter. Grey ✕ junk tiles cost a life.',
    'Spell the TARGET word for +100. 90 seconds, 3 lives.',
    'Move: ← → or A D, or the mouse · Bank: Enter · Drop a letter: Backspace',
  ];
  const PAUSED_LINES = ['The letters will wait for you.'];
  const OVER_LINES = ['', '', ''];

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky();
    drawTiles(state);
    if (screen === SCREEN_TITLE) {
      drawBasket(state);
      drawTray(state);
      TITLE_LINES[0] = 'Catch the rain. Spell the word.';
      drawPanel('LEXIFALL', TITLE_LINES, `Press Space or click to start · Best ${best}`, PALETTE.accent);
      return;
    }
    drawBasket(state);
    drawTray(state);
    drawBankButton(state);
    drawHud(state);
    drawTarget(state);
    drawFeedback(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const title = state.timeLeft <= 0 ? "Time's up!" : 'Out of lives!';
      OVER_LINES[0] = finalLabel(state.score);
      OVER_LINES[1] = bestLabel(best);
      const top = state.bankedWords.slice(-3).map((entry) => `${entry.word} +${entry.points}`).join('   ');
      OVER_LINES[2] = state.bankedWords.length === 0
        ? 'No words banked this round.'
        : bankedLabel(`Words banked: ${state.wordsBanked} · Longest: ${state.longestWord} · ${top}`);
      drawPanel(title, OVER_LINES, 'Press Space or click to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
