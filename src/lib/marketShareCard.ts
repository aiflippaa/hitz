import { fmtClock } from './clock';
import { fullCardName } from './cardName';
import { SITE_URL } from './config';
import { canvasToBlob, displayFamily, drawReactions, fitLines, loadImage, renderWithFallback, roundRect, token } from './shareCard';
import type { ReactionCounts } from './reactions';
import { resultLabel } from './share';
import { usd } from './format';
import type { RipSession } from './types';

const W = 1200;
const H = 630;

const mult = (total: number, side: number) => (side > 0 ? `${(total / side).toFixed(2)}x` : '—');

/**
 * Share image for a market (1200x630 PNG): the pulled card once it is settled, otherwise the pack art; pack name,
 * pool size, HIT/BRICK odds, the countdown or the result, and the hitz.rip link. Drawn from the app's own colour
 * tokens, no emojis.
 */
export async function renderMarketShareCard(s: RipSession, opts: { images?: boolean; reactions?: ReactionCounts } = {}): Promise<Blob> {
  const withImages = opts.images !== false;
  const family = displayFamily();
  try {
    await Promise.all([document.fonts.load(`80px ${family}`), document.fonts.load(`600 28px ${family}`)]);
  } catch {
    /* use whatever font is available */
  }

  const bg = token('--background', '#0b0c10');
  const fg = token('--foreground', '#ffffff');
  const muted = token('--muted-foreground', '#9aa0a6');
  const hit = token('--hit', '#22c55e');
  const brick = token('--brick', '#ef4444');
  const chase = token('--chase', '#f5b83d');
  const hairline = token('--hairline', '#2a2d34');
  const raised = token('--surface-raised', '#15171c');

  const label = resultLabel(s);
  const refunded = s.status === 'VOID';
  const locked = s.status === 'LOCKED' || s.status === 'RIPPING';
  const accent = label === 'HIT' ? hit : label === 'BRICK' ? brick : label === 'CHASE' ? chase : refunded || locked ? chase : hit;
  const headline = label ?? (refunded ? 'REFUNDED' : locked ? 'LOCKED' : 'LIVE');
  const sub = label
    ? 'Settled onchain'
    : refunded
      ? 'Every bet refunded'
      : locked
        ? 'Bets closed'
        : Date.now() < s.closesAt
          ? `Locks in ${fmtClock((s.closesAt - Date.now()) / 1000)}`
          : 'Locking soon';

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported on this device.');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(840, 280, 40, 840, 280, 640);
  glow.addColorStop(0, accent.replace(')', ' / 0.22)'));
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Left: the card that came out, or the pack on sale.
  const settledCard = label && s.result?.card.image ? s.result.card.image : null;
  const art = settledCard ?? s.pack.imageNobg ?? s.pack.image ?? null;
  const cw = 330;
  const ch = 500;
  const cx = 64;
  const cy = (H - ch) / 2;
  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 44;
  roundRect(ctx, cx, cy, cw, ch, 22);
  ctx.fillStyle = raised;
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, cx, cy, cw, ch, 22);
  ctx.clip();
  const img = art && withImages ? await loadImage(art) : null;
  if (img) {
    const scale = Math.min((cw - 20) / img.width, (ch - 20) / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, cx + (cw - w) / 2, cy + (ch - h) / 2, w, h);
  } else {
    ctx.fillStyle = fg;
    const face = fitLines(ctx, family, label && s.result ? fullCardName(s.result.card.name, s.result.card.grade) : s.pack.name, cw - 56, 5, 40, 22);
    face.lines.forEach((l, i) => ctx.fillText(l, cx + 28, cy + 70 + i * (face.size + 8)));
  }
  ctx.restore();
  roundRect(ctx, cx, cy, cw, ch, 22);
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Right: copy.
  const tx = 450;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = muted;
  ctx.font = `600 26px ${family}`;
  ctx.fillText('HITZ  ·  DID HE HIT? BET IT.', tx, 96);

  ctx.fillStyle = accent;
  ctx.font = `${headline.length > 6 ? 118 : 150}px ${family}`;
  ctx.fillText(headline, tx, 250);

  ctx.fillStyle = fg;
  ctx.font = `600 34px ${family}`;
  ctx.fillText(sub, tx, 304);

  // Pack name, wrapped to two lines.
  ctx.fillStyle = fg;
  const name = fitLines(ctx, family, s.pack.name, 700, 2, 44, 26);
  name.lines.slice(0, 2).forEach((l, i) => ctx.fillText(l, tx, 372 + i * (name.size + 6)));

  // Stats: pool and HIT / BRICK odds.
  const hitPool = s.pools.HIT;
  const brickPool = s.pools.BRICK;
  const total = hitPool + brickPool;
  const statY = 520;
  ctx.fillStyle = muted;
  ctx.font = `600 22px ${family}`;
  ctx.fillText('POOL', tx, statY - 40);
  ctx.fillText('HIT', tx + 250, statY - 40);
  ctx.fillText('BRICK', tx + 430, statY - 40);
  ctx.font = `54px ${family}`;
  ctx.fillStyle = fg;
  ctx.fillText(usd(total), tx, statY + 8);
  ctx.fillStyle = hit;
  ctx.fillText(mult(total, hitPool), tx + 250, statY + 8);
  ctx.fillStyle = brick;
  ctx.fillText(mult(total, brickPool), tx + 430, statY + 8);

  ctx.fillStyle = muted;
  ctx.font = `600 26px ${family}`;
  ctx.textAlign = 'right';
  ctx.fillText(SITE_URL.replace(/^https?:\/\//, ''), W - 56, H - 40);
  ctx.textAlign = 'left';

  drawReactions(ctx, family, opts.reactions, tx, H - 40, muted);

  return canvasToBlob(canvas);
}

/** The market card, retried without images if the first export fails (never a dead button). */
export const renderMarketShareCardSafe = (s: RipSession, reactions?: ReactionCounts) =>
  renderWithFallback((images) => renderMarketShareCard(s, { images, reactions }));
