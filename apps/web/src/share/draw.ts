import type { RankedPlayer } from '@tune/shared';
import { avatarPicture } from '../lib/avatars';
import { IMAGE_HEIGHT, IMAGE_WIDTH, shareLayout, type Box, type RowLayout, type ShareLayout } from './layout';

const GAME_NAME = 'Tune Game';
const TITLE_SIZE = 132;
const TITLE_OUTLINE = 18;
const TITLE_SHADOW = { x: 8, y: 10 };
const RAY_COUNT = 24;
const TITLE_MIDDLE = 98;
const STRIPE_TEXT_SIZE = 52;
const STRIPE_PADDING = 28;
const LINE_WIDTH = 4;
const SHELL_EDGE = 14;
const WINDOW = { width: 620, height: 122 };
const REEL_RADIUS = 40;
const REEL_HUB = 24;
const REEL_OFFSET = 215;
const REEL_TEETH = 6;
const TOOTH = { width: 9, height: 13 };
/** Fonts sit a little high in their box; this moves text to the optical middle. */
const BASELINE_SHIFT = 0.06;

type Token = '--sun' | '--rani' | '--rani-deep' | '--label' | '--label-low' | '--ink';
type Theme = {
  colour: (token: Token) => string;
  radius: { tape: number; panel: number };
  logo: string;
  body: string;
};

/** The image uses the same tokens as the page, scaled up for its size. */
const RADIUS_SCALE = 1.6;

function readTheme(): Theme {
  const css = getComputedStyle(document.documentElement);
  const get = (name: string) => css.getPropertyValue(name).trim();
  return {
    colour: get,
    radius: {
      tape: (Number.parseFloat(get('--radius-tape')) || 0) * RADIUS_SCALE,
      panel: (Number.parseFloat(get('--radius-panel')) || 0) * RADIUS_SCALE,
    },
    logo: get('--font-logo') || 'sans-serif',
    body: get('--font-body') || 'sans-serif',
  };
}

const logoFont = (t: Theme, size: number) => `400 ${size}px ${t.logo}`;
const titleFont = (t: Theme, size: number) => `800 ${size}px ${t.body}`;
const nameFont = (t: Theme, size: number) => `700 ${size}px ${t.body}`;

/** Canvas text does not wait for web fonts, and only the page's own text has loaded any. */
async function loadFonts(theme: Theme, ranking: readonly RankedPlayer[]): Promise<void> {
  if (!('fonts' in document)) return;
  const names = ranking.map((p) => p.name).join(' ');
  await Promise.allSettled([
    document.fonts.load(logoFont(theme, TITLE_SIZE), GAME_NAME),
    document.fonts.load(titleFont(theme, TITLE_SIZE), 'Final scores 0123456789'),
    document.fonts.load(nameFont(theme, TITLE_SIZE), `${GAME_NAME} ${names}`),
  ]);
  await document.fonts.ready;
}

type Pictures = ReadonlyMap<number, HTMLImageElement>;

/** A picture that does not load is left out. The scores are what counts. */
async function loadAvatars(ranking: readonly RankedPlayer[]): Promise<Pictures> {
  const loaded = new Map<number, HTMLImageElement>();
  await Promise.allSettled(
    [...new Set(ranking.map((p) => p.avatar))].map(async (avatar) => {
      const image = new Image();
      image.src = avatarPicture(avatar);
      await image.decode();
      loaded.set(avatar, image);
    }),
  );
  return loaded;
}

function fillBox(ctx: CanvasRenderingContext2D, box: Box, radius: number | number[]): void {
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.width, box.height, radius);
  ctx.fill();
}

function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  at: { x: number; middle: number; size: number; align: CanvasTextAlign },
): void {
  ctx.textAlign = at.align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, at.x, at.middle + at.size * BASELINE_SHIFT);
}

function drawRow(ctx: CanvasRenderingContext2D, theme: Theme, row: RowLayout, pictures: Pictures): void {
  if (row.winner) {
    ctx.fillStyle = theme.colour('--sun');
    ctx.fillRect(row.box.x, row.box.y, row.box.width, row.box.height);
  }
  ctx.fillStyle = theme.colour('--ink');
  ctx.font = titleFont(theme, row.textSize);
  text(ctx, String(row.rank), { x: row.rankX, middle: row.middle, size: row.textSize, align: 'center' });
  text(ctx, row.score, { x: row.scoreRight, middle: row.middle, size: row.textSize, align: 'right' });

  ctx.font = nameFont(theme, row.name.size);
  text(ctx, row.name.text, { x: row.nameX, middle: row.middle, size: row.name.size, align: 'left' });

  const picture = pictures.get(row.avatar);
  if (!picture) return;
  const { avatarSize: size } = row;
  ctx.save();
  ctx.beginPath();
  ctx.arc(row.avatarX, row.middle, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(picture, row.avatarX - size / 2, row.middle - size / 2, size, size);
  ctx.restore();
}

function drawRays(ctx: CanvasRenderingContext2D, theme: Theme): void {
  ctx.fillStyle = theme.colour('--sun');
  ctx.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
  ctx.save();
  ctx.fillStyle = theme.colour('--label');
  ctx.globalAlpha = 0.22;
  ctx.translate(IMAGE_WIDTH / 2, TITLE_MIDDLE);
  const step = (Math.PI * 2) / RAY_COUNT;
  for (let i = 0; i < RAY_COUNT; i += 1) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, IMAGE_WIDTH + IMAGE_HEIGHT, i * step, (i + 0.5) * step);
    ctx.fill();
  }
  ctx.restore();
}

/** Pink letters with a paper edge and a hard shadow, as on the start screen. */
function drawTitle(ctx: CanvasRenderingContext2D, theme: Theme): void {
  ctx.font = logoFont(theme, TITLE_SIZE);
  ctx.lineJoin = 'round';
  ctx.lineWidth = TITLE_OUTLINE;
  const at = { x: IMAGE_WIDTH / 2, middle: TITLE_MIDDLE, size: TITLE_SIZE, align: 'center' as const };
  ctx.fillStyle = theme.colour('--ink');
  text(ctx, GAME_NAME, { ...at, x: at.x + TITLE_SHADOW.x, middle: at.middle + TITLE_SHADOW.y });
  ctx.strokeStyle = theme.colour('--label');
  ctx.strokeText(GAME_NAME, at.x, at.middle + at.size * BASELINE_SHIFT);
  ctx.fillStyle = theme.colour('--rani');
  text(ctx, GAME_NAME, at);
}

function drawReels(ctx: CanvasRenderingContext2D, theme: Theme, box: Box): void {
  const middle = box.y + box.height / 2;
  const centre = box.x + box.width / 2;
  ctx.fillStyle = theme.colour('--ink');
  fillBox(
    ctx,
    { x: centre - WINDOW.width / 2, y: middle - WINDOW.height / 2, width: WINDOW.width, height: WINDOW.height },
    WINDOW.height / 2,
  );
  for (const x of [centre - REEL_OFFSET, centre + REEL_OFFSET]) {
    ctx.save();
    ctx.translate(x, middle);
    ctx.fillStyle = theme.colour('--label');
    ctx.beginPath();
    ctx.arc(0, 0, REEL_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.colour('--ink');
    ctx.beginPath();
    ctx.arc(0, 0, REEL_HUB, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.colour('--label');
    for (let i = 0; i < REEL_TEETH; i += 1) {
      ctx.rotate((Math.PI * 2) / REEL_TEETH);
      ctx.fillRect(-TOOTH.width / 2, -REEL_HUB - 1, TOOTH.width, TOOTH.height);
    }
    ctx.restore();
  }
}

function drawAll(ctx: CanvasRenderingContext2D, theme: Theme, layout: ShareLayout, pictures: Pictures): void {
  drawRays(ctx, theme);
  drawTitle(ctx, theme);

  ctx.fillStyle = theme.colour('--rani-deep');
  fillBox(ctx, { ...layout.tape, y: layout.tape.y + SHELL_EDGE }, theme.radius.tape);
  ctx.fillStyle = theme.colour('--rani');
  fillBox(ctx, layout.tape, theme.radius.tape);

  // Everything on the paper label is clipped to its round corners.
  const { label, stripe } = layout;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(label.x, label.y, label.width, label.height, theme.radius.panel);
  ctx.clip();
  ctx.fillStyle = theme.colour('--label');
  ctx.fillRect(label.x, label.y, label.width, label.height);
  ctx.fillStyle = theme.colour('--ink');
  ctx.fillRect(stripe.x, stripe.y, stripe.width, stripe.height);
  ctx.fillStyle = theme.colour('--label');
  ctx.font = titleFont(theme, STRIPE_TEXT_SIZE);
  const inStripe = { middle: stripe.y + stripe.height / 2, size: STRIPE_TEXT_SIZE };
  text(ctx, 'Final scores', { ...inStripe, x: stripe.x + STRIPE_PADDING, align: 'left' });
  text(ctx, layout.songs, { ...inStripe, x: stripe.x + stripe.width - STRIPE_PADDING, align: 'right' });
  for (const row of layout.rows) drawRow(ctx, theme, row, pictures);
  ctx.fillStyle = theme.colour('--label-low');
  for (const y of layout.lines) ctx.fillRect(label.x, y - LINE_WIDTH / 2, label.width, LINE_WIDTH);
  ctx.restore();

  drawReels(ctx, theme, layout.reels);
}

/** The final scores as a PNG. Drawn in the browser; nothing is uploaded. */
export async function drawScores(ranking: readonly RankedPlayer[], songCount: number): Promise<Blob> {
  const theme = readTheme();
  const [pictures] = await Promise.all([loadAvatars(ranking), loadFonts(theme, ranking)]);
  const canvas = document.createElement('canvas');
  canvas.width = IMAGE_WIDTH;
  canvas.height = IMAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  const layout = shareLayout({
    ranking,
    songCount,
    measureName: (value, size) => {
      ctx.font = nameFont(theme, size);
      return ctx.measureText(value).width;
    },
  });
  drawAll(ctx, theme, layout, pictures);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no image'))), 'image/png');
  });
}
