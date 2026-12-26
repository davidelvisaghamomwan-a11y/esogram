/** Retry transient device-registration failures without repeatedly prompting. */
export function createPushRegistrationRetry(retry: () => void, canRetry: () => boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;

  const pause = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  return {
    failed() {
      pause();
      if (!canRetry()) return;
      const delay = Math.min(15_000 * 2 ** failures, 5 * 60_000);
      failures = Math.min(failures + 1, 5);
      timer = setTimeout(() => {
        timer = undefined;
        if (canRetry()) retry();
      }, delay);
    },
    pause,
    reset() { pause(); failures = 0; },
  };
}
