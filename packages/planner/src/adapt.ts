import type {
  AdaptationDecision,
  ExerciseCard,
  Feedback,
  PatternLevels,
  ProgressionState,
  SessionRecord,
  SetSessionStep,
  TemplateCode,
  TrainedPattern,
  WorkSeconds,
} from '@fc/contracts';
import { daysBetween } from './dates';
import { LONG_PAUSE_DAYS, MAX_LOAD_STEP_RATIO, RULES_VERSION, WORK_STEPS } from './rules';

export interface IntervalSessionSummary {
  localDate: string;
  template?: TemplateCode;
  plannedMinutes: number;
  workSec: number;
  workTotal: number;
  workConfirmed: number;
  feedback?: Feedback;
  state: SessionRecord['state'];
}

export function summarizeIntervalSession(rec: SessionRecord): IntervalSessionSummary {
  const work = rec.steps.filter((s) => s.type === 'timed' && s.kind === 'work');
  const first = work[0];
  return {
    localDate: rec.localDate,
    ...(rec.template ? { template: rec.template } : {}),
    plannedMinutes: rec.plannedMinutes,
    workSec: first?.type === 'timed' ? Math.round(first.durationMs / 1000) : 0,
    workTotal: work.length,
    workConfirmed: work.filter((s) => s.completion === 'completed').length,
    ...(rec.feedback ? { feedback: rec.feedback } : {}),
    state: rec.state,
  };
}

export type IntervalDecision = AdaptationDecision & { next: ProgressionState };

const decision = (
  action: AdaptationDecision['action'],
  reasonCode: string,
  next: ProgressionState,
  extra: Partial<AdaptationDecision> = {},
): IntervalDecision => ({
  rulesVersion: RULES_VERSION,
  action,
  reasonCode,
  requiresConfirmation: false,
  next,
  ...extra,
});

function comparable(a: IntervalSessionSummary, b: IntervalSessionSummary): boolean {
  return a.template === b.template && a.workSec === b.workSec && a.plannedMinutes === b.plannedMinutes;
}

function isEasyAndClean(s: IntervalSessionSummary): boolean {
  const f = s.feedback;
  return (
    s.state === 'completed' &&
    f !== undefined &&
    s.workTotal > 0 &&
    s.workConfirmed / s.workTotal >= 0.9 &&
    f.technique === 'good' &&
    f.effort <= 5 &&
    f.discomfort === 'none'
  );
}

function stepBackState(p: ProgressionState): { next: ProgressionState; change: AdaptationDecision['change'] } {
  const idx = WORK_STEPS.indexOf(p.workSec);
  if (idx > 0) {
    const to = WORK_STEPS[idx - 1] as WorkSeconds;
    return { next: { ...p, workSec: to }, change: { kind: 'work_rest', fromWorkSec: p.workSec, toWorkSec: to } };
  }
  const entries = Object.entries(p.levels) as [TrainedPattern, number][];
  const [pattern, level] = entries.reduce((best, e) => (e[1] > best[1] ? e : best), entries[0] as [TrainedPattern, number]);
  if (level <= 1) return { next: p, change: undefined };
  const levels: PatternLevels = { ...p.levels, [pattern]: level - 1 };
  return { next: { ...p, levels }, change: { kind: 'level', pattern, fromLevel: level, toLevel: level - 1 } };
}

function reportsPain(f: Feedback | undefined): boolean {
  return f?.discomfort === 'pain' || f?.discomfort === 'alarming' || f?.stopReason === 'pain' || f?.stopReason === 'alarming_symptom';
}

function reportsHardSession(f: Feedback | undefined): boolean {
  return f !== undefined && (f.technique === 'poor' || f.effort >= 8 || f.stopReason === 'fatigue');
}

/**
 * Interval adaptation rules in priority order (spec section 4.2):
 * 1 pain → stop; 2 hard/poor/fatigue → one step back; long pause → easy return;
 * 3 two comparable easy & clean sessions → propose ONE change with confirmation; otherwise keep.
 */
export function decideIntervalAdaptation(args: {
  history: readonly IntervalSessionSummary[];
  progression: ProgressionState;
  today: string;
  hasHarderVariant: (pattern: TrainedPattern, level: number) => boolean;
}): IntervalDecision {
  const { history, progression: p } = args;
  const last = history.at(-1);
  if (!last) return decision('keep', 'no_history', p);

  const f = last.feedback;
  if (reportsPain(f)) {
    return decision('stop', 'pain_reported', p);
  }
  if (f?.stopReason === 'interruption') {
    return decision('keep', 'interrupted_keep_level', p);
  }
  if (reportsHardSession(f)) {
    const back = stepBackState(p);
    return decision('step_back', 'hard_session', back.next, back.change ? { change: back.change } : {});
  }
  if (daysBetween(last.localDate, args.today) >= LONG_PAUSE_DAYS) {
    const back = stepBackState(p);
    return decision('easy_return', 'long_pause', back.next, back.change ? { change: back.change } : {});
  }
  if (!f) return decision('keep', 'missing_feedback', p);

  const prev = history.at(-2);
  if (!prev || !comparable(prev, last) || !isEasyAndClean(prev) || !isEasyAndClean(last)) {
    return decision('keep', 'criteria_not_met', p);
  }
  if (last.template === 'G') {
    return decision('keep', 'gym_no_auto_load', p);
  }
  const idx = WORK_STEPS.indexOf(p.workSec);
  if (idx < WORK_STEPS.length - 1) {
    const to = WORK_STEPS[idx + 1] as WorkSeconds;
    return decision('propose_progression', 'ready_to_progress', { ...p, workSec: to }, {
      requiresConfirmation: true,
      change: { kind: 'work_rest', fromWorkSec: p.workSec, toWorkSec: to },
    });
  }
  const order = (Object.entries(p.levels) as [TrainedPattern, number][])
    .filter(([pattern, level]) => level < 5 && args.hasHarderVariant(pattern, level))
    .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const target = order[0];
  if (!target) return decision('keep', 'no_harder_variant', p);
  const [pattern, level] = target;
  return decision(
    'propose_progression',
    'ready_to_progress',
    { ...p, workSec: 20, levels: { ...p.levels, [pattern]: level + 1 } },
    { requiresConfirmation: true, change: { kind: 'level', pattern, fromLevel: level, toLevel: level + 1 } },
  );
}

export function harderVariantChecker(cards: readonly ExerciseCard[]) {
  return (pattern: TrainedPattern, level: number) =>
    cards.some((c) => c.kind === 'main' && c.pattern === pattern && c.level === level + 1 && c.reviewStatus !== 'retired');
}

export interface ExercisePerformance {
  localDate: string;
  exerciseId: string;
  equipment?: string;
  loadKg?: number;
  workingSets: readonly SetSessionStep[];
  discomfort: Feedback['discomfort'];
  effort?: number;
}

export function performancesFrom(records: readonly SessionRecord[], exerciseId: string): ExercisePerformance[] {
  return records
    .filter((r) => r.state === 'completed' || r.state === 'stopped')
    .map((r) => {
      const sets = r.steps.filter(
        (s): s is SetSessionStep => s.type === 'set' && s.exerciseId === exerciseId && s.setType === 'working',
      );
      const first = sets[0];
      return {
        localDate: r.localDate,
        exerciseId,
        ...(first?.equipment ? { equipment: first.equipment } : {}),
        ...(first?.loadKg !== undefined ? { loadKg: first.loadKg } : {}),
        workingSets: sets,
        discomfort: r.feedback?.discomfort ?? 'none',
        ...(r.feedback ? { effort: r.feedback.effort } : {}),
      };
    })
    .filter((p) => p.workingSets.length > 0);
}

function topOfRangeClean(p: ExercisePerformance): boolean {
  return (
    p.discomfort === 'none' &&
    p.workingSets.every(
      (s) =>
        s.completion === 'completed' &&
        s.actualReps !== undefined &&
        s.actualReps >= s.targetRepMax &&
        s.technique === 'good' &&
        s.repsInReserve !== undefined &&
        s.repsInReserve >= 2 &&
        s.loadKg === p.loadKg,
    )
  );
}

const loadDecision = (action: AdaptationDecision['action'], reasonCode: string, extra: Partial<AdaptationDecision> = {}): AdaptationDecision => ({
  rulesVersion: RULES_VERSION,
  action,
  reasonCode,
  requiresConfirmation: false,
  ...extra,
});

/**
 * Strength progression (spec 4.1): two comparable top-of-range clean performances with ≥2 RIR
 * → propose the smallest available load step, with explicit confirmation. Never change sets, reps and load together.
 */
export function decideLoadProgression(args: {
  performances: readonly ExercisePerformance[];
  availableLoads?: readonly number[];
}): AdaptationDecision {
  const last = args.performances.at(-1);
  if (!last) return loadDecision('keep', 'no_history');
  if (last.discomfort === 'pain' || last.discomfort === 'alarming') return loadDecision('stop', 'pain_reported');
  const missedReps = last.workingSets.some(
    (s) => s.completion === 'completed' && s.actualReps !== undefined && s.actualReps < s.targetRepMin,
  );
  if (last.workingSets.some((s) => s.technique === 'poor') || (last.effort ?? 0) >= 9 || missedReps) {
    return loadDecision('reduce', 'hard_session');
  }
  const prev = args.performances.at(-2);
  if (!prev) return loadDecision('keep', 'criteria_not_met');
  const sameSetup = prev.equipment === last.equipment && prev.loadKg === last.loadKg && last.loadKg !== undefined;
  const hasFeedback = last.workingSets.every((s) => s.repsInReserve !== undefined && s.technique !== undefined);
  if (!hasFeedback) return loadDecision('keep', 'missing_feedback');
  if (!sameSetup || !topOfRangeClean(prev) || !topOfRangeClean(last)) return loadDecision('keep', 'criteria_not_met');

  const current = last.loadKg as number;
  const steps = [...(args.availableLoads ?? [])].sort((a, b) => a - b);
  if (steps.length === 0) return loadDecision('keep', 'missing_load_steps');
  const next = steps.find((w) => w > current);
  if (next === undefined) return loadDecision('keep', 'no_load_step');
  if (current > 0 && (next - current) / current > MAX_LOAD_STEP_RATIO) return loadDecision('keep', 'step_too_large');
  return loadDecision('propose_load_increase', 'ready_to_progress', {
    requiresConfirmation: true,
    change: { kind: 'load', exerciseId: last.exerciseId, fromKg: current, toKg: next },
  });
}
