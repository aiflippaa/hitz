import { Lock, MousePointerClick, Trophy } from 'lucide-react';

const STEPS = [
  { icon: MousePointerClick, title: 'Call it', text: 'Pick HIT or BRICK before the rip' },
  { icon: Lock, title: 'Lock', text: 'Betting closes onchain before the pack is bought' },
  { icon: Trophy, title: 'Settle', text: 'The real rip decides it; winners claim instantly' },
] as const;

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20">
      <h2 className="mb-3 font-display text-2xl uppercase leading-none">How it works</h2>
      <ol className="grid grid-cols-3 gap-2 md:gap-3">
        {STEPS.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="hitz-card flex flex-col gap-2 p-3">
            <span className="flex items-center gap-1.5 text-hit">
              <Icon className="h-4 w-4" aria-hidden />
              <span className="text-[10px] font-bold tabular-nums text-muted-foreground">0{i + 1}</span>
            </span>
            <h3 className="font-display text-lg uppercase leading-none">{title}</h3>
            <p className="text-[11px] leading-snug text-muted-foreground md:text-xs">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
