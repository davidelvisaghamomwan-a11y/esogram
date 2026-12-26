type Sample = { position: number; at: number };

export function createRankingWatch() {
  let previous: Sample | undefined;
  let played = 0;
  let seconds = 0;
  let rewatched = false;
  let loops = 0;

  return {
    sample(position: number, duration: number, rate: number, at: number, playing: boolean) {
      if (!playing || !Number.isFinite(position) || !(duration > 0)) {
        previous = undefined;
        return;
      }
      const last = previous;
      previous = { position, at };
      if (!last) return;
      const elapsed = (at - last.at) / 1000;
      if (elapsed <= 0 || elapsed > 1) return; // Ignore background gaps.
      let advance = position - last.position;
      const loop = last.position >= duration * 0.8 && position < duration * 0.2 && advance < 0;
      if (loop) advance += duration;
      const speed = Math.max(0.25, rate || 1);
      if (advance <= 0 || advance > elapsed * speed + 0.15) return; // Scrubs aren't watches.
      seconds += Math.min(elapsed, advance / speed);
      played += advance / duration;
      if (loop && played >= 0.8) {
        rewatched = true;
        loops += 1;
      }
    },
    result() {
      if (seconds <= 0) return null;
      const percent = Math.min(2, played);
      return { signal: percent < 0.25 && seconds < 2.5 ? 'skip' as const : 'watch' as const, seconds, percent, rewatched, loops };
    },
  };
}
