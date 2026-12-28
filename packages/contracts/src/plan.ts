import { z } from 'zod';
import { IsoUtc, LocalDate, Uuid } from './common';
import { Equipment, LoadBasis, MovementPattern } from './exercise';
import { TrainingStyle } from './profile';

export const PLAN_DAYS = 56;

/** FREE marks a workout the person composed outside the plan; it never feeds plan adaptation. */
export const TEMPLATE_CODES = ['A', 'B', 'C', 'D', 'R', 'G', 'FA', 'FB', 'UPPER', 'LOWER', 'CARDIO', 'FREE'] as const;
export const TemplateCode = z.enum(TEMPLATE_CODES);
export type TemplateCode = z.infer<typeof TemplateCode>;

export const WorkoutMode = z.enum(['intervals', 'strength', 'cardio', 'recovery']);
export type WorkoutMode = z.infer<typeof WorkoutMode>;

export const TimedStepKind = z.enum(['warmup', 'work', 'rest', 'cooldown', 'mobility', 'steady']);
export type TimedStepKind = z.infer<typeof TimedStepKind>;

export const TimedStep = z.object({
  type: z.literal('timed'),
  id: z.string().min(1),
  kind: TimedStepKind,
  exerciseId: z.string().optional(),
  nextExerciseId: z.string().optional(),
  round: z.number().int().min(1).optional(),
  durationMs: z.number().int().positive(),
});
export type TimedStep = z.infer<typeof TimedStep>;

export const SetType = z.enum(['warmup', 'working']);
export type SetType = z.infer<typeof SetType>;

export const SetStep = z.object({
  type: z.literal('set'),
  id: z.string().min(1),
  exerciseId: z.string().min(1),
  exerciseVersion: z.number().int().min(1),
  equipment: Equipment.optional(),
  setType: SetType,
  setIndex: z.number().int().min(1),
  setCount: z.number().int().min(1),
  targetRepMin: z.number().int().min(1),
  targetRepMax: z.number().int().min(1),
  perSide: z.boolean(),
  restTargetSec: z.number().int().min(0),
  restRangeSec: z.tuple([z.number().int().min(0), z.number().int().min(0)]),
  loadBasis: LoadBasis,
  suggestedLoadKg: z.number().min(0).optional(),
});
export type SetStep = z.infer<typeof SetStep>;

export const PlanStep = z.discriminatedUnion('type', [TimedStep, SetStep]);
export type PlanStep = z.infer<typeof PlanStep>;

export const WorkSeconds = z.union([z.literal(20), z.literal(25), z.literal(30)]);
export type WorkSeconds = z.infer<typeof WorkSeconds>;

export const IntervalConfig = z.object({
  workSec: WorkSeconds,
  restSec: z.number().int().min(0),
  rounds: z.number().int().min(1),
  stationIds: z.array(z.string()).min(1),
});
export type IntervalConfig = z.infer<typeof IntervalConfig>;

export const Workout = z.object({
  template: TemplateCode,
  mode: WorkoutMode,
  intensity: z.enum(['normal', 'light']),
  plannedMinutes: z.number().int().min(10).max(120),
  estimatedSec: z.number().int().min(0),
  intervals: IntervalConfig.optional(),
  steps: z.array(PlanStep).min(1),
  missingPatterns: z.array(MovementPattern),
  reasonCodes: z.array(z.string()),
});
export type Workout = z.infer<typeof Workout>;

/** changed_today: the person adjusted this day only ("Промени днес"); re-planning keeps it as is. */
export const DayFlag = z.enum(['baseline_test', 'retest', 'deload', 'final', 'emphasis_choice', 'changed_today']);
export type DayFlag = z.infer<typeof DayFlag>;

export const PlanDay = z.object({
  date: LocalDate,
  week: z.number().int().min(1).max(8),
  kind: z.enum(['training', 'rest']),
  template: TemplateCode.optional(),
  mode: WorkoutMode.optional(),
  locationId: z.string().optional(),
  plannedMinutes: z.number().int().optional(),
  flags: z.array(DayFlag),
  walkSuggested: z.boolean(),
  workout: Workout.optional(),
});
export type PlanDay = z.infer<typeof PlanDay>;

const Level = z.number().int().min(1).max(5);

export const PatternLevels = z.object({
  push: Level,
  pull: Level,
  squat: Level,
  hinge: Level,
  core: Level,
  conditioning: Level,
});
export type PatternLevels = z.infer<typeof PatternLevels>;
export type TrainedPattern = keyof PatternLevels;

export const ProgressionState = z.object({
  workSec: WorkSeconds,
  levels: PatternLevels,
  emphasis: z.enum(['strength', 'conditioning']).optional(),
  /** Working loads the person confirmed, keyed `${exerciseId}|${equipment}`. */
  loads: z.record(z.string(), z.number().min(0).max(500)).optional(),
});
export type ProgressionState = z.infer<typeof ProgressionState>;

export const Plan = z.object({
  schemaVersion: z.literal(1),
  id: Uuid,
  profileId: Uuid,
  revision: z.number().int().min(1),
  createdAtUtc: IsoUtc,
  seed: z.string().min(1),
  rulesVersion: z.string().min(1),
  catalogVersion: z.string().min(1),
  startDate: LocalDate,
  timezone: z.string().min(1),
  trainingStyle: TrainingStyle,
  progression: ProgressionState,
  days: z.array(PlanDay).length(PLAN_DAYS),
  reasonCodes: z.array(z.string()),
});
export type Plan = z.infer<typeof Plan>;
