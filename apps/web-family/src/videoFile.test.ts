import { describe, expect, it } from 'vitest';
import { isBundledMediaFile, isSafeVideoFile, videoSources } from './videoFile';

describe('video file names', () => {
  it('accepts plain clip names from the manifest', () => {
    expect(isSafeVideoFile('bw-squat.mp4')).toBe(true);
    expect(isSafeVideoFile('cool_down.v2.mp4')).toBe(true);
  });

  it.each(['../secret.mp4', 'video/a.mp4', 'a.mp4?x=1', 'A.mp4', 'a.webm', '.mp4', 'https://x.test/a.mp4', 'a%2F.mp4', 'a.mp4 '])(
    'rejects %s',
    (name) => {
      expect(isSafeVideoFile(name)).toBe(false);
      expect(videoSources('/', name)).toBeUndefined();
    },
  );

  it('builds clip and poster URLs relative to the app base', () => {
    expect(videoSources('/FitnessCoach/', 'bw-squat.mp4')).toEqual({
      src: '/FitnessCoach/video/bw-squat.mp4',
      poster: '/FitnessCoach/video/bw-squat.jpg',
    });
    expect(videoSources('/', 'a.mp4')?.src).toBe('/video/a.mp4');
  });

  it('copies only clips and posters into the build', () => {
    expect(['a.mp4', 'a.jpg', '.gitkeep', 'videos.json', 'a.mov', '../a.jpg'].filter(isBundledMediaFile)).toEqual(['a.mp4', 'a.jpg']);
  });
});
