import { useEffect, useReducer } from 'react';

/** Re-renders periodically; the displayed time always comes from the monotonic clock, never from tick counts. */
export function useTicker(intervalMs: number, active: boolean): void {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => tick(), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, active]);
}
