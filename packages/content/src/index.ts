import type { Catalog, ExerciseCard } from '@fc/contracts';
import { BAR_BANDS } from './exercises/bar-bands';
import { BODYWEIGHT } from './exercises/bodyweight';
import { FREE_WEIGHTS } from './exercises/free-weights';
import { CARDIO, MACHINES } from './exercises/machines-cardio';
import { COOLDOWN, WARMUP } from './exercises/warmup-cooldown';

export const CATALOG_VERSION = '2026.12.27-draft.1';

export const EXERCISES: readonly ExerciseCard[] = [
  ...BODYWEIGHT,
  ...BAR_BANDS,
  ...FREE_WEIGHTS,
  ...MACHINES,
  ...CARDIO,
  ...WARMUP,
  ...COOLDOWN,
];

export const CATALOG: Catalog = { catalogVersion: CATALOG_VERSION, exercises: [...EXERCISES] };

const byId = new Map(EXERCISES.map((e) => [e.id, e]));

export function getExercise(id: string): ExerciseCard | undefined {
  return byId.get(id);
}
