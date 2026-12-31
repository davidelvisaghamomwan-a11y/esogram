/**
 * Temporary resume probe helper. It wraps timers before the app loads and
 * records the slowest timer callbacks while a resume probe is active, so the
 * banner can show whether JS timer callbacks (not React renders) block the
 * resumed frame. Remove this file together with lib/resumeProbe.ts.
 */
type AnyFn = (...args: unknown[]) => unknown;

const g = globalThis as unknown as Record<string, unknown>;
let active = false;
let taskMax = 0;
let taskTotal = 0;
let taskCount = 0;
let slowest: { ms: number; src: string }[] = [];

export function beginTaskProbe(): void {
  active = true;
  taskMax = 0;
  taskTotal = 0;
  taskCount = 0;
  slowest = [];
}

export function endTaskProbe(): void {
  active = false;
}

export function getTaskProbeStats() {
  return { taskMax, taskTotal, taskCount, slowest: slowest.map((item) => ({ ...item })) };
}

function describe(fn: AnyFn): string {
  try {
    const source = Function.prototype.toString.call(fn).replace(/\s+/g, ' ');
    return source.length > 90 ? `${source.slice(0, 90)}...` : source;
  } catch {
    return 'fn';
  }
}

function run(fn: AnyFn, thisArg: unknown, args: unknown[]): unknown {
  if (!active) return fn.apply(thisArg, args);
  const startedAt = Date.now();
  try {
    return fn.apply(thisArg, args);
  } finally {
    const ms = Date.now() - startedAt;
    taskCount += 1;
    taskTotal += ms;
    if (ms > taskMax) taskMax = ms;
    if (ms >= 50) {
      slowest.push({ ms, src: describe(fn) });
      slowest.sort((a, b) => b.ms - a.ms);
      slowest = slowest.slice(0, 3);
    }
  }
}

function wrapSchedule(original: AnyFn): AnyFn {
  return function (this: unknown, fn: unknown, ...rest: unknown[]) {
    if (typeof fn !== 'function') return original(fn, ...rest);
    const callback = fn as AnyFn;
    return original(function (this: unknown, ...args: unknown[]) {
      return run(callback, this, args);
    }, ...rest);
  };
}

if (!g.__resumeTaskProbeInstalled) {
  g.__resumeTaskProbeInstalled = true;
  g.setTimeout = wrapSchedule(g.setTimeout as AnyFn);
  g.setInterval = wrapSchedule(g.setInterval as AnyFn);
  if (typeof g.requestAnimationFrame === 'function') {
    g.requestAnimationFrame = wrapSchedule(g.requestAnimationFrame as AnyFn);
  }
}
