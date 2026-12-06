import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const Bone = ({ className }: { className?: string }) => <div className={cn('animate-pulse rounded-2xl bg-surface-raised', className)} />;

const Frame = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-4" role="status" aria-label={label}>
    {children}
  </div>
);

/** Generic fallback (also the safety net around all routes). */
export default function RouteFallback() {
  return (
    <Frame label="Loading">
      <Bone className="h-10 w-2/3" />
      <Bone className="h-56 rounded-[20px]" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Bone className="h-32 rounded-[20px]" />
        <Bone className="h-32 rounded-[20px]" />
      </div>
    </Frame>
  );
}

/** Mirrors LiveMarket / Replay: header, stage ring, two market cards, feed. */
export function MarketSkeleton() {
  return (
    <Frame label="Loading market">
      <div className="flex items-center justify-between">
        <Bone className="h-6 w-16" />
        <Bone className="h-7 w-20 rounded-full" />
      </div>
      <div className="flex items-end justify-between gap-4">
        <div className="flex-1 space-y-2">
          <Bone className="h-4 w-24" />
          <Bone className="h-10 w-3/4" />
        </div>
        <Bone className="h-10 w-20" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Bone className="aspect-square w-full rounded-[28px]" />
        <div className="flex flex-col gap-4">
          <Bone className="h-14 rounded-[20px]" />
          <Bone className="h-52 rounded-[20px]" />
          <Bone className="h-52 rounded-[20px]" />
          <Bone className="h-32 rounded-[20px]" />
        </div>
      </div>
    </Frame>
  );
}

/** Mirrors the ripper dashboard setup form. */
export function RipperSkeleton() {
  return (
    <Frame label="Loading ripper dashboard">
      <div className="space-y-2">
        <Bone className="h-4 w-32" />
        <Bone className="h-12 w-1/2" />
      </div>
      <Bone className="h-28 rounded-[20px]" />
      <Bone className="h-32 rounded-[20px]" />
      <Bone className="h-16 rounded-[20px]" />
    </Frame>
  );
}

/** Mirrors My Bets: balance card, tabs, rows. */
export function PortfolioSkeleton() {
  return (
    <Frame label="Loading your bets">
      <Bone className="h-12 w-40" />
      <Bone className="h-40 rounded-[20px]" />
      <Bone className="h-12 rounded-2xl" />
      <Bone className="h-20 rounded-[20px]" />
      <Bone className="h-20 rounded-[20px]" />
    </Frame>
  );
}

/** Mirrors the settlement receipt. */
export function ReceiptSkeleton() {
  return (
    <Frame label="Loading receipt">
      <Bone className="h-6 w-20" />
      <Bone className="h-10 w-2/3" />
      <Bone className="h-72 rounded-[20px]" />
      <Bone className="h-24 rounded-[20px]" />
      <Bone className="h-40 rounded-[20px]" />
    </Frame>
  );
}

/** Mirrors the dev rip tester. */
export function ListSkeleton() {
  return (
    <Frame label="Loading">
      <Bone className="h-10 w-1/2" />
      <Bone className="h-24 rounded-[20px]" />
      <Bone className="h-24 rounded-[20px]" />
    </Frame>
  );
}
