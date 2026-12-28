import { z } from 'zod';
import { IsoUtc } from './common';

export const VIDEO_STATUSES = ['draft', 'reviewed', 'rejected'] as const;
export const VideoStatus = z.enum(VIDEO_STATUSES);
export type VideoStatus = z.infer<typeof VideoStatus>;

/** AI-generated demo clip with provenance; files live in packages/content/media/video. */
export const VideoAsset = z.object({
  exerciseId: z.string().min(1),
  file: z.string().regex(/^[a-z0-9._-]+\.mp4$/),
  poster: z.string().regex(/^[a-z0-9._-]+\.jpg$/),
  trainer: z.enum(['f', 'm']),
  model: z.string().min(1),
  license: z.string().min(1),
  seed: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  durationMs: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  generatedAtUtc: IsoUtc,
  status: VideoStatus,
});
export type VideoAsset = z.infer<typeof VideoAsset>;

export const VideoManifest = z.object({
  version: z.literal(1),
  videos: z.array(VideoAsset),
});
export type VideoManifest = z.infer<typeof VideoManifest>;
