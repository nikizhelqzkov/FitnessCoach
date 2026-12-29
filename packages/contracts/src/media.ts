import { z } from 'zod';

export const VIDEO_STATUSES = ['draft', 'reviewed', 'rejected'] as const;
export const VideoStatus = z.enum(VIDEO_STATUSES);
export type VideoStatus = z.infer<typeof VideoStatus>;

export const VIDEO_SOURCES = ['commons', 'pixabay'] as const;
export const VideoSource = z.enum(VIDEO_SOURCES);
export type VideoSource = z.infer<typeof VideoSource>;

/** Excerpt of a real, freely licensed clip (Wikimedia Commons or Pixabay); files live in packages/content/media/video. */
export const VideoAsset = z.object({
  exerciseId: z.string().min(1),
  file: z.string().regex(/^[a-z0-9._-]+\.mp4$/),
  poster: z.string().regex(/^[a-z0-9._-]+\.jpg$/),
  source: VideoSource,
  title: z.string().min(1),
  author: z.string().min(1),
  license: z.string().regex(/^(CC0|Public domain|CC BY(-SA)? [1-4]\.0|Pixabay Content License)/i),
  licenseUrl: z.url().optional(),
  sourceUrl: z.url(),
  startMs: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  durationMs: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  status: VideoStatus,
});
export type VideoAsset = z.infer<typeof VideoAsset>;

export const VideoManifest = z.object({
  version: z.literal(3),
  videos: z.array(VideoAsset),
});
export type VideoManifest = z.infer<typeof VideoManifest>;
