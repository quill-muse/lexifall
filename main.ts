// Lexifall — a falling-letter word game, entered in make.fun's best-game-01 bounty.
//
// The game itself is plain static files under game/ (game/index.html plus its own
// scripts, styles and assets, loadable offline in a desktop browser, no network
// fetches, no third-party library). This program is only the hand-in step: it
// copies game/ and screenshots/ from next to this file into the output directory
// (MAKEFUN_OUTPUT_DIR, or /output inside the grader's container) and writes
// output/dossier.json there, the summary the judge reads, using the vendored
// make.fun library. Screenshots live in screenshots/; the first one by name is
// the cover image.
//
// To try it locally: `node serve.ts`, then open http://localhost:8080.
// To build a dossier outside the grader: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
// Runs on Node 22 with the standard library only — nothing to install.

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// Where this file lives, and where the hand-in goes.
const entryDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Stage the entry: the whole game tree, then the screenshots (only when this
// checkout actually has a screenshots/ folder to copy from).
mkdirSync(outputDir, { recursive: true });
cpSync(join(entryDir, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(entryDir, 'screenshots'))) {
  cpSync(join(entryDir, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

// The caps the bounty itself scores against (its gate.json). Only text_max_bytes
// changes the dossier's bytes; the rest are tripwires — an entry past any of them
// is refused by the scorer, so this program refuses it first, in the same place:
// at most 4 screenshots, each at most 256 KiB; at most 993 entries in game/ or
// 48 MiB of game files in total; no game path longer than 1000 bytes. (993, not
// 1000, because the grader caps /output itself at 1000 entries and game/ shares
// that budget with screenshots/ and dossier.json.)
const dossierCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, dossierCaps));
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  // buildDossier stops at the first thing it refuses; spell out every refusal
  // instead, each with the path and the cap it breaks, and fail the run.
  // The grader keeps whatever this run wrote, so read this report locally.
  console.error(buildRefusalMessage(outputDir, 'game', dossierCaps, error));
  process.exitCode = 1;
}

// ---- refusal reporting: every reason buildDossier would refuse, spelled out ----

/** A directory listing, or an empty list plus a refusal line when it cannot be read. */
function readEntriesOrComplain(path: string, shown: string, problems: string[]): import('node:fs').Dirent[] {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    problems.push(`dossier: ${shown} cannot be read`);
    return [];
  }
}

/** True when `path` exists and is a directory; false for anything else, missing included. */
function isDir(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Every reason buildDossier would refuse the entry staged in `dir` under `caps`,
 * one line each. `root` is the handed-in tree, 'game' or 'app'. It only reads
 * directory listings and the first 8 bytes of each screenshot — never file bodies.
 * buildDossier itself stops at the first refusal; this collects all of them so a
 * single run shows the whole picture.
 */
function collectRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const problems: string[] = [];
  const pretty = (v: number): string => v.toLocaleString('en-US');

  // The tree cap for `root` and `kind` (max_files / max_bytes / path_max_bytes),
  // read off the caps object by key name; undefined when the caps leave it open.
  const treeCap = (kind: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined =>
    (caps as unknown as Record<string, number | undefined>)[`${root}_${kind}`];

  // --- the game tree ---
  const treeRoot = join(dir, root);
  const entryLimit = treeCap('max_files') ?? Infinity;
  const bytesLimit = treeCap('max_bytes') ?? Infinity;
  const pathLimit = treeCap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;

  if (!isDir(treeRoot)) {
    problems.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  } else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const overlongPaths: string[] = [];
    // Entries per top-level directory, for naming where an over-count comes from.
    const perTopLevel = new Map<string, number>();
    let entryCount = 0;
    // Depth-first walk, one directory at a time, in the same order buildDossier walks.
    const pending = [''];
    while (pending.length > 0) {
      const rel = pending.pop()!;
      const shownDir = rel === '' ? `${root}/` : `${root}/${rel}/`;
      for (const entry of readEntriesOrComplain(rel === '' ? treeRoot : join(treeRoot, rel), shownDir, problems)) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > pathLimit) {
          overlongPaths.push(`dossier cap: ${root}/${path} is a path of ${pretty(pathBytes)} bytes (max ${pretty(pathLimit)})`);
        }
        entryCount++;
        const topLevel = path.split('/')[0]!;
        const stat = lstatSync(join(treeRoot, path));
        if (stat.isDirectory()) {
          directories.push(path);
          pending.push(path);
        } else if (stat.isFile()) {
          files.push({ path, bytes: stat.size });
        } else {
          problems.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        }
        if (rel !== '') perTopLevel.set(topLevel, (perTopLevel.get(topLevel) ?? 0) + 1);
      }
    }

    problems.push(...overlongPaths.slice(0, 5));
    if (overlongPaths.length > 5) {
      problems.push(`dossier cap: ... and ${pretty(overlongPaths.length - 5)} more paths under ${root}/ over ${pretty(pathLimit)} bytes`);
    }
    if (entryCount > entryLimit) {
      const busiest = [...perTopLevel]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([top, count]) => `${root}/${top}/ (${pretty(count)})`);
      problems.push(
        `dossier cap: ${root}/ has ${pretty(entryCount)} files and directories (max ${pretty(entryLimit)})${busiest.length > 0 ? `; the most in ${busiest.join(', ')}` : ''}`,
      );
    }
    const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
    if (totalBytes > bytesLimit) {
      const biggest = [...files]
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 3)
        .map((f) => `${root}/${f.path} (${pretty(f.bytes)} bytes)`);
      problems.push(`dossier cap: ${root}/'s files come to ${pretty(totalBytes)} bytes (max ${pretty(bytesLimit)}); the largest: ${biggest.join(', ')}`);
    }
    const indexFile = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) {
      problems.push(`dossier: ${root}/index.html is a directory, not the page`);
    } else if (indexFile === undefined) {
      problems.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    } else if (indexFile.bytes > INDEX_HTML_MAX_BYTES) {
      problems.push(`dossier cap: ${root}/index.html is ${pretty(indexFile.bytes)} bytes (max ${pretty(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  // --- screenshots/ ---
  // Plain files whose names do not start with '.', in name order — the order
  // buildDossier reads them, first one the cover.
  const shotsDir = join(dir, 'screenshots');
  const shotLimit = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const shotBytesLimit = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDir(shotsDir)) {
    problems.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  } else {
    const shots = readEntriesOrComplain(shotsDir, 'screenshots/', problems)
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) {
      problems.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    }
    if (shots.length > shotLimit) {
      problems.push(`dossier cap: screenshots/ has ${pretty(shots.length)} files (max ${pretty(shotLimit)}): ${shots.join(', ')}`);
    }
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      }
      const bytes = lstatSync(path).size;
      if (bytes > shotBytesLimit) {
        problems.push(`dossier cap: screenshots/${name} is ${pretty(bytes)} bytes (max ${pretty(shotBytesLimit)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngMagic);
      const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpeg) {
        problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return problems;
}

/**
 * What this program prints on stderr when buildDossier refuses: every refusal
 * collectRefusals finds, then buildDossier's own words for the first one it met.
 */
function buildRefusalMessage(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let problems: string[] = [];
  try {
    problems = collectRefusals(dir, root, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (problems.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${problems.length === 1 ? '1 reason' : `${problems.length} reasons`}):`,
    ...problems.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
