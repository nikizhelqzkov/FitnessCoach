import { WorkoutTemplate, type FreeWorkoutSpec } from '@fc/contracts';

export type TemplateResult = { ok: true; template: WorkoutTemplate } | { ok: false; errorKey: string };

/** Validates a personal template at the boundary; a name problem gets its own message. */
export function makeTemplate(args: { id: string; profileId: string; name: string; spec: FreeWorkoutSpec; nowUtc: string }): TemplateResult {
  const parsed = WorkoutTemplate.safeParse({
    schemaVersion: 1,
    id: args.id,
    profileId: args.profileId,
    name: args.name,
    locationId: args.spec.locationId,
    exerciseIds: args.spec.exerciseIds,
    format: args.spec.format,
    createdAtUtc: args.nowUtc,
    updatedAtUtc: args.nowUtc,
  });
  if (parsed.success) return { ok: true, template: parsed.data };
  const nameIssue = parsed.error.issues.some((i) => i.path[0] === 'name');
  return { ok: false, errorKey: nameIssue ? 'free.nameRequired' : 'free.invalid' };
}

export function specOf(t: WorkoutTemplate): FreeWorkoutSpec {
  return { locationId: t.locationId, exerciseIds: t.exerciseIds, format: t.format };
}
