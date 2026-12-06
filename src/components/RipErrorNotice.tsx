import { AlertTriangle } from 'lucide-react';
import { RIP_ERROR_TITLES, type RipError } from '@/lib/rips/errors';

/** Explains a rip-detection failure in plain words. */
export default function RipErrorNotice({ error }: { error: RipError }) {
  return (
    <div role="alert" className="hitz-card flex gap-3 border-brick/40 p-4">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-brick" />
      <div className="min-w-0">
        <p className="font-display text-xl uppercase leading-none text-brick">{RIP_ERROR_TITLES[error.code]}</p>
        <p className="mt-1.5 break-words text-sm text-muted-foreground">{error.message}</p>
        <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground/70">{error.code}</p>
      </div>
    </div>
  );
}
