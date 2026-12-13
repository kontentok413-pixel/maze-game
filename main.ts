// Entrypoint for Chrono Labyrinth (make.fun best-maze-game-20261212-1200).
// Copies static game/ and screenshots/ into MAKEFUN_OUTPUT_DIR (or /output) and emits dossier.json.

import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const rootDir = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function prepareOutputTree(): void {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(rootDir, 'game'), join(outDir, 'game'), { recursive: true });
  const shotsDest = join(outDir, 'screenshots');
  mkdirSync(shotsDest, { recursive: true });
  const shotsSrc = join(rootDir, 'screenshots');
  if (existsSync(shotsSrc)) {
    cpSync(shotsSrc, shotsDest, { recursive: true });
  }
}

function validateDossierLimits(dir: string, caps: DossierCaps): string[] {
  const issues: string[] = [];
  const fmt = (v: number) => v.toLocaleString('en-US');
  const gameDir = join(dir, 'game');

  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    issues.push('game/ directory is missing');
  } else {
    let entries = 0;
    let totalBytes = 0;
    let hasIndex = false;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      const abs = rel === '' ? gameDir : join(gameDir, rel);
      for (const entry of readdirSync(abs, { withFileTypes: true })) {
        const sub = rel === '' ? entry.name : `${rel}/${entry.name}`;
        entries += 1;
        if (Buffer.byteLength(sub) > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
          issues.push(`game/${sub} exceeds max path byte length`);
        }
        const st = lstatSync(join(gameDir, sub));
        if (st.isDirectory()) {
          stack.push(sub);
        } else if (st.isFile()) {
          totalBytes += st.size;
          if (sub === 'index.html') {
            hasIndex = true;
            if (st.size > INDEX_HTML_MAX_BYTES) {
              issues.push(`game/index.html is ${fmt(st.size)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
            }
          }
        } else {
          issues.push(`game/${sub} must be a regular file or directory`);
        }
      }
    }
    if (!hasIndex) issues.push('game/index.html is missing');
    if (entries > (caps.game_max_files ?? 993)) issues.push(`game/ entry count ${fmt(entries)} exceeds cap`);
    if (totalBytes > (caps.game_max_bytes ?? 50331648)) issues.push(`game/ byte size ${fmt(totalBytes)} exceeds cap`);
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!existsSync(shotsDir) || !lstatSync(shotsDir).isDirectory()) {
    issues.push('screenshots/ directory is missing');
  } else {
    const files = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (files.length === 0) issues.push('screenshots/ has no image files');
    if (files.length > maxShots) issues.push(`screenshots/ has ${files.length} files (max ${maxShots})`);
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of files) {
      const p = join(shotsDir, name);
      const size = lstatSync(p).size;
      if (size > maxShotBytes) issues.push(`screenshots/${name} exceeds ${fmt(maxShotBytes)} bytes`);
      const head = Buffer.alloc(8);
      const fd = openSync(p, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngSig);
      const isJpg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpg) issues.push(`screenshots/${name} is not a valid PNG or JPEG`);
    }
  }
  return issues;
}

prepareOutputTree();

try {
  const dossierJson = buildDossier(outDir, GATE_CAPS);
  writeFileSync(join(outDir, 'dossier.json'), dossierJson);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const details = validateDossierLimits(outDir, GATE_CAPS);
  console.error(`main.ts: buildDossier failed: ${err.message}`);
  for (const line of details) console.error(`  - ${line}`);
  process.exitCode = 1;
}
