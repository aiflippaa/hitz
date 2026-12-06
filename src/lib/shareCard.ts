import { REACTION_LABEL, topReactions, type ReactionCounts } from './reactions';

export const SHARE_W = 1200;
export const SHARE_H = 675;

export interface ShareCardInput {
  /** The rip result: HIT (green) or BRICK (red). */
  hit: boolean;
  cardName: string;
  cardGrade?: string;
  cardCert?: string;
  cardImage?: string;
  /** Profit in USDC (payout minus stake). */
  profit: number;
  ripper: string;
  packName: string;
  /** Reaction counts for the market: the top ones are drawn small in the corner. */
  reactions?: ReactionCounts;
}

/** Theme token as a canvas colour ("152 80% 50%" → hsl()). */
export function token(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v ? `hsl(${v})` : fallback;
}

export function displayFamily(): string {
  const probe = document.createElement('span');
  probe.className = 'font-display';
  probe.style.cssText = 'position:absolute;visibility:hidden';
  document.body.appendChild(probe);
  const family = getComputedStyle(probe).fontFamily || 'Impact, sans-serif';
  probe.remove();
  return family;
}

const IMAGE_TIMEOUT_MS = 9000;

/** Loads one image; resolves null on error or after a timeout so a slow CDN can never freeze the card. */
function loadImageFrom(src: string, cors: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), IMAGE_TIMEOUT_MS);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

const sameOrigin = (src: string): boolean => {
  if (src.startsWith('/') && !src.startsWith('//')) return true;
  if (src.startsWith('data:') || src.startsWith('blob:')) return true;
  try {
    return new URL(src, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
};

/** Fetches the image through our hitz-img edge function and returns it as a same-origin blob image (always exportable). */
async function loadViaProxy(src: string): Promise<HTMLImageElement | null> {
  try {
    const base = import.meta.env.VITE_SUPABASE_URL as string;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), IMAGE_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(`${base}/functions/v1/hitz-img`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
        body: JSON.stringify({ url: src }),
        signal: ctrl.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
    if (!res.ok) return null;
    const objectUrl = URL.createObjectURL(await res.blob());
    const img = await loadImageFrom(objectUrl, false);
    // The decoded image no longer needs the blob URL.
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    return img;
  } catch {
    return null;
  }
}

/**
 * An image to draw on a share card. Chrome throws a SecurityError when a canvas holding a cross-origin image
 * without CORS is exported, so: same-origin images load directly; everything else comes through the hitz-img proxy
 * (a same-origin blob), and only if that fails is a crossOrigin="anonymous" load tried. Null if all of it fails.
 */
export async function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (sameOrigin(src)) return loadImageFrom(src, false);
  return (await loadViaProxy(src)) ?? (await loadImageFrom(src, true));
}

/** canvas.toBlob as a promise that always settles (a tainted canvas throws synchronously). */
export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image.'))), 'image/png');
    } catch (e) {
      reject(e instanceof Error ? e : new Error('Could not create the image.'));
    }
  });
}

/** Draw the card with its images; if the export fails anyway (canvas tainted, memory), draw it once more without them. */
export async function renderWithFallback(render: (images: boolean) => Promise<Blob>): Promise<Blob> {
  try {
    return await render(true);
  } catch {
    return render(false);
  }
}

/** The top reactions as small text ("FLAME 12   CROWN 4"). Nothing is drawn when nobody has reacted. */
export function drawReactions(ctx: CanvasRenderingContext2D, family: string, counts: ReactionCounts | undefined, x: number, y: number, color: string, align: 'left' | 'right' = 'left') {
  const top = topReactions(counts, 3);
  if (!top.length) return;
  ctx.save();
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.font = `600 26px ${family}`;
  ctx.fillText(top.map((r) => `${REACTION_LABEL[r.kind]} ${r.n}`).join('   '), x, y);
  ctx.restore();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s+\S*$/, '')}…`;
  }
  return lines;
}

/** Largest font (down to `min`) at which the text fits `maxLines` lines in `maxWidth`. Never cut with an ellipsis. */
export function fitLines(ctx: CanvasRenderingContext2D, family: string, text: string, maxWidth: number, maxLines: number, start: number, min: number) {
  let size = start;
  for (; size >= min; size -= 2) {
    ctx.font = `600 ${size}px ${family}`;
    if (wrap(ctx, text, maxWidth, 99).length <= maxLines) break;
  }
  size = Math.max(size, min);
  ctx.font = `600 ${size}px ${family}`;
  return { size, lines: wrap(ctx, text, maxWidth, 99) };
}

/** Draws the 1200x675 result card and returns it as a PNG. */
export async function renderShareCard(input: ShareCardInput, opts: { images?: boolean } = {}): Promise<Blob> {
  const withImages = opts.images !== false;
  const family = displayFamily();
  try {
    await Promise.all([document.fonts.load(`80px ${family}`), document.fonts.load(`600 28px ${family}`)]);
  } catch {
    /* fall back to whatever is available */
  }

  const bg = token('--background', '#0b0c10');
  const fg = token('--foreground', '#ffffff');
  const muted = token('--muted-foreground', '#9aa0a6');
  const hit = token('--hit', '#22c55e');
  const brick = token('--brick', '#ef4444');
  const accent = input.hit ? hit : brick;
  const hairline = token('--hairline', '#2a2d34');

  const canvas = document.createElement('canvas');
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported on this device.');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);
  const glow = ctx.createRadialGradient(840, 300, 40, 840, 300, 620);
  glow.addColorStop(0, token('--hit', '#22c55e').replace(')', ' / 0.28)'));
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);

  // Card
  const cw = 335;
  const ch = 536;
  const cx = 70;
  const cy = (SHARE_H - ch) / 2;
  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 50;
  roundRect(ctx, cx, cy, cw, ch, 22);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, cx, cy, cw, ch, 22);
  ctx.clip();
  const img = input.cardImage && withImages ? await loadImage(input.cardImage) : null;
  if (img) {
    const scale = Math.min((cw - 16) / img.width, (ch - 16) / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, cx + (cw - w) / 2, cy + (ch - h) / 2, w, h);
  } else {
    // No image anywhere: a clean card face with name, grade and cert (not placeholder art).
    ctx.fillStyle = token('--surface-raised', '#15171c');
    ctx.fillRect(cx, cy, cw, ch);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = fg;
    const face = fitLines(ctx, family, input.cardName, cw - 56, 5, 40, 22);
    face.lines.forEach((l, i) => ctx.fillText(l, cx + 28, cy + 70 + i * (face.size + 8)));
    ctx.fillStyle = muted;
    ctx.font = `600 22px ${family}`;
    ctx.fillText(input.cardCert ? `Cert ${input.cardCert}` : 'Cert pending', cx + 28, cy + ch - 28);
    if (input.cardGrade) {
      ctx.fillStyle = fg;
      ctx.font = `90px ${family}`;
      ctx.textAlign = 'right';
      ctx.fillText(input.cardGrade.split(' ').pop() ?? '', cx + cw - 28, cy + ch - 70);
      ctx.textAlign = 'left';
    }
  }
  ctx.restore();
  roundRect(ctx, cx, cy, cw, ch, 22);
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Copy
  const tx = 500;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = accent;
  ctx.font = `150px ${family}`;
  ctx.fillText(input.hit ? 'HIT' : 'BRICK', tx, 250);

  ctx.fillStyle = fg;
  ctx.font = `120px ${family}`;
  const amount = `+${input.profit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  ctx.fillText(amount, tx, 380);
  const aw = ctx.measureText(amount).width;
  ctx.fillStyle = muted;
  ctx.font = `600 40px ${family}`;
  ctx.fillText('USDC', tx + aw + 18, 380);

  // Full card name: shrinks to fit two lines, never an ellipsis.
  ctx.fillStyle = fg;
  const name = fitLines(ctx, family, input.cardName, 640, 2, 36, 22);
  name.lines.forEach((l, i) => ctx.fillText(l, tx, 440 + i * (name.size + 6)));
  ctx.fillStyle = muted;
  ctx.font = `600 28px ${family}`;
  // Ripper on one line, the full pack name wrapped to two lines under it (kept clear of the wordmark).
  ctx.fillText(input.ripper, tx, 536);
  wrap(ctx, input.packName, 500, 2).forEach((l, i) => ctx.fillText(l, tx, 572 + i * 34));

  ctx.fillStyle = fg;
  ctx.font = `64px ${family}`;
  ctx.textAlign = 'right';
  ctx.fillText('hitz', SHARE_W - 60, SHARE_H - 52);
  ctx.textAlign = 'left';

  drawReactions(ctx, family, input.reactions, SHARE_W - 60, 96, muted, 'right');

  return canvasToBlob(canvas);
}

/** renderShareCard that retries without images when the first export fails. Use this from buttons. */
export const renderShareCardSafe = (input: ShareCardInput) => renderWithFallback((images) => renderShareCard(input, { images }));
