import { VideoManifest, type VideoAsset } from '@fc/contracts';
import manifest from '../media/videos.json';

export const VIDEOS: readonly VideoAsset[] = VideoManifest.parse(manifest).videos;

const SHOWN = new Map(VIDEOS.filter((v) => v.status !== 'rejected').map((v) => [v.exerciseId, v]));

/** Demo clip for an exercise; clips the trainer rejected are never shown. */
export function videoFor(exerciseId: string): VideoAsset | undefined {
  return SHOWN.get(exerciseId);
}
