import type { ReactNode } from 'react';

export default function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[20px] border border-dashed border-hairline px-6 py-10 text-center">
      <p className="font-display text-2xl uppercase leading-none">{title}</p>
      {body && <p className="max-w-[30ch] text-sm text-muted-foreground">{body}</p>}
      {action}
    </div>
  );
}
