import type { RankedPlayer } from '@tune/shared';
import { avatarGlyph } from '../lib/avatars';
import { IMAGE_HEIGHT, IMAGE_WIDTH, shareLayout, type Box, type RowLayout, type ShareLayout } from './layout';

const GAME_NAME = 'Tune Game';
const TITLE_SIZE = 104;
const TITLE_MIDDLE = 98;
const STRIPE_TEXT_SIZE = 52;
const STRIPE_PADDING = 28;
const LINE_WIDTH = 3;
const BORDER_WIDTH = 6;
const AVATAR_GLYPH_SHARE = 0.58;
const REEL_RADIUS = 58;
const REEL_BORDER = 12;
const REEL_HUB = 12;
const REEL_OFFSET = 200;
const REEL_SPOKES = 3;
/** Spokes start this far out from the hub, as on the tape in the game. */
const REEL_SPOKE_START = 0.5;
const TAPE_STRIP_HEIGHT = 12;
/** Fonts sit a little high in their box; this moves text to the optical middle. */
const BASELINE_SHIFT = 0.06;

type Token = '--deck' | '--deck-raised' | '--label' | '--ink' | '--ink-soft' | '--tape';
type Theme = {
  colour: (token: Token) => string;
  radius: { tape: number; panel: number };
  display: string;
  body: string;
};

/** The image uses the same tokens as the page, scaled up for its size. */
const RADIUS_SCALE = 2;

function readTheme(): Theme {
  const css = getComputedStyle(document.documentElement);
  const get = (name: string) => css.getPropertyValue(name).trim();
  return {
    colour: get,
    radius: {
      tape: (Number.parseFloat(get('--radius-tape')) || 0) * RADIUS_SCALE,
      panel: (Number.parseFloat(get('--radius-panel')) || 0) * RADIUS_SCALE,
    },
    display: get('--font-display') || 'sans-serif',
    body: get('--font-body') || 'sans-serif',
  };
}

const titleFont = (t: Theme, size: number) => `700 ${size}px ${t.display}`;
const nameFont = (t: Theme, size: number) => `600 ${size}px ${t.body}`;

/** Canvas text does not wait for web fonts, and only the page's own text has loaded any. */
async function loadFonts(theme: Theme, ranking: readonly RankedPlayer[]): Promise<void> {
  if (!('fonts' in document)) return;
  const names = ranking.map((p) => p.name).join(' ');
  await Promise.allSettled([
    document.fonts.load(titleFont(theme, TITLE_SIZE), `${GAME_NAME} 0123456789`),
    document.fonts.load(nameFont(theme, TITLE_SIZE), `${GAME_NAME} ${names}`),
  ]);
  await document.fonts.ready;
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

function drawRow(ctx: CanvasRenderingContext2D, theme: Theme, row: RowLayout): void {
  if (row.winner) {
    ctx.fillStyle = theme.colour('--tape');
    ctx.fillRect(row.box.x, row.box.y, row.box.width, row.box.height);
  }
  ctx.fillStyle = theme.colour('--ink');
  ctx.font = titleFont(theme, row.textSize);
  text(ctx, String(row.rank), { x: row.rankX, middle: row.middle, size: row.textSize, align: 'center' });
  text(ctx, row.score, { x: row.scoreRight, middle: row.middle, size: row.textSize, align: 'right' });

  ctx.font = nameFont(theme, row.name.size);
  text(ctx, row.name.text, { x: row.nameX, middle: row.middle, size: row.name.size, align: 'left' });

  ctx.fillStyle = theme.colour('--deck');
  ctx.beginPath();
  ctx.arc(row.avatarX, row.middle, row.avatarSize / 2, 0, Math.PI * 2);
  ctx.fill();
  const glyph = row.avatarSize * AVATAR_GLYPH_SHARE;
  ctx.font = nameFont(theme, glyph);
  text(ctx, avatarGlyph(row.avatar), { x: row.avatarX, middle: row.middle, size: glyph, align: 'center' });
}

function drawReels(ctx: CanvasRenderingContext2D, theme: Theme, box: Box): void {
  const middle = box.y + box.height / 2;
  const centre = box.x + box.width / 2;
  ctx.fillStyle = theme.colour('--ink');
  ctx.strokeStyle = theme.colour('--ink');
  ctx.fillRect(centre - REEL_OFFSET, middle - TAPE_STRIP_HEIGHT / 2, REEL_OFFSET * 2, TAPE_STRIP_HEIGHT);
  for (const x of [centre - REEL_OFFSET, centre + REEL_OFFSET]) {
    ctx.fillStyle = theme.colour('--label');
    ctx.lineWidth = REEL_BORDER;
    ctx.beginPath();
    ctx.arc(x, middle, REEL_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let i = 0; i < REEL_SPOKES; i += 1) {
      const angle = (i * Math.PI * 2) / REEL_SPOKES - Math.PI / 2;
      ctx.beginPath();
      const inner = REEL_RADIUS * REEL_SPOKE_START;
      ctx.moveTo(x + Math.cos(angle) * inner, middle + Math.sin(angle) * inner);
      ctx.lineTo(x + Math.cos(angle) * REEL_RADIUS, middle + Math.sin(angle) * REEL_RADIUS);
      ctx.stroke();
    }
    ctx.fillStyle = theme.colour('--ink');
    ctx.beginPath();
    ctx.arc(x, middle, REEL_HUB, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawAll(ctx: CanvasRenderingContext2D, theme: Theme, layout: ShareLayout): void {
  ctx.fillStyle = theme.colour('--deck');
  ctx.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
  ctx.fillStyle = theme.colour('--tape');
  ctx.font = titleFont(theme, TITLE_SIZE);
  text(ctx, GAME_NAME, { x: IMAGE_WIDTH / 2, middle: TITLE_MIDDLE, size: TITLE_SIZE, align: 'center' });

  ctx.fillStyle = theme.colour('--label');
  fillBox(ctx, layout.tape, theme.radius.tape);

  // Everything on the paper label is clipped to its round corners.
  const { label, stripe } = layout;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(label.x, label.y, label.width, label.height, theme.radius.panel);
  ctx.clip();
  ctx.fillStyle = theme.colour('--deck-raised');
  ctx.fillRect(stripe.x, stripe.y, stripe.width, stripe.height);
  ctx.fillStyle = theme.colour('--label');
  ctx.font = titleFont(theme, STRIPE_TEXT_SIZE);
  const inStripe = { middle: stripe.y + stripe.height / 2, size: STRIPE_TEXT_SIZE };
  text(ctx, 'Final scores', { ...inStripe, x: stripe.x + STRIPE_PADDING, align: 'left' });
  text(ctx, layout.songs, { ...inStripe, x: stripe.x + stripe.width - STRIPE_PADDING, align: 'right' });
  for (const row of layout.rows) drawRow(ctx, theme, row);
  ctx.fillStyle = theme.colour('--ink-soft');
  for (const y of layout.lines) ctx.fillRect(label.x, y - LINE_WIDTH / 2, label.width, LINE_WIDTH);
  ctx.restore();

  ctx.strokeStyle = theme.colour('--ink');
  ctx.lineWidth = BORDER_WIDTH;
  ctx.beginPath();
  ctx.roundRect(label.x, label.y, label.width, label.height, theme.radius.panel);
  ctx.stroke();

  drawReels(ctx, theme, layout.reels);
}

/** The final scores as a PNG. Drawn in the browser; nothing is uploaded. */
export async function drawScores(ranking: readonly RankedPlayer[], songCount: number): Promise<Blob> {
  const theme = readTheme();
  await loadFonts(theme, ranking);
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
  drawAll(ctx, theme, layout);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('no image'))), 'image/png');
  });
}
