// Makes 10 test "songs" as distinct tone patterns. No music is downloaded or used.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const out = join(root, 'catalog', 'sources');
mkdirSync(out, { recursive: true });

// [base frequency Hz, tremolo rate Hz, second harmonic Hz]
const patterns = [
  [220, 2, 330], [262, 3, 392], [294, 1.5, 440], [330, 4, 495], [349, 2.5, 523],
  [392, 5, 588], [440, 1, 660], [494, 3.5, 740], [523, 6, 784], [587, 2.2, 880],
];

patterns.forEach(([f, r, h], i) => {
  const n = String(i + 1).padStart(4, '0');
  const expr = `0.35*sin(2*PI*${f}*t)*(0.55+0.45*sin(2*PI*${r}*t))+0.15*sin(2*PI*${h}*t)*(0.5+0.5*sin(2*PI*${r / 2}*t))`;
  const res = spawnSync(
    ffmpeg,
    ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `aevalsrc=${expr}:s=44100:d=40`, join(out, `test_${n}.wav`)],
    { stdio: 'inherit' },
  );
  if (res.status !== 0) {
    console.error('ffmpeg failed. Is it installed, and on PATH or set in FFMPEG_PATH?');
    process.exit(1);
  }
});
console.warn('Wrote 10 test sources to catalog/sources');
