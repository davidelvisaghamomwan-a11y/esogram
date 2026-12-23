/** Stop waiting when the caller leaves or a deadline expires, even if a provider ignores cancellation. */
export function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const cancel = () => {
      const error = new Error('Request cancelled or timed out');
      error.name = 'AbortError';
      reject(error);
    };
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    work.then(resolve, reject).then(() => signal.removeEventListener('abort', cancel));
  });
}
