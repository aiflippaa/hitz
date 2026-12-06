import { usd } from '@/lib/format';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Grading-label header strip: pack name left, cert-style ID, pack price right. */
export default function SlabHeader({ session, className }: { session: RipSession; className?: string }) {
  const cert = session.result?.certId ?? session.id.replace(/^rip_/, '').slice(0, 8).toUpperCase();
  const price = session.pack.price;
  return (
    <div className={cn('slab-strip', className)}>
      <span className="min-w-0 break-words text-balance leading-tight text-foreground">{session.pack.name}</span>
      <span className="shrink-0 tabular-nums text-muted-foreground">Cert {cert}</span>
      <span className="shrink-0 tabular-nums text-foreground">{usd(price, price % 1 !== 0)}</span>
    </div>
  );
}
