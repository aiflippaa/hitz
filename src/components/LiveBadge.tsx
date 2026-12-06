/** Pulsing LIVE badge for open markets. */
export default function LiveBadge() {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-hit/40 bg-hit/10 px-2.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-hit">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-hit opacity-70" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-hit" />
      </span>
      Live
    </span>
  );
}
