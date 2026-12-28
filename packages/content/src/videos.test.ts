import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXERCISES } from './index';
import { VIDEOS, videoFor } from './videos';

interface PromptFile {
  trainers: Record<string, string>;
  scenes: Record<string, string>;
  motions: Record<string, string>;
  items: { id: string; name: string; trainer: string; scene: string; motion: string; action: string }[];
}

const prompts = JSON.parse(readFileSync(new URL('../../../tools/media/prompts.json', import.meta.url), 'utf8')) as PromptFile;

describe('AI demo videos', () => {
  it('every catalog card has exactly one generation prompt with a known trainer and scene', () => {
    const ids = prompts.items.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(EXERCISES.map((e) => e.id).sort());
    for (const p of prompts.items) {
      expect(prompts.trainers[p.trainer], p.id).toBeDefined();
      expect(prompts.scenes[p.scene], p.id).toBeDefined();
      expect(prompts.motions[p.motion], p.id).toBeDefined();
      expect(p.name, p.id).toBe(EXERCISES.find((e) => e.id === p.id)?.name.bg);
    }
  });

  it('every manifest entry belongs to a card and ships its video and poster', () => {
    const ids = new Set(EXERCISES.map((e) => e.id));
    for (const v of VIDEOS) {
      expect(ids.has(v.exerciseId), v.exerciseId).toBe(true);
      expect(existsSync(new URL(`../media/video/${v.file}`, import.meta.url)), v.file).toBe(true);
      expect(existsSync(new URL(`../media/video/${v.poster}`, import.meta.url)), v.poster).toBe(true);
    }
  });

  it('never offers a clip the trainer rejected', () => {
    for (const v of VIDEOS.filter((x) => x.status === 'rejected')) expect(videoFor(v.exerciseId)).toBeUndefined();
  });
});
