const SAFE_VIDEO_FILE = /^[a-z0-9._-]+\.mp4$/;
const BUNDLED_MEDIA_FILE = /^[a-z0-9._-]+\.(mp4|jpg)$/;

export function isSafeVideoFile(file: string): boolean {
  return SAFE_VIDEO_FILE.test(file);
}

/** Clips and their posters that the build copies from packages/content/media/video. */
export function isBundledMediaFile(file: string): boolean {
  return BUNDLED_MEDIA_FILE.test(file);
}

/** URLs of a bundled clip and its poster under `<base>video/`; undefined for anything that is not a plain clip name. */
export function videoSources(base: string, file: string): { src: string; poster: string } | undefined {
  if (!isSafeVideoFile(file)) return undefined;
  return { src: `${base}video/${file}`, poster: `${base}video/${file.slice(0, -'.mp4'.length)}.jpg` };
}
