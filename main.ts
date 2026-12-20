// main.ts — entry point for the WHITEOUT make.fun submission.
// Copies the static game and its screenshots into the output directory and
// writes dossier.json with the kit's buildDossier. Run with:
//   MAKEFUN_OUTPUT_DIR=out node main.ts     (defaults to /output)

import { cpSync, mkdirSync, writeFileSync, chmodSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });

// Output files must be world-readable for the grader; directories keep
// their default mode.
function chmodFiles(dir: string): void {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) chmodFiles(path);
    else chmodSync(path, 0o644);
  }
}
chmodFiles(join(outDir, 'game'));
chmodFiles(join(outDir, 'screenshots'));

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
chmodSync(join(outDir, 'dossier.json'), 0o644);

console.log('WHITEOUT: wrote game/, screenshots/ and dossier.json to ' + outDir);
