/**
 * Pure rules for the freeze watchdog and breadcrumb ring. Kept free of React
 * Native imports so the automated lifecycle test can run them in Node.
 */
export type HeartbeatInput = {
  now: number;
  active: boolean;
  lastBeat: number;
  resumeAt: number;
  thresholdMs: number;
};

export type HeartbeatFreeze = {
  durationMs: number;
  source: 'return_from_background' | 'heartbeat_gap';
};

export type HeartbeatVerdict = {
  freeze: HeartbeatFreeze | null;
  lastBeat: number;
  resumeAt: number;
};

/**
 * One 1-second watchdog tick.
 * - Not active: timers may be throttled by the OS, so the clock resets.
 * - Active with a pending resume: the first tick after foreground must arrive
 *   within the threshold, else the JS thread was blocked on return.
 * - Active without a pending resume: a gap between ticks is a freeze.
 */
export function evaluateHeartbeat(input: HeartbeatInput): HeartbeatVerdict {
  if (!input.active) return { freeze: null, lastBeat: input.now, resumeAt: 0 };
  if (input.resumeAt) {
    const waited = input.now - input.resumeAt;
    const freeze: HeartbeatFreeze | null = waited > input.thresholdMs
      ? { durationMs: waited, source: 'return_from_background' }
      : null;
    return { freeze, lastBeat: input.now, resumeAt: 0 };
  }
  const gap = input.now - input.lastBeat;
  const freeze: HeartbeatFreeze | null = input.lastBeat > 0 && gap > input.thresholdMs
    ? { durationMs: gap, source: 'heartbeat_gap' }
    : null;
  return { freeze, lastBeat: input.now, resumeAt: 0 };
}

/** Add one breadcrumb and keep only the newest `max`. */
export function appendBreadcrumb<T>(list: T[], entry: T, max = 50): T[] {
  return [...list, entry].slice(-max);
}

/** True when a return from background needs a UI wake-up (never on a quick return). */
export function debounceResumeDelay(ms = 300): number {
  return Math.max(0, ms);
}
