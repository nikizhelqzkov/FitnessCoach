import { ExternalDemoManifest, VideoManifest, type ExternalDemo, type VideoAsset } from '@fc/contracts';
import links from '../media/links.json';
import manifest from '../media/videos.json';

export const VIDEOS: readonly VideoAsset[] = VideoManifest.parse(manifest).videos;
export const EXTERNAL_DEMOS: readonly ExternalDemo[] = ExternalDemoManifest.parse(links).links;

const SHOWN = new Map(VIDEOS.filter((v) => v.status !== 'rejected').map((v) => [v.exerciseId, v]));
const LINKED = new Map(EXTERNAL_DEMOS.filter((l) => l.status !== 'rejected').map((l) => [l.exerciseId, l]));

/** Demo clip for an exercise; clips the trainer rejected are never shown. */
export function videoFor(exerciseId: string): VideoAsset | undefined {
  return SHOWN.get(exerciseId);
}

/** YouTube demonstration opened outside the app; rejected links are never offered. */
export function externalDemoFor(exerciseId: string): ExternalDemo | undefined {
  return LINKED.get(exerciseId);
}
