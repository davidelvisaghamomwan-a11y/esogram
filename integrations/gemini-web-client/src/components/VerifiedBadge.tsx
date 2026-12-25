import { BadgeCheck, Sparkles } from 'lucide-react';

export function VerifiedBadge({ size = 14 }: { size?: number }) {
  return (
    <BadgeCheck
      size={size}
      className="inline-block shrink-0 text-[var(--accent)] fill-[var(--accent)] stroke-white dark:stroke-black"
      aria-label="Verified"
    />
  );
}

export function AiBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium tracking-wide uppercase bg-[var(--surface-alt)] text-[var(--text-muted)] border border-[var(--border)]">
      <Sparkles size={10} />
      AI
    </span>
  );
}
