/**
 * 1200x630 profile share card, drawn in the browser (canvas) with the app's own design tokens.
 * Edge functions can't serve crawler-readable HTML, so this image is what gets shared instead of a server-side OG tag.
 */
export interface ProfileCardInput {
  name: string;
  record: string;
  winRate: string;
  profit: number;
  streak: number;
  rips?: string;
}

const token = (name: string, fallback: string): string => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v ? `hsl(${v})` : fallback;
};

function fit(ctx: CanvasRenderingContext2D, family: string, text: string, maxWidth: number, start: number, min: number): number {
  let size = start;
  for (; size > min; size -= 2) {
    ctx.font = `${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
  }
  return size;
}

export async function renderProfileCard(input: ProfileCardInput): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  const family = getComputedStyle(document.body).getPropertyValue('--font-display').trim() || getComputedStyle(document.body).fontFamily;

  const bg = token('--background', '#0b0b0f');
  const fg = token('--foreground', '#ffffff');
  const muted = token('--muted-foreground', '#9ca3af');
  const hit = token('--hit', '#22c55e');
  const brick = token('--brick', '#ef4444');
  const accent = input.profit >= 0 ? hit : brick;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 14, 630);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = muted;
  ctx.font = `600 28px ${family}`;
  ctx.fillText('HITZ PROFILE', 70, 100);

  ctx.fillStyle = fg;
  ctx.font = `${fit(ctx, family, input.name.toUpperCase(), 1060, 120, 48)}px ${family}`;
  ctx.fillText(input.name.toUpperCase(), 70, 240);

  const sign = input.profit >= 0 ? '+' : '-';
  ctx.fillStyle = accent;
  ctx.font = `150px ${family}`;
  ctx.fillText(`${sign}$${Math.abs(input.profit).toFixed(2)}`, 70, 410);

  ctx.fillStyle = muted;
  ctx.font = `600 34px ${family}`;
  const line = [`Record ${input.record}`, `Win rate ${input.winRate}`, input.streak >= 2 ? `Streak ${input.streak}` : null, input.rips ?? null].filter(Boolean).join('   ·   ');
  ctx.fillText(line, 70, 500);

  ctx.fillStyle = fg;
  ctx.font = `64px ${family}`;
  ctx.fillText('hitz', 70, 585);

  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not export the card.'))), 'image/png');
    } catch (e) {
      reject(e instanceof Error ? e : new Error('Could not export the card.'));
    }
  });
}
