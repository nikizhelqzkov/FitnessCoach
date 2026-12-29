import { z } from 'zod';
import { LocalDate, LocalizedText } from './common';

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

export const LINK_MATCHES = ['exact', 'variant'] as const;

/** Demonstration on YouTube; only opened outside the app, never downloaded or embedded. */
export const ExternalDemo = z.object({
  exerciseId: z.string().min(1),
  youtubeId: z.string().regex(/^[\w-]{11}$/),
  title: z.string().min(1),
  channel: z.string().min(1),
  match: z.enum(LINK_MATCHES),
  note: LocalizedText,
  status: VideoStatus,
});
export type ExternalDemo = z.infer<typeof ExternalDemo>;

export const ExternalDemoManifest = z.object({
  version: z.literal(1),
  checkedAt: LocalDate,
  links: z.array(ExternalDemo),
});
export type ExternalDemoManifest = z.infer<typeof ExternalDemoManifest>;

export function youtubeUrl(youtubeId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}`;
}
