import { CACHE_STATUS_REQUEST, isCacheStatus, offlineState, type CacheStatus, type OfflineState } from './offlineProtocol';

const STATUS_TIMEOUT_MS = 3000;

export function registerServiceWorker(base: string): Promise<ServiceWorkerRegistration> | undefined {
  if (!('serviceWorker' in navigator)) return undefined;
  return navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
}

function askCacheStatus(worker: ServiceWorker): Promise<CacheStatus | undefined> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(undefined), STATUS_TIMEOUT_MS);
    channel.port1.onmessage = (event: MessageEvent<unknown>) => {
      clearTimeout(timer);
      resolve(isCacheStatus(event.data) ? event.data : undefined);
    };
    worker.postMessage({ type: CACHE_STATUS_REQUEST }, [channel.port2]);
  });
}

/** Asks the active worker first (it has everything after the first install), otherwise the one still installing. */
export async function readOfflineState(registration: ServiceWorkerRegistration): Promise<OfflineState> {
  const worker = registration.active ?? registration.waiting ?? registration.installing;
  const status = worker ? await askCacheStatus(worker) : undefined;
  return offlineState(status, registration.active !== null);
}

export function isStandalone(): boolean {
  const legacy = (navigator as Navigator & { standalone?: boolean }).standalone;
  return legacy === true || globalThis.matchMedia?.('(display-mode: standalone)').matches === true;
}
