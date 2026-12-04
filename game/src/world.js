// LEXIFALL — the game's rules and state, with no drawing and no browser in it: the
// basket, the pool of falling letter tiles, spawning, catching, the tray, banking
// words, score, lives and the round timer. step() advances one fixed step and returns
// what happened as bit flags, so the caller can react without the world knowing about
// screens or sound. Nothing here allocates after createWorld returns.
import {
  BASKET, FIELD, LEVEL, LIVES, MIN_WORD, POOL_SIZE, ROUND_SECONDS, SCORE, TILE, TRAY_SIZE,
} from './config.js';
import { pick, pickChar } from './random.js';
import { isKnownWord, LETTER_FREQ, TARGET_WORDS } from './words.js';

export const KIND_LETTER = 0;
export const KIND_JUNK = 1;
export const KIND_STAR = 2;

export const EVENT_CATCH = 1;
export const EVENT_HIT = 2;
export const EVENT_OVER = 4;
export const EVENT_STAR = 8;

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function createWorld(random) {
  const basket = { x: 0, y: BASKET.y, width: BASKET.width, height: BASKET.height, invulnerable: 0 };
  const tiles = [];
  for (let index = 0; index < POOL_SIZE; index += 1) {
    tiles.push({ active: false, kind: KIND_LETTER, letter: 'A', x: 0, y: 0, width: TILE.size, height: TILE.size, speed: 0 });
  }
  const state = {
    basket, tiles,
    tray: [], // caught tiles, in catch order: { letter, star }
    score: 0, lives: LIVES, level: 1, elapsed: 0, timeLeft: ROUND_SECONDS,
    wordsBanked: 0, bankedWords: [], longestWord: '',
    target: '', spawnTimer: TILE.interval, injectCount: 0,
    feedback: null, feedbackAge: 99, over: false,
  };

  function pickTarget(except) {
    let next = pick(random, TARGET_WORDS);
    while (TARGET_WORDS.length > 1 && next === except) next = pick(random, TARGET_WORDS);
    return next;
  }

  function reset() {
    basket.x = (FIELD.width - basket.width) / 2;
    basket.invulnerable = 0;
    for (const tile of tiles) tile.active = false;
    state.tray = [];
    state.score = 0;
    state.lives = LIVES;
    state.level = 1;
    state.elapsed = 0;
    state.timeLeft = ROUND_SECONDS;
    state.wordsBanked = 0;
    state.bankedWords = [];
    state.longestWord = '';
    state.target = pickTarget('');
    state.spawnTimer = TILE.interval;
    state.injectCount = 0;
    state.feedback = null;
    state.feedbackAge = 99;
    state.over = false;
  }

  /** How many leading letters of the tray already spell the target word's start. */
  function trayPrefixLength() {
    let matched = 0;
    while (
      matched < state.tray.length
      && matched < state.target.length
      && !state.tray[matched].star
      && state.tray[matched].letter === state.target[matched]
    ) matched += 1;
    return matched;
  }

  function freeTile() {
    for (let index = 0; index < tiles.length; index += 1) if (!tiles[index].active) return tiles[index];
    return null;
  }

  function spawnTile() {
    const tile = freeTile();
    if (tile === null) return;
    const roll = random();
    tile.active = true;
    tile.width = TILE.size;
    tile.height = TILE.size;
    tile.x = random() * (FIELD.width - tile.width);
    tile.y = -tile.height;
    tile.speed = TILE.speed + TILE.speedPerLevel * (state.level - 1) + random() * TILE.speedJitter;
    if (roll < TILE.junkChance) {
      tile.kind = KIND_JUNK;
      tile.letter = '✕';
    } else if (roll < TILE.junkChance + TILE.starChance) {
      tile.kind = KIND_STAR;
      tile.letter = '★';
    } else {
      tile.kind = KIND_LETTER;
      // Every fourth spawn hands the player the next letter of the target word, so the
      // target is always spellable; the rest of the rain follows letter frequency.
      state.injectCount += 1;
      if (state.injectCount % 4 === 0 && trayPrefixLength() === state.tray.length) {
        tile.letter = state.target[trayPrefixLength()] ?? pickChar(random, LETTER_FREQ);
      } else {
        tile.letter = pickChar(random, LETTER_FREQ);
      }
    }
  }

  function spawnInterval() {
    return Math.max(TILE.minInterval, TILE.interval * TILE.intervalScale ** (state.level - 1));
  }

  function setFeedback(text, tone) {
    state.feedback = { text, tone };
    state.feedbackAge = 0;
  }

  /** The tray's letters as one string (★ stands for a wild tile). */
  function trayWord() {
    return state.tray.map((tile) => tile.letter).join('');
  }

  /**
   * Bank the tray as a word. A real word scores 10 per letter squared, plus 100 when it
   * is the target word and 25 per wild tile in it; a non-word stays in the tray so the
   * player can fix it. Returns the points scored, or 0.
   */
  function bank() {
    const word = trayWord();
    if (state.tray.length < MIN_WORD) {
      setFeedback(`Too short — bank ${MIN_WORD} letters or more`, 'bad');
      return 0;
    }
    if (!isKnownWord(word)) {
      setFeedback(`“${word}” is not a word — fix the tray`, 'bad');
      return 0;
    }
    const stars = state.tray.filter((tile) => tile.star).length;
    let points = SCORE.perLetterSquared * word.length * word.length + stars * SCORE.starBonus;
    const isTarget = word === state.target;
    if (isTarget) points += SCORE.targetBonus;
    state.score += points;
    state.wordsBanked += 1;
    state.bankedWords.push({ word, points });
    if (word.length > state.longestWord.length) state.longestWord = word;
    if (isTarget) {
      setFeedback(`TARGET! ${word}  +${points}`, 'good');
      state.target = pickTarget(state.target);
    } else {
      setFeedback(`WORD! ${word}  +${points}`, 'good');
    }
    state.tray = [];
    return points;
  }

  /** Drop the tray's last tile. */
  function dropLast() {
    if (state.tray.length === 0) return false;
    state.tray.pop();
    return true;
  }

  /** Remove the tray tile at `index` (a click on its slot). */
  function removeAt(index) {
    if (index < 0 || index >= state.tray.length) return false;
    state.tray.splice(index, 1);
    return true;
  }

  /**
   * One fixed step. `steer` is -1, 0 or 1 (keyboard); `pointerX` is the mouse's field x
   * or null. With `harmless` set (the title screen's backdrop) tiles fall but nothing
   * is caught, nothing scores and the clock does not run.
   */
  function step(dt, steer, pointerX, harmless) {
    let events = 0;
    if (state.over) return events;
    state.elapsed += dt;
    state.feedbackAge += dt;
    state.level = Math.min(LEVEL.max, 1 + Math.floor(state.elapsed / LEVEL.seconds));
    if (!harmless) {
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        state.over = true;
        return events | EVENT_OVER;
      }
    }

    if (pointerX !== null && pointerX !== undefined) {
      const centre = basket.x + basket.width / 2;
      const delta = pointerX - centre;
      const move = Math.max(-BASKET.speed * 1.4 * dt, Math.min(BASKET.speed * 1.4 * dt, delta));
      basket.x = Math.min(FIELD.width - basket.width, Math.max(0, basket.x + move));
    } else {
      basket.x = Math.min(FIELD.width - basket.width, Math.max(0, basket.x + steer * BASKET.speed * dt));
    }
    if (basket.invulnerable > 0) basket.invulnerable = Math.max(0, basket.invulnerable - dt);

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnTile();
      state.spawnTimer += spawnInterval();
    }

    for (let index = 0; index < tiles.length; index += 1) {
      const tile = tiles[index];
      if (!tile.active) continue;
      tile.y += tile.speed * dt;
      if (tile.y > FIELD.height) {
        tile.active = false;
        continue;
      }
      if (harmless || !overlaps(tile, basket)) continue;
      if (tile.kind === KIND_JUNK) {
        tile.active = false;
        if (basket.invulnerable === 0) {
          state.lives -= 1;
          basket.invulnerable = BASKET.invulnerable;
          setFeedback('Junk tile!  −1 life', 'bad');
          events |= EVENT_HIT;
          if (state.lives === 0) {
            state.over = true;
            events |= EVENT_OVER;
            break;
          }
        }
      } else if (state.tray.length >= TRAY_SIZE) {
        // A full tray lets the tile fall through; the player must bank or drop first.
        if (state.feedbackAge > 2) setFeedback('Tray full — bank it or drop a tile', 'bad');
      } else if (tile.kind === KIND_STAR) {
        tile.active = false;
        state.tray.push({ letter: '★', star: true });
        setFeedback('★ Wild caught — counts as any letter', 'good');
        events |= EVENT_STAR;
      } else {
        tile.active = false;
        state.tray.push({ letter: tile.letter, star: false });
        events |= EVENT_CATCH;
      }
    }
    return events;
  }

  reset();
  return { state, reset, step, bank, dropLast, removeAt, trayWord, trayPrefixLength };
}
