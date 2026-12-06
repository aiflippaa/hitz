import { useEffect, useState } from 'react';
import type { PulledCard } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * The pulled card's art. Uses the card image (cc_cdn, then cdn_uri, then uri, picked by the resolver). If there is no
 * image, or it fails to load, a clean card face with name, grade and cert is shown instead, so it never sits on a loader.
 */
export default function CardArt({ card, className }: { card: PulledCard; className?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [card.image]);
  const [company, grade] = (card.grade ?? '').split(' ');

  if (card.image && !failed) {
    return (
      <img
        src={card.image}
        alt={card.name}
        referrerPolicy="no-referrer"
        width={500}
        height={800}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={cn('h-full w-full object-contain', className)}
      />
    );
  }
  return (
    <div className={cn('flex h-full w-full flex-col justify-between rounded-lg border border-hairline bg-surface-raised p-3 text-left', className)}>
      <div>
        <p className="line-clamp-3 break-words font-display text-xl uppercase leading-[0.95]">{card.name || 'Pulled card'}</p>
        {card.set && <p className="mt-1 truncate text-[10px] font-semibold uppercase text-muted-foreground">{card.set}</p>}
      </div>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0 text-[10px] font-semibold tabular-nums text-muted-foreground">
          {card.serial ? `Cert ${card.serial}` : 'Cert pending'}
        </div>
        {card.grade && (
          <div className="shrink-0 text-right">
            <div className="font-display text-3xl leading-none">{grade ?? company}</div>
            {grade && <div className="text-[9px] font-bold uppercase text-muted-foreground">{company}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
