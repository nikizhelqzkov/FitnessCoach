import { z } from 'zod';
import { IsoUtc, Uuid } from './common';
import { WorkSeconds } from './plan';

export const FREE_MAX_EXERCISES = 10;
export const TEMPLATE_NAME_MAX = 40;

export const FreeFormat = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('intervals'), workSec: WorkSeconds, rounds: z.number().int().min(1).max(10) }),
  z.object({ mode: z.literal('strength'), sets: z.number().int().min(1).max(10), reps: z.number().int().min(1).max(50) }),
]);
export type FreeFormat = z.infer<typeof FreeFormat>;

/** A workout the person composes from the catalog, outside the plan. */
export const FreeWorkoutSpec = z.object({
  locationId: z.string().min(1).max(40),
  exerciseIds: z
    .array(z.string().min(1))
    .min(1)
    .max(FREE_MAX_EXERCISES)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'duplicate_exercise' }),
  format: FreeFormat,
});
export type FreeWorkoutSpec = z.infer<typeof FreeWorkoutSpec>;

export const WorkoutTemplate = FreeWorkoutSpec.extend({
  schemaVersion: z.literal(1),
  id: Uuid,
  profileId: Uuid,
  name: z.string().trim().min(1).max(TEMPLATE_NAME_MAX),
  createdAtUtc: IsoUtc,
  updatedAtUtc: IsoUtc,
});
export type WorkoutTemplate = z.infer<typeof WorkoutTemplate>;
