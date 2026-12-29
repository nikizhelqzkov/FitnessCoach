import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXERCISES } from './index';
import { EXTERNAL_DEMOS, externalDemoFor, VIDEOS, videoFor } from './videos';

interface SourcesFile {
  exercises: Record<string, { name: string; terms: string[] }>;
  clips: Record<string, { title?: string; pixabay?: number; startS: number; endS: number }>;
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

  it('every chosen clip is a Commons file or a Pixabay video with a forward trim window', () => {
    for (const [id, clip] of Object.entries(sources.clips)) {
      expect(sources.exercises[id], id).toBeDefined();
      const ref = clip.pixabay === undefined ? clip.title : `pixabay:${clip.pixabay}`;
      expect(ref, id).toMatch(/^(File:.+\.(webm|ogv|mp4|mpg|mpeg)|pixabay:[1-9]\d*)$/i);
      expect(clip.endS, id).toBeGreaterThan(clip.startS);
    }
  });

  it('every manifest entry belongs to a chosen clip and ships its video and poster', () => {
    for (const v of VIDEOS) {
      const pick = sources.clips[v.exerciseId];
      expect(pick, v.exerciseId).toBeDefined();
      expect(v.source, v.exerciseId).toBe(pick?.pixabay === undefined ? 'commons' : 'pixabay');
      expect(existsSync(new URL(`../media/video/${v.file}`, import.meta.url)), v.file).toBe(true);
      expect(existsSync(new URL(`../media/video/${v.poster}`, import.meta.url)), v.poster).toBe(true);
    }
  });

  it('never offers a clip the trainer rejected', () => {
    for (const v of VIDEOS.filter((x) => x.status === 'rejected')) expect(videoFor(v.exerciseId)).toBeUndefined();
  });

  it('external links point to catalog cards, one per card, and rejected links are never offered', () => {
    const ids = EXTERNAL_DEMOS.map((l) => l.exerciseId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(EXERCISES.some((e) => e.id === id), id).toBe(true);
    for (const l of EXTERNAL_DEMOS.filter((x) => x.status === 'rejected')) expect(externalDemoFor(l.exerciseId)).toBeUndefined();
  });

  it('every card has a bundled clip or an external demonstration', () => {
    const uncovered = EXERCISES.filter((e) => !VIDEOS.some((v) => v.exerciseId === e.id) && !externalDemoFor(e.id));
    expect(uncovered.map((e) => e.id)).toEqual([]);
  });
});
