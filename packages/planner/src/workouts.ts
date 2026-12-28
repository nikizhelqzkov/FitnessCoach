import type {
  ExerciseCard,
  Goal,
  MovementPattern,
  PatternLevels,
  PlanStep,
  SetStep,
  TimedStep,
  TrainedPattern,
  WeightExperience,
  WorkSeconds,
  Workout,
} from '@fc/contracts';
import { eligibleAuxiliary, pickExercise, primaryEquipment, quietContext, type SelectionContext } from './catalog';
import {
  CATEGORY_PREFERENCE,
  INTERVAL_SLOTS,
  RECOVERY_MAX_MINUTES,
  STRENGTH_SLOTS,
  STRENGTH_TARGET_LEVEL,
  TRANSITION_SEC,
  intervalLayout,
  prescriptionFor,
  strengthCooldownSec,
  strengthWarmupSec,
  type IntervalTemplate,
  type StrengthTemplate,
} from './rules';

export type BuildResult = { ok: true; workout: Workout } | { ok: false; reasonCodes: string[] };

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

export function auxSteps(
  cards: readonly ExerciseCard[],
  ctx: SelectionContext,
  kind: 'warmup' | 'cooldown',
  durations: readonly number[],
  prefix: string,
): TimedStep[] {
  const pool = eligibleAuxiliary(cards, ctx, kind);
  return durations.map((durationMs, i) => {
    const card = pool.length > 0 ? pool[i % pool.length] : undefined;
    return {
      type: 'timed',
      id: `${prefix}${i + 1}`,
      kind,
      ...(card ? { exerciseId: card.id } : {}),
      durationMs,
    };
  });
}

const FALLBACK: Record<TrainedPattern, readonly TrainedPattern[]> = {
  push: ['core', 'squat'],
  pull: ['core', 'hinge'],
  squat: ['hinge', 'conditioning'],
  hinge: ['squat', 'core'],
  core: ['hinge', 'push'],
  conditioning: ['squat', 'core'],
};

export interface IntervalArgs {
  template: IntervalTemplate;
  minutes: number;
  workSec: WorkSeconds;
  levels: PatternLevels;
  intensity: 'normal' | 'light';
  cards: readonly ExerciseCard[];
  ctx: SelectionContext;
  preferIds: ReadonlySet<string>;
  seed: string;
}

function stationFor(
  a: IntervalArgs,
  ctx: SelectionContext,
  pattern: TrainedPattern,
  used: ReadonlySet<string>,
): { card?: ExerciseCard; missing: boolean } {
  const preference = a.template === 'G' ? CATEGORY_PREFERENCE.gym_calisthenics : CATEGORY_PREFERENCE.calisthenics;
  const level = Math.max(1, a.levels[pattern] - (a.intensity === 'light' ? 1 : 0));
  const pick = (p: TrainedPattern, exclude: ReadonlySet<string>) =>
    pickExercise(a.cards, ctx, {
      pattern: p,
      mode: 'intervals',
      targetLevel: p === pattern ? level : a.levels[p],
      categoryPreference: preference,
      exclude,
      preferIds: a.preferIds,
      seed: a.seed,
      variant: 0,
    });
  const card = pick(pattern, used) ?? pick(pattern, new Set());
  if (card) return { card, missing: false };
  for (const alt of FALLBACK[pattern]) {
    const fallback = pick(alt, used);
    if (fallback) return { card: fallback, missing: true };
  }
  return { missing: true };
}

export function roundSteps(stations: readonly ExerciseCard[], rounds: number, workSec: number, restMs: number): PlanStep[] {
  const steps: PlanStep[] = [];
  for (let r = 1; r <= rounds; r++) {
    stations.forEach((station, i) => {
      const next = stations[i + 1] ?? (r < rounds ? stations[0] : undefined);
      steps.push(
        { type: 'timed', id: `r${r}s${i + 1}`, kind: 'work', exerciseId: station.id, round: r, durationMs: workSec * 1000 },
        {
          type: 'timed',
          id: `r${r}s${i + 1}p`,
          kind: 'rest',
          round: r,
          durationMs: restMs,
          ...(next ? { nextExerciseId: next.id } : {}),
        },
      );
    });
  }
  return steps;
}

export function buildIntervalWorkout(a: IntervalArgs): BuildResult {
  const ctx = a.template === 'D' ? quietContext(a.ctx) : a.ctx;
  const workSec: WorkSeconds = a.intensity === 'light' ? 20 : a.workSec;
  const used = new Set<string>();
  const stations: ExerciseCard[] = [];
  const missing: MovementPattern[] = [];
  const reasonCodes: string[] = [];

  for (const pattern of INTERVAL_SLOTS[a.template]) {
    const station = stationFor(a, ctx, pattern, used);
    if (station.missing) {
      missing.push(pattern);
      reasonCodes.push(`pattern_unavailable_${pattern}`);
    }
    if (station.card) {
      stations.push(station.card);
      used.add(station.card.id);
    }
  }

  if (new Set(stations.map((s) => s.id)).size < 3) {
    return { ok: false, reasonCodes: [...reasonCodes, 'too_few_exercises'] };
  }
  const distinct = [...stations];
  for (let i = 0; i < 5 - distinct.length; i++) {
    stations.push(distinct[i % distinct.length] as ExerciseCard);
  }

  const layout = intervalLayout(a.minutes);
  const restMs = 60_000 - workSec * 1000;
  const steps: PlanStep[] = [
    ...auxSteps(a.cards, ctx, 'warmup', layout.warmupMs, 'w'),
    ...roundSteps(stations, layout.rounds, workSec, restMs),
    ...auxSteps(a.cards, ctx, 'cooldown', layout.cooldownMs, 'c'),
  ];

  const total = sum(steps.map((s) => (s.type === 'timed' ? s.durationMs : 0)));
  return {
    ok: true,
    workout: {
      template: a.template,
      mode: 'intervals',
      intensity: a.intensity,
      plannedMinutes: a.minutes,
      estimatedSec: total / 1000,
      intervals: { workSec, restSec: restMs / 1000, rounds: layout.rounds, stationIds: stations.map((s) => s.id) },
      steps,
      missingPatterns: missing,
      reasonCodes,
    },
  };
}

export function buildRecoveryWorkout(cards: readonly ExerciseCard[], ctx: SelectionContext, minutes: number): BuildResult {
  const total = Math.min(minutes, RECOVERY_MAX_MINUTES) * 60_000;
  const pool = [...eligibleAuxiliary(cards, ctx, 'warmup'), ...eligibleAuxiliary(cards, ctx, 'cooldown')];
  if (pool.length === 0) return { ok: false, reasonCodes: ['no_recovery_moves'] };
  const steps: TimedStep[] = [];
  for (let t = 0, i = 0; t < total; t += 60_000, i++) {
    const card = pool[i % pool.length] as ExerciseCard;
    steps.push({ type: 'timed', id: `m${i + 1}`, kind: 'mobility', exerciseId: card.id, durationMs: Math.min(60_000, total - t) });
  }
  return {
    ok: true,
    workout: {
      template: 'R',
      mode: 'recovery',
      intensity: 'light',
      plannedMinutes: Math.min(minutes, RECOVERY_MAX_MINUTES),
      estimatedSec: total / 1000,
      steps,
      missingPatterns: [],
      reasonCodes: [],
    },
  };
}

export function buildCardioWorkout(
  cards: readonly ExerciseCard[],
  ctx: SelectionContext,
  minutes: number,
  seed: string,
): BuildResult {
  const card = pickExercise(cards, ctx, {
    pattern: 'conditioning',
    mode: 'cardio',
    targetLevel: 1,
    categoryPreference: ['cardio', 'bodyweight'],
    exclude: new Set(),
    preferIds: new Set(),
    seed,
    variant: 0,
  });
  if (!card) return { ok: false, reasonCodes: ['no_cardio_option'] };
  const warm = minutes >= 20 ? 300_000 : 120_000;
  const cool = minutes >= 20 ? 300_000 : 120_000;
  const steady = minutes * 60_000 - warm - cool;
  const steps: TimedStep[] = [
    { type: 'timed', id: 'w1', kind: 'warmup', exerciseId: card.id, durationMs: warm },
    ...(steady > 0 ? [{ type: 'timed', id: 's1', kind: 'steady', exerciseId: card.id, durationMs: steady } as TimedStep] : []),
    { type: 'timed', id: 'c1', kind: 'cooldown', exerciseId: 'cd.slow_steps', durationMs: cool },
  ];
  return {
    ok: true,
    workout: {
      template: 'CARDIO',
      mode: 'cardio',
      intensity: 'normal',
      plannedMinutes: minutes,
      estimatedSec: sum(steps.map((s) => s.durationMs)) / 1000,
      steps,
      missingPatterns: [],
      reasonCodes: [],
    },
  };
}

export interface StrengthArgs {
  template: StrengthTemplate;
  minutes: number;
  goal: Goal;
  experience: WeightExperience;
  intensity: 'normal' | 'light';
  cards: readonly ExerciseCard[];
  ctx: SelectionContext;
  preferIds: ReadonlySet<string>;
  seed: string;
  /** Last confirmed working load per `${exerciseId}|${equipment}`. Never derived from body weight. */
  lastLoads: ReadonlyMap<string, number>;
}

interface PlannedExercise {
  card: ExerciseCard;
  priority: number;
  pattern: TrainedPattern;
  sets: number;
  warmupSet: boolean;
}

export const loadKey = (exerciseId: string, equipment: string | undefined) => `${exerciseId}|${equipment ?? 'none'}`;

function estimateSec(items: readonly PlannedExercise[], a: StrengthArgs): number {
  let total = strengthWarmupSec(a.minutes) + strengthCooldownSec(a.minutes);
  items.forEach((it, idx) => {
    const p = prescriptionFor(a.goal, a.experience, it.pattern);
    const reps = (p.repMin + p.repMax) / 2;
    const workSec = reps * it.card.repSeconds * (it.card.perSide ? 2 : 1);
    const setCount = it.sets + (it.warmupSet ? 1 : 0);
    total += it.card.setupSec + setCount * workSec + (setCount - 1) * p.restRange[0];
    if (idx < items.length - 1) total += TRANSITION_SEC;
  });
  return Math.round(total);
}

function fitToBudget(planned: PlannedExercise[], a: StrengthArgs, reasonCodes: string[]): PlannedExercise[] {
  const budget = a.minutes * 60;
  let items = planned;
  while (estimateSec(items, a) > budget && items.length > 2) {
    const worst = items.reduce((w, it, i) => (it.priority >= (items[w] as PlannedExercise).priority ? i : w), 0);
    items = items.filter((_, i) => i !== worst);
    reasonCodes.push('trimmed_for_time');
  }
  if (estimateSec(items, a) > budget) {
    items = items.map((it) => ({ ...it, warmupSet: false }));
  }
  if (estimateSec(items, a) > budget) {
    items = items.map((it) => ({ ...it, sets: Math.min(it.sets, 2) }));
  }
  if (estimateSec(items, a) > budget) reasonCodes.push('over_time_budget');
  return items;
}

function exerciseSteps(it: PlannedExercise, exIdx: number, a: StrengthArgs): SetStep[] {
  const p = prescriptionFor(a.goal, a.experience, it.pattern);
  const equipment = primaryEquipment(it.card, a.ctx.equipment);
  const last = a.lastLoads.get(loadKey(it.card.id, equipment));
  const base: Omit<SetStep, 'id' | 'setType' | 'setIndex' | 'setCount' | 'targetRepMin' | 'targetRepMax' | 'restTargetSec' | 'restRangeSec'> = {
    type: 'set',
    exerciseId: it.card.id,
    exerciseVersion: it.card.version,
    ...(equipment ? { equipment } : {}),
    perSide: it.card.perSide,
    loadBasis: it.card.loadBasis,
  };
  const steps: SetStep[] = [];
  if (it.warmupSet) {
    steps.push({
      ...base,
      id: `e${exIdx + 1}w`,
      setType: 'warmup',
      setIndex: 1,
      setCount: 1,
      targetRepMin: 6,
      targetRepMax: 8,
      restTargetSec: 60,
      restRangeSec: [45, 75],
    });
  }
  for (let s = 1; s <= it.sets; s++) {
    steps.push({
      ...base,
      id: `e${exIdx + 1}s${s}`,
      setType: 'working',
      setIndex: s,
      setCount: it.sets,
      targetRepMin: p.repMin,
      targetRepMax: p.repMax,
      restTargetSec: p.restRange[0],
      restRangeSec: [p.restRange[0], p.restRange[1]],
      ...(last !== undefined ? { suggestedLoadKg: last } : {}),
    });
  }
  return steps;
}

export function buildStrengthWorkout(a: StrengthArgs): BuildResult {
  const short = a.minutes <= 15;
  const preference =
    a.experience === 'beginner' ? CATEGORY_PREFERENCE.strength_beginner : CATEGORY_PREFERENCE.strength_experienced;
  const slots = short
    ? STRENGTH_SLOTS[a.template].filter((s) => s.priority === 1).slice(0, 2)
    : STRENGTH_SLOTS[a.template];
  const used = new Set<string>();
  const missing: MovementPattern[] = [];
  const reasonCodes: string[] = [];
  const planned: PlannedExercise[] = [];

  for (const slot of slots) {
    const card = pickExercise(a.cards, a.ctx, {
      pattern: slot.pattern,
      mode: 'strength',
      targetLevel: STRENGTH_TARGET_LEVEL[a.experience],
      categoryPreference: preference,
      exclude: used,
      preferIds: a.preferIds,
      seed: a.seed,
      variant: slot.variant,
    });
    if (!card) {
      missing.push(slot.pattern);
      reasonCodes.push(`pattern_unavailable_${slot.pattern}`);
      continue;
    }
    used.add(card.id);
    const p = prescriptionFor(a.goal, a.experience, slot.pattern);
    const lightDrop = a.intensity === 'light' ? 1 : 0;
    const sets = Math.max(1, short ? 2 : p.sets - lightDrop);
    const loadable = card.loadBasis !== 'bodyweight' && card.loadBasis !== 'band';
    planned.push({ card, priority: slot.priority, pattern: slot.pattern, sets, warmupSet: loadable && planned.length < 2 });
  }

  if (planned.length === 0) return { ok: false, reasonCodes: [...reasonCodes, 'too_few_exercises'] };
  const items = fitToBudget(planned, a, reasonCodes);

  const warmDur = strengthWarmupSec(a.minutes) * 1000;
  const warmParts = a.minutes <= 15 ? 4 : 5;
  const steps: PlanStep[] = [
    ...auxSteps(a.cards, a.ctx, 'warmup', Array.from({ length: warmParts }, () => warmDur / warmParts), 'w'),
    ...items.flatMap((it, exIdx) => exerciseSteps(it, exIdx, a)),
  ];
  const coolDur = strengthCooldownSec(a.minutes) * 1000;
  steps.push(...auxSteps(a.cards, a.ctx, 'cooldown', a.minutes <= 15 ? [coolDur] : [coolDur - 60_000, 60_000], 'c'));

  return {
    ok: true,
    workout: {
      template: a.template,
      mode: 'strength',
      intensity: a.intensity,
      plannedMinutes: a.minutes,
      estimatedSec: estimateSec(items, a),
      steps,
      missingPatterns: missing,
      reasonCodes,
    },
  };
}
