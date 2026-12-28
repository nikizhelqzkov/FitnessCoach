import { FreeWorkoutSpec, type Catalog, type ExerciseCard, type FreeFormat, type PlanStep, type Profile, type SetStep, type Workout } from '@fc/contracts';
import { contextFor, isEligible, primaryEquipment, type SelectionContext } from './catalog';
import {
  FREE_FRAME_MINUTES,
  FREE_STRENGTH_REST_SEC,
  INTERVAL_SLOT_MS,
  intervalLayout,
  strengthCooldownSec,
  strengthWarmupSec,
} from './rules';
import { screenProfile } from './safety';
import { auxSteps, loadKey, roundSteps, type BuildResult } from './workouts';

export type FreeMode = FreeFormat['mode'];
type IntervalFormat = Extract<FreeFormat, { mode: 'intervals' }>;
type StrengthFormat = Extract<FreeFormat, { mode: 'strength' }>;

/** Main exercises that may be picked at this place – the same filters (equipment, exclusions, floor, noise) as the plan. */
export function freeCandidates(profile: Profile, catalog: Catalog, locationId: string, mode: FreeMode): ExerciseCard[] {
  const location = profile.locations.find((l) => l.id === locationId);
  if (!location) return [];
  const ctx = contextFor(profile, location, false);
  return catalog.exercises.filter((c) => c.kind === 'main' && isEligible(c, ctx, mode));
}

const timedMs = (steps: readonly PlanStep[]) => steps.reduce((a, s) => a + (s.type === 'timed' ? s.durationMs : 0), 0);
const minutesFor = (totalSec: number) => Math.min(120, Math.max(10, Math.ceil(totalSec / 60)));

function intervalWorkout(cards: ExerciseCard[], all: readonly ExerciseCard[], ctx: SelectionContext, f: IntervalFormat): Workout {
  const layout = intervalLayout(FREE_FRAME_MINUTES);
  const restMs = INTERVAL_SLOT_MS - f.workSec * 1000;
  const steps: PlanStep[] = [
    ...auxSteps(all, ctx, 'warmup', layout.warmupMs, 'w'),
    ...roundSteps(cards, f.rounds, f.workSec, restMs),
    ...auxSteps(all, ctx, 'cooldown', layout.cooldownMs, 'c'),
  ];
  const totalSec = timedMs(steps) / 1000;
  return {
    template: 'FREE',
    mode: 'intervals',
    intensity: 'normal',
    plannedMinutes: minutesFor(totalSec),
    estimatedSec: totalSec,
    intervals: { workSec: f.workSec, restSec: restMs / 1000, rounds: f.rounds, stationIds: cards.map((c) => c.id) },
    steps,
    missingPatterns: [],
    reasonCodes: [],
  };
}

function freeSets(card: ExerciseCard, exIdx: number, ctx: SelectionContext, f: StrengthFormat, lastLoads: ReadonlyMap<string, number>): SetStep[] {
  const equipment = primaryEquipment(card, ctx.equipment);
  const last = lastLoads.get(loadKey(card.id, equipment));
  return Array.from({ length: f.sets }, (_, s) => ({
    type: 'set',
    id: `e${exIdx + 1}s${s + 1}`,
    exerciseId: card.id,
    exerciseVersion: card.version,
    ...(equipment ? { equipment } : {}),
    setType: 'working',
    setIndex: s + 1,
    setCount: f.sets,
    targetRepMin: f.reps,
    targetRepMax: f.reps,
    perSide: card.perSide,
    restTargetSec: FREE_STRENGTH_REST_SEC,
    restRangeSec: [FREE_STRENGTH_REST_SEC, FREE_STRENGTH_REST_SEC],
    loadBasis: card.loadBasis,
    ...(last !== undefined ? { suggestedLoadKg: last } : {}),
  }));
}

function strengthWorkout(
  cards: ExerciseCard[],
  all: readonly ExerciseCard[],
  ctx: SelectionContext,
  f: StrengthFormat,
  lastLoads: ReadonlyMap<string, number>,
): Workout {
  const warmMs = strengthWarmupSec(FREE_FRAME_MINUTES) * 1000;
  const sets = cards.flatMap((card, i) => freeSets(card, i, ctx, f, lastLoads));
  const steps: PlanStep[] = [
    ...auxSteps(all, ctx, 'warmup', [warmMs / 4, warmMs / 4, warmMs / 4, warmMs / 4], 'w'),
    ...sets,
    ...auxSteps(all, ctx, 'cooldown', [strengthCooldownSec(FREE_FRAME_MINUTES) * 1000], 'c'),
  ];
  const repsSec = cards.reduce((a, c) => a + c.setupSec + f.sets * f.reps * c.repSeconds * (c.perSide ? 2 : 1), 0);
  const totalSec = Math.round(timedMs(steps) / 1000 + repsSec + Math.max(0, sets.length - 1) * FREE_STRENGTH_REST_SEC);
  return {
    template: 'FREE',
    mode: 'strength',
    intensity: 'normal',
    plannedMinutes: minutesFor(totalSec),
    estimatedSec: totalSec,
    steps,
    missingPatterns: [],
    reasonCodes: [],
  };
}

/** A workout outside the plan, built only from exercises the plan itself would allow here. */
export function buildFreeWorkout(input: {
  spec: FreeWorkoutSpec;
  profile: Profile;
  catalog: Catalog;
  lastLoads: ReadonlyMap<string, number>;
}): BuildResult {
  const { profile, catalog } = input;
  const screen = screenProfile(profile);
  if (screen.status === 'blocked') return { ok: false, reasonCodes: screen.reasonCodes };
  const parsed = FreeWorkoutSpec.safeParse(input.spec);
  if (!parsed.success) return { ok: false, reasonCodes: ['invalid_free_workout'] };
  const spec = parsed.data;
  const location = profile.locations.find((l) => l.id === spec.locationId);
  if (!location) return { ok: false, reasonCodes: ['unknown_location'] };
  const ctx = contextFor(profile, location, false);
  const byId = new Map(catalog.exercises.map((c) => [c.id, c]));
  const cards = spec.exerciseIds.map((id) => byId.get(id));
  const usable = (c: ExerciseCard | undefined): c is ExerciseCard => c !== undefined && c.kind === 'main' && isEligible(c, ctx, spec.format.mode);
  if (!cards.every(usable)) return { ok: false, reasonCodes: ['exercise_unavailable'] };
  const workout =
    spec.format.mode === 'intervals'
      ? intervalWorkout(cards, catalog.exercises, ctx, spec.format)
      : strengthWorkout(cards, catalog.exercises, ctx, spec.format, input.lastLoads);
  return { ok: true, workout };
}
