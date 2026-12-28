import type { Catalog, Plan, PlanDay, Profile, ProgressionState, Workout } from '@fc/contracts';
import { PLAN_DAYS } from '@fc/contracts';
import { contextFor } from './catalog';
import { addDays, daysBetween } from './dates';
import { initialProgression } from './levels';
import { RULES_VERSION, type IntervalTemplate, type StrengthTemplate } from './rules';
import { screenProfile } from './safety';
import { buildCalendar, type CalendarDay } from './schedule';
import {
  buildCardioWorkout,
  buildIntervalWorkout,
  buildRecoveryWorkout,
  buildStrengthWorkout,
  type BuildResult,
} from './workouts';

export interface PlannerOptions {
  requireReviewed: boolean;
  lastLoads: ReadonlyMap<string, number>;
}

export const DEFAULT_OPTIONS: PlannerOptions = { requireReviewed: false, lastLoads: new Map() };

export interface GenerateInput {
  profile: Profile;
  catalog: Catalog;
  startDate: string;
  seed: string;
  planId: string;
  createdAtUtc: string;
  revision?: number;
  progression?: ProgressionState;
  options?: Partial<PlannerOptions>;
}

export type GenerateResult =
  | { status: 'ok'; plan: Plan; warnings: string[] }
  | { status: 'blocked'; reasonCodes: string[] }
  | { status: 'impossible'; reasonCodes: string[] };

const INTERVAL_TEMPLATES = new Set(['A', 'B', 'C', 'D', 'G']);
const STRENGTH_TEMPLATES = new Set(['FA', 'FB', 'UPPER', 'LOWER']);

export function buildWorkoutForDay(
  day: Pick<PlanDay, 'date' | 'template' | 'locationId' | 'plannedMinutes'> & { intensity?: 'normal' | 'light' },
  profile: Profile,
  catalog: Catalog,
  progression: ProgressionState,
  seed: string,
  options: PlannerOptions,
): BuildResult {
  const location = profile.locations.find((l) => l.id === day.locationId);
  if (!location || !day.template || !day.plannedMinutes) return { ok: false, reasonCodes: ['unknown_location'] };
  const ctx = contextFor(profile, location, options.requireReviewed);
  const cards = catalog.exercises;
  const preferIds = new Set(profile.knownExerciseIds);
  const intensity = day.intensity ?? 'normal';
  const daySeed = `${seed}:${day.template}`;
  if (INTERVAL_TEMPLATES.has(day.template)) {
    return buildIntervalWorkout({
      template: day.template as IntervalTemplate,
      minutes: day.plannedMinutes,
      workSec: progression.workSec,
      levels: progression.levels,
      intensity,
      cards,
      ctx,
      preferIds,
      seed: daySeed,
    });
  }
  if (STRENGTH_TEMPLATES.has(day.template)) {
    return buildStrengthWorkout({
      template: day.template as StrengthTemplate,
      minutes: day.plannedMinutes,
      goal: profile.goal,
      experience: profile.weightExperience,
      intensity,
      cards,
      ctx,
      preferIds,
      seed: daySeed,
      lastLoads: options.lastLoads,
    });
  }
  if (day.template === 'CARDIO') return buildCardioWorkout(cards, ctx, day.plannedMinutes, daySeed);
  return buildRecoveryWorkout(cards, ctx, day.plannedMinutes);
}

function toPlanDay(c: CalendarDay): PlanDay {
  return {
    date: c.date,
    week: c.week,
    kind: c.kind,
    ...(c.template ? { template: c.template } : {}),
    ...(c.mode ? { mode: c.mode } : {}),
    ...(c.locationId ? { locationId: c.locationId } : {}),
    ...(c.minutes ? { plannedMinutes: c.minutes } : {}),
    flags: c.flags,
    walkSuggested: c.walkSuggested,
  };
}

export function intensityOf(day: PlanDay, previous: PlanDay | undefined): 'normal' | 'light' {
  if (day.flags.includes('deload') && day.mode === 'intervals') return 'light';
  const heavy = (t?: string) => t !== undefined && ['A', 'B', 'C', 'D', 'G', 'FA', 'FB'].includes(t);
  if (previous?.kind === 'training' && heavy(previous.template) && heavy(day.template) && previous.workout?.intensity !== 'light') {
    return 'light';
  }
  return 'normal';
}

/** Concretises the next seven days from `fromDate`; earlier days keep their workouts unchanged. */
export function concretizeUpcoming(
  plan: Plan,
  profile: Profile,
  catalog: Catalog,
  fromDate: string,
  options: PlannerOptions = DEFAULT_OPTIONS,
): { plan: Plan; failures: { date: string; reasonCodes: string[] }[] } {
  const failures: { date: string; reasonCodes: string[] }[] = [];
  const until = addDays(fromDate, 6);
  const days: PlanDay[] = [];
  plan.days.forEach((day, i) => {
    const inWindow = daysBetween(fromDate, day.date) >= 0 && daysBetween(day.date, until) >= 0;
    const changedByPerson = day.flags.includes('changed_today') && day.workout !== undefined;
    if (!inWindow || day.kind !== 'training' || changedByPerson) {
      days.push(day);
      return;
    }
    const intensity = intensityOf(day, days[i - 1]);
    const res = buildWorkoutForDay({ ...day, intensity }, profile, catalog, plan.progression, `${plan.seed}:${day.date}`, options);
    if (res.ok) {
      days.push({ ...day, workout: res.workout });
    } else {
      failures.push({ date: day.date, reasonCodes: res.reasonCodes });
      const { workout: _drop, ...rest } = day;
      days.push(rest);
    }
  });
  return { plan: { ...plan, days }, failures };
}

export function generatePlan(input: GenerateInput): GenerateResult {
  const { profile } = input;
  const screen = screenProfile(profile);
  if (screen.status === 'blocked') return { status: 'blocked', reasonCodes: screen.reasonCodes };
  if (profile.schedule.length === 0) return { status: 'impossible', reasonCodes: ['no_schedule'] };
  const locationIds = new Set(profile.locations.map((l) => l.id));
  if (profile.schedule.some((s) => !locationIds.has(s.locationId))) {
    return { status: 'impossible', reasonCodes: ['unknown_location'] };
  }

  const options: PlannerOptions = { ...DEFAULT_OPTIONS, ...input.options };
  const calendar = buildCalendar(profile, input.startDate);
  const base: Plan = {
    schemaVersion: 1,
    id: input.planId,
    profileId: profile.id,
    revision: input.revision ?? 1,
    createdAtUtc: input.createdAtUtc,
    seed: input.seed,
    rulesVersion: RULES_VERSION,
    catalogVersion: input.catalog.catalogVersion,
    startDate: input.startDate,
    timezone: profile.timezone,
    trainingStyle: profile.trainingStyle,
    progression: input.progression ?? initialProgression(profile),
    days: calendar.map(toPlanDay),
    reasonCodes: screen.reasonCodes,
  };
  if (base.days.length !== PLAN_DAYS) throw new Error('Calendar must contain 56 days');

  const { plan, failures } = concretizeUpcoming(base, profile, input.catalog, input.startDate, options);
  const trainingInWindow = plan.days.filter((d) => d.kind === 'training' && daysBetween(input.startDate, d.date) < 7);
  if (trainingInWindow.length > 0 && trainingInWindow.every((d) => !d.workout)) {
    return { status: 'impossible', reasonCodes: [...new Set(failures.flatMap((f) => f.reasonCodes))] };
  }
  const warnings = [
    ...new Set([
      ...failures.flatMap((f) => f.reasonCodes),
      ...plan.days.flatMap((d) => (d.workout ? d.workout.reasonCodes : [])),
    ]),
  ];
  return { status: 'ok', plan, warnings };
}

export function workoutTotalMs(workout: Workout): number {
  return workout.steps.reduce((acc, s) => acc + (s.type === 'timed' ? s.durationMs : 0), 0);
}
