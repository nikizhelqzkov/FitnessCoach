export const CACHE_STATUS_REQUEST = 'fc-cache-status';

export interface CacheStatus {
  cached: number;
  total: number;
}

export type OfflineState =
  | { kind: 'unsupported' }
  | { kind: 'checking' }
  | { kind: 'caching'; cached: number; total: number }
  | { kind: 'ready' };

export function isCacheStatusRequest(data: unknown): boolean {
  return typeof data === 'object' && data !== null && 'type' in data && data.type === CACHE_STATUS_REQUEST;
}

export function isCacheStatus(data: unknown): data is CacheStatus {
  return typeof data === 'object' && data !== null && 'cached' in data && 'total' in data && typeof data.cached === 'number' && typeof data.total === 'number';
}

/** Ready only when an active worker confirms that every precached file is in the cache. */
export function offlineState(status: CacheStatus | undefined, active: boolean): OfflineState {
  if (active && status && status.total > 0 && status.cached >= status.total) return { kind: 'ready' };
  return { kind: 'caching', cached: status?.cached ?? 0, total: status?.total ?? 0 };
}
