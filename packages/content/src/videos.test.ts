import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXERCISES } from './index';
import { VIDEOS, videoFor } from './videos';

interface SourcesFile {
  exercises: Record<string, { name: string; terms: string[] }>;
  clips: Record<string, { title: string; startS: number; endS: number }>;
}

const sources = JSON.parse(readFileSync(new URL('../../../tools/media/sources.json', import.meta.url), 'utf8')) as SourcesFile;

describe('real demo videos', () => {
  it('every catalog card has search terms under its Bulgarian name', () => {
    expect(Object.keys(sources.exercises).sort()).toEqual(EXERCISES.map((e) => e.id).sort());
    for (const [id, ex] of Object.entries(sources.exercises)) {
      expect(ex.terms.length, id).toBeGreaterThan(0);
      expect(ex.name, id).toBe(EXERCISES.find((e) => e.id === id)?.name.bg);
    }
  });

  it('every chosen clip is a Commons file with a forward trim window', () => {
    for (const [id, clip] of Object.entries(sources.clips)) {
      expect(sources.exercises[id], id).toBeDefined();
      expect(clip.title, id).toMatch(/^File:.+\.(webm|ogv|mp4|mpg|mpeg)$/i);
      expect(clip.endS, id).toBeGreaterThan(clip.startS);
    }
  });

  it('every manifest entry belongs to a chosen clip and ships its video and poster', () => {
    for (const v of VIDEOS) {
      expect(sources.clips[v.exerciseId], v.exerciseId).toBeDefined();
      expect(existsSync(new URL(`../media/video/${v.file}`, import.meta.url)), v.file).toBe(true);
      expect(existsSync(new URL(`../media/video/${v.poster}`, import.meta.url)), v.poster).toBe(true);
    }
  });

  it('never offers a clip the trainer rejected', () => {
    for (const v of VIDEOS.filter((x) => x.status === 'rejected')) expect(videoFor(v.exerciseId)).toBeUndefined();
  });
});
