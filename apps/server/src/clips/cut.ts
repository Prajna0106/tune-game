import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { CLIP_LENGTH_MS } from '@tune/shared';

/** Random bytes in a clip key. 16 bytes = 32 hex chars, never derived from the song. */
const CLIP_KEY_BYTES = 16;
const FADE_IN_SECONDS = 0.05;
const FADE_OUT_SECONDS = 0.5;
const SAMPLE_RATE_HZ = 44_100;
const CHANNELS = 2;
const BITRATE_KBPS = 128;
const LOUDNORM = 'loudnorm=I=-16:TP=-1.5:LRA=11';
/** Audio files only. Without this, a playlist renamed to .wav could make ffmpeg open other files or addresses. */
const INPUT_FORMATS = 'wav,w64,aiff,mp3,flac,mov,ogg,aac';
const FFMPEG_TIMEOUT_MS = 2 * 60_000;
const MAX_ERROR_CHARS = 2_000;
/** Whole MP3 frames never add up to exactly the length asked for. */
const LENGTH_TOLERANCE_MS = 100;

export function makeClipKey(): string {
  return randomBytes(CLIP_KEY_BYTES).toString('hex');
}

export function buildFfmpegArgs(source: string, clipStart: number, output: string): string[] {
  const lengthSeconds = CLIP_LENGTH_MS / 1000;
  const fadeOutStart = lengthSeconds - FADE_OUT_SECONDS;
  const filter = `${LOUDNORM},afade=t=in:d=${FADE_IN_SECONDS},afade=t=out:st=${fadeOutStart}:d=${FADE_OUT_SECONDS}`;
  return [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-ss', String(clipStart), '-t', String(lengthSeconds), '-format_whitelist', INPUT_FORMATS, '-i', source,
    '-map', '0:a:0', '-map_metadata', '-1',
    '-af', filter,
    '-ar', String(SAMPLE_RATE_HZ), '-ac', String(CHANNELS), '-b:a', `${BITRATE_KBPS}k`,
    '-write_id3v2', '0', '-fflags', '+bitexact',
    output,
  ];
}

/** Arguments go straight to ffmpeg. No shell is involved. */
function runFfmpeg(ffmpegPath: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
      timeout: FFMPEG_TIMEOUT_MS,
      killSignal: 'SIGKILL',
    });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_ERROR_CHARS) stderr += chunk.toString();
    });
    child.on('error', (err) => reject(new Error(`could not run ${ffmpegPath}: ${err.message}`)));
    child.on('close', (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`ffmpeg ${code === null ? 'was stopped' : `exited with ${code}`}: ${stderr.trim()}`)),
    );
  });
}

/** Cuts one clip to `output`, which must end in .mp3. Rejects if ffmpeg fails or the song ends too soon after `clipStart`. */
export async function cutClip(opts: {
  ffmpegPath: string;
  source: string;
  clipStart: number;
  output: string;
}): Promise<void> {
  await runFfmpeg(opts.ffmpegPath, buildFfmpegArgs(path.resolve(opts.source), opts.clipStart, opts.output));
  // ffmpeg also reports success when the start is past the end of the song. At a constant bitrate, size gives length.
  const { size } = await stat(opts.output);
  const lengthMs = (size * 8) / BITRATE_KBPS;
  if (lengthMs < CLIP_LENGTH_MS - LENGTH_TOLERANCE_MS) {
    throw new Error(`the song has less than ${CLIP_LENGTH_MS / 1000} seconds left after ${opts.clipStart} seconds`);
  }
}
