import type { Equipment, ExerciseCategory, Goal, TemplateCode, TrainedPattern, WeightExperience, WorkSeconds } from '@fc/contracts';

/** Bump whenever a rule below changes; stored in every plan and adaptation decision. */
export const RULES_VERSION = 'rules-2026.12.30.1';

/**
 * Energy estimate (Compendium of Physical Activities, adult values): kcal/min = MET × 3.5 × kg / 200.
 * An estimate for motivation, ±20–30 %; never a medical or dietary number.
 */
export const MET_BY_CATEGORY: Readonly<Record<ExerciseCategory, number>> = {
  bodyweight: 3.8, // calisthenics, moderate effort
  bar_bands: 3.5, // resistance training, moderate
  free_weights: 3.5,
  machines: 3.5,
  cardio: 4.3, // brisk walking
  warmup: 2.5,
  cooldown: 2.3, // mild stretching
};
export const MET_BY_EXERCISE: Readonly<Record<string, number>> = {
  'c.stationary_bike': 5.0,
  'c.elliptical': 5.0,
  'c.treadmill_walk': 3.5,
  'c.brisk_walk': 4.3,
};
export const MET_REST = 1.3; // standing quietly
export const MET_SET_REST = 1.5; // between strength sets
export const MET_WITHOUT_EXERCISE = { warmup: 2.5, cooldown: 2.3, mobility: 2.3, work: 3.8, steady: 4.3 } as const;
export const SEC_PER_REP = 4;
export const MIN_SET_SEC = 20;
/** Session effort (RPE 1–10) scales the estimate: an easy day burns less than a hard one. */
export const EFFORT_SCALE = { easyMax: 3, easy: 0.85, hardMin: 8, hard: 1.15 } as const;
export const PLANNED_RANGE = { low: 0.8, high: 1.2 } as const;

export const WORK_STEPS: readonly WorkSeconds[] = [20, 25, 30];
export const INTERVAL_SLOT_MS = 60_000;
export const STATIONS_PER_ROUND = 5;
export const ROUND_MS = INTERVAL_SLOT_MS * STATIONS_PER_ROUND;
export const TRANSITION_SEC = 45;
export const LONG_PAUSE_DAYS = 7;

export type IntervalTemplate = Extract<TemplateCode, 'A' | 'B' | 'C' | 'D' | 'G'>;
export type StrengthTemplate = Extract<TemplateCode, 'FA' | 'FB' | 'UPPER' | 'LOWER'>;

export const INTERVAL_SLOTS: Record<IntervalTemplate, readonly TrainedPattern[]> = {
  A: ['squat', 'push', 'hinge', 'core', 'conditioning'],
  B: ['pull', 'squat', 'core', 'hinge', 'conditioning'],
  C: ['conditioning', 'squat', 'conditioning', 'push', 'core'],
  D: ['squat', 'push', 'hinge', 'core', 'conditioning'],
  G: ['squat', 'push', 'pull', 'hinge', 'core'],
};

export interface StrengthSlot {
  pattern: TrainedPattern;
  priority: 1 | 2 | 3;
  /** 0 = best match, 1 = second-best (used to make day B differ from day A). */
  variant: 0 | 1;
}

export const STRENGTH_SLOTS: Record<StrengthTemplate, readonly StrengthSlot[]> = {
  FA: [
    { pattern: 'squat', priority: 1, variant: 0 },
    { pattern: 'push', priority: 1, variant: 0 },
    { pattern: 'pull', priority: 1, variant: 0 },
    { pattern: 'hinge', priority: 2, variant: 0 },
    { pattern: 'core', priority: 3, variant: 0 },
  ],
  FB: [
    { pattern: 'squat', priority: 1, variant: 1 },
    { pattern: 'push', priority: 1, variant: 1 },
    { pattern: 'pull', priority: 1, variant: 1 },
    { pattern: 'hinge', priority: 2, variant: 1 },
    { pattern: 'core', priority: 3, variant: 1 },
  ],
  UPPER: [
    { pattern: 'push', priority: 1, variant: 0 },
    { pattern: 'pull', priority: 1, variant: 0 },
    { pattern: 'push', priority: 2, variant: 1 },
    { pattern: 'pull', priority: 2, variant: 1 },
    { pattern: 'core', priority: 3, variant: 0 },
  ],
  LOWER: [
    { pattern: 'squat', priority: 1, variant: 0 },
    { pattern: 'hinge', priority: 1, variant: 0 },
    { pattern: 'squat', priority: 2, variant: 1 },
    { pattern: 'hinge', priority: 2, variant: 1 },
    { pattern: 'core', priority: 3, variant: 1 },
  ],
};

export const CATEGORY_PREFERENCE: Record<'calisthenics' | 'gym_calisthenics' | 'strength_beginner' | 'strength_experienced', readonly ExerciseCategory[]> = {
  calisthenics: ['bodyweight', 'bar_bands', 'free_weights', 'machines', 'cardio'],
  gym_calisthenics: ['bar_bands', 'bodyweight', 'machines', 'free_weights', 'cardio'],
  strength_beginner: ['machines', 'free_weights', 'bar_bands', 'bodyweight', 'cardio'],
  strength_experienced: ['free_weights', 'machines', 'bar_bands', 'bodyweight', 'cardio'],
};

export const STRENGTH_TARGET_LEVEL: Record<WeightExperience, number> = {
  beginner: 1,
  returning: 2,
  regular: 3,
};

export interface Prescription {
  sets: number;
  repMin: number;
  repMax: number;
  restRange: readonly [number, number];
}

/**
 * Demonstration ranges from the product spec (section 4.1). They are design hypotheses
 * that the trainer must validate before any public use.
 */
export function prescriptionFor(goal: Goal, experience: WeightExperience, pattern: TrainedPattern): Prescription {
  if (pattern === 'core') {
    return { sets: experience === 'regular' ? 3 : 2, repMin: 6, repMax: 8, restRange: [60, 90] };
  }
  if (goal === 'strength' && experience === 'regular') {
    return { sets: 3, repMin: 5, repMax: 8, restRange: [150, 180] };
  }
  const sets = experience === 'beginner' ? 2 : 3;
  if (pattern === 'hinge' && experience === 'beginner') {
    return { sets, repMin: 10, repMax: 12, restRange: [60, 90] };
  }
  return { sets, repMin: 8, repMax: 12, restRange: [90, 120] };
}

export interface TimedLayout {
  warmupMs: readonly number[];
  rounds: number;
  cooldownMs: readonly number[];
}

/** 15 min is the reference template: 2:00 warm-up + 2 × 5:00 rounds + 3:00 cool-down = 900 000 ms. */
export function intervalLayout(minutes: number): TimedLayout {
  const short = minutes < 20;
  const warmupMs = short ? [30_000, 30_000, 30_000, 30_000] : [60_000, 60_000, 60_000, 60_000, 60_000];
  const cooldownMs = short ? [120_000, 60_000] : [180_000, 120_000];
  const fixed = warmupMs.reduce((a, b) => a + b, 0) + cooldownMs.reduce((a, b) => a + b, 0);
  const rounds = Math.max(1, Math.floor((minutes * 60_000 - fixed) / ROUND_MS));
  return { warmupMs, rounds, cooldownMs };
}

export function strengthWarmupSec(minutes: number): number {
  return minutes <= 15 ? 120 : 300;
}

export function strengthCooldownSec(minutes: number): number {
  return minutes <= 15 ? 60 : 180;
}

export const MAX_LOAD_STEP_RATIO = 0.15;
export const RECOVERY_MAX_MINUTES = 20;

/** Session lengths offered in the questionnaire and in "Промени днес". */
export const SESSION_MINUTE_CHOICES: readonly number[] = [15, 30, 45, 60];

export const FREE_ROUND_CHOICES: readonly number[] = [1, 2, 3, 4, 5, 6];
export const FREE_SET_CHOICES: readonly number[] = [1, 2, 3, 4, 5];
export const FREE_REP_CHOICES: readonly number[] = [5, 6, 8, 10, 12, 15, 20];
export const FREE_STRENGTH_REST_SEC = 90;
/** Free workouts always get the short warm-up and cool-down of a 15-minute session. */
export const FREE_FRAME_MINUTES = 15;

/**
 * How the person describes available loads: `list` = every weight they own (dumbbells "2, 4, 6"),
 * `increment` = the smallest step on a stack or bar (one value). Profile keys are equipment ids.
 */
export type LoadStepKind = 'list' | 'increment';

export interface LoadStepGroup {
  id: 'dumbbells' | 'kettlebell' | 'barbell' | 'machines';
  kind: LoadStepKind;
  equipment: readonly Equipment[];
}

// Assisted pull-up machines are left out: more assistance means less load.
export const LOAD_STEP_GROUPS: readonly LoadStepGroup[] = [
  { id: 'dumbbells', kind: 'list', equipment: ['dumbbells'] },
  { id: 'kettlebell', kind: 'list', equipment: ['kettlebell'] },
  { id: 'barbell', kind: 'increment', equipment: ['barbell'] },
  {
    id: 'machines',
    kind: 'increment',
    equipment: [
      'cable_station',
      'machine_leg_press',
      'machine_chest_press',
      'machine_incline_press',
      'machine_seated_row',
      'machine_lat_pulldown',
      'machine_leg_curl',
      'machine_leg_extension',
      'machine_shoulder_press',
    ],
  },
];
