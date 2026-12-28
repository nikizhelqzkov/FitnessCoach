import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, matchPrecache, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { createPartialResponse } from 'workbox-range-requests';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { isCacheStatusRequest, type CacheStatus } from './offlineProtocol';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<PrecacheEntry | string> };

const manifest = self.__WB_MANIFEST;
const base = new URL(self.registration.scope).pathname;

void self.skipWaiting();
clientsClaim();

// Safari plays <video> only from byte-range (206) responses, so clips are sliced out of the precache.
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.startsWith(`${base}video/`) && url.pathname.endsWith('.mp4'),
  async ({ request }) => {
    const cached = await matchPrecache(request.url);
    if (!cached) return fetch(request);
    return request.headers.has('range') ? createPartialResponse(request, cached) : cached;
  },
);

precacheAndRoute(manifest);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL(`${base}index.html`)));

async function cacheStatus(): Promise<CacheStatus> {
  const urls = manifest.map((entry) => (typeof entry === 'string' ? entry : entry.url));
  const hits = await Promise.all(urls.map((url) => matchPrecache(url)));
  return { cached: hits.filter((hit) => hit !== undefined).length, total: urls.length };
}

self.addEventListener('message', (event) => {
  const port = event.ports[0];
  if (!port || !isCacheStatusRequest(event.data)) return;
  event.waitUntil(cacheStatus().then((status) => port.postMessage(status)));
});
