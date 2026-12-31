/**
 * Temporary resume probe. It measures where a slow app resume spends time:
 * the longest synchronous AppState listener, the longest React commit while the
 * resume probe is running, and the slowest timer callbacks. The owner-only
 * banner in app/_layout.tsx shows the numbers. Remove this file together with
 * that banner.
 */
import { AppState } from 'react-native';
import { beginTaskProbe, endTaskProbe, getTaskProbeStats } from './resumeTaskProbe';

type ChangeHandler = (...args: unknown[]) => unknown;

let active = false;
let lastState: string | null = null;
let listenMax = 0;
let listenTotal = 0;
let listenCount = 0;
let renderMax = 0;
let renderTotal = 0;
let renderCount = 0;

export function beginResumeProbe(): void {
  active = true;
  listenMax = 0;
  listenTotal = 0;
  listenCount = 0;
  renderMax = 0;
  renderTotal = 0;
  renderCount = 0;
  beginTaskProbe();
}

export function endResumeProbe(): void {
  active = false;
  endTaskProbe();
}

export function getResumeProbeStats() {
  return { listenMax, listenTotal, listenCount, renderMax, renderTotal, renderCount, ...getTaskProbeStats() };
}

/** Parse the native main-thread log (epoch ms, duration ms, handler text). */
export function summarizeNativeProbe(raw: string, sinceMs: number): string {
  let total = 0;
  let max = 0;
  let count = 0;
  let top = '';
  for (const line of raw.split('\n')) {
    const match = /^(\d+) (\d+) (.*)$/.exec(line.trim());
    if (!match) continue;
    const at = Number(match[1]);
    const ms = Number(match[2]);
    if (!Number.isFinite(at) || !Number.isFinite(ms) || at < sinceMs) continue;
    total += ms;
    count += 1;
    if (ms > max) {
      max = ms;
      top = match[3];
    }
  }
  if (count === 0) return 'ui=none';
  const short = top.replace(/[{}]/g, '').replace(/\s+/g, ' ').slice(0, 80);
  return `ui=${total}/${max}x${count} ${short}`;
}

/** React Profiler callback for the root subtree. */
export function noteResumeRender(_id: string, _phase: string, actualDuration: number): void {
  if (!active) return;
  const ms = Math.round(actualDuration);
  renderCount += 1;
  renderTotal += ms;
  if (ms > renderMax) renderMax = ms;
}

type PatchedAppState = {
  addEventListener: (type: string, handler: ChangeHandler) => { remove(): void };
  __resumeProbePatched?: boolean;
};

const appState = AppState as unknown as PatchedAppState;

if (!appState.__resumeProbePatched) {
  const original = appState.addEventListener.bind(appState);
  appState.addEventListener = (type: string, handler: ChangeHandler) => {
    if (type !== 'change' || typeof handler !== 'function') return original(type, handler);
    const wrapped = (...args: unknown[]) => {
      const next = typeof args[0] === 'string' ? args[0] : null;
      if (next === 'active' && lastState !== 'active') beginResumeProbe();
      if (next !== null) lastState = next;
      if (!active) {
        if (next !== 'active') endResumeProbe();
        return handler(...args);
      }
      const startedAt = Date.now();
      try {
        return handler(...args);
      } finally {
        const duration = Date.now() - startedAt;
        listenCount += 1;
        listenTotal += duration;
        if (duration > listenMax) listenMax = duration;
      }
    };
    return original(type, wrapped);
  };
  appState.__resumeProbePatched = true;
}
