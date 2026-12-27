import { useEffect, useState } from 'react';

/** Re-renders periodically; the displayed time always comes from the monotonic clock, never from tick counts. */
export function useTicker(intervalMs: number, active: boolean): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setTick((n) => n + 1), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, active]);
}
