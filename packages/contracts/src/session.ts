import { z } from 'zod';
import { IsoUtc, LocalDate, Uuid } from './common';
import { Equipment, LoadBasis } from './exercise';
import { SetType, TemplateCode, TimedStepKind } from './plan';

export const SessionState = z.enum(['ready', 'running', 'paused', 'completed', 'stopped']);
export type SessionState = z.infer<typeof SessionState>;

export const TERMINAL_STATES: readonly SessionState[] = ['completed', 'stopped'];

export const SessionMode = z.enum(['intervals', 'strength', 'mixed', 'cardio', 'recovery']);
export type SessionMode = z.infer<typeof SessionMode>;

export const Completion = z.enum(['pending', 'completed', 'skipped', 'unconfirmed', 'partial']);
export type Completion = z.infer<typeof Completion>;

export const SourceDevice = z.enum(['phone', 'watch', 'web']);
export type SourceDevice = z.infer<typeof SourceDevice>;

export const Technique = z.enum(['good', 'ok', 'poor']);
export type Technique = z.infer<typeof Technique>;

export const Discomfort = z.enum(['none', 'mild', 'pain', 'alarming']);
export type Discomfort = z.infer<typeof Discomfort>;

export const StopReason = z.enum([
  'fatigue',
  'pain',
  'alarming_symptom',
  'interruption',
  'time',
  'equipment_busy',
  'other',
]);
export type StopReason = z.infer<typeof StopReason>;

export const Readiness = z.enum(['normal', 'tired', 'pain', 'unwell']);
export type Readiness = z.infer<typeof Readiness>;

export const TimedSessionStep = z.object({
  type: z.literal('timed'),
  id: z.string().min(1),
  kind: TimedStepKind,
  exerciseId: z.string().optional(),
  durationMs: z.number().int().positive(),
  completion: Completion,
});
export type TimedSessionStep = z.infer<typeof TimedSessionStep>;

export const SetSessionStep = z.object({
  type: z.literal('set'),
  id: z.string().min(1),
  exerciseId: z.string().min(1),
  exerciseVersion: z.number().int().min(1),
  equipment: Equipment.optional(),
  setType: SetType,
  targetRepMin: z.number().int().min(1),
  targetRepMax: z.number().int().min(1),
  perSide: z.boolean(),
  loadBasis: LoadBasis,
  restTargetSec: z.number().int().min(0),
  completion: Completion,
  actualReps: z.number().int().min(0).max(200).optional(),
  loadKg: z.number().min(0).max(500).optional(),
  repsInReserve: z.number().int().min(0).max(10).optional(),
  restActualSec: z.number().int().min(0).optional(),
  technique: Technique.optional(),
});
export type SetSessionStep = z.infer<typeof SetSessionStep>;

export const SessionStep = z.discriminatedUnion('type', [TimedSessionStep, SetSessionStep]);
export type SessionStep = z.infer<typeof SessionStep>;

export const Feedback = z.object({
  effort: z.number().int().min(1).max(10),
  technique: Technique,
  discomfort: Discomfort,
  stopReason: StopReason.optional(),
  confirmedWorkIntervals: z.number().int().min(0).optional(),
  totalWorkIntervals: z.number().int().min(0).optional(),
  note: z.string().max(500).optional(),
});
export type Feedback = z.infer<typeof Feedback>;

export const AdaptationAction = z.enum([
  'stop',
  'step_back',
  'keep',
  'propose_progression',
  'easy_return',
  'propose_load_increase',
  'reduce',
]);
export type AdaptationAction = z.infer<typeof AdaptationAction>;

export const AdaptationChange = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('work_rest'), fromWorkSec: z.number().int(), toWorkSec: z.number().int() }),
  z.object({
    kind: z.literal('level'),
    pattern: z.string(),
    fromLevel: z.number().int(),
    toLevel: z.number().int(),
  }),
  z.object({
    kind: z.literal('load'),
    exerciseId: z.string(),
    fromKg: z.number(),
    toKg: z.number(),
  }),
]);
export type AdaptationChange = z.infer<typeof AdaptationChange>;

export const AdaptationDecision = z.object({
  rulesVersion: z.string(),
  action: AdaptationAction,
  reasonCode: z.string(),
  change: AdaptationChange.optional(),
  requiresConfirmation: z.boolean(),
  confirmed: z.boolean().optional(),
});
export type AdaptationDecision = z.infer<typeof AdaptationDecision>;

export const SessionRecord = z.object({
  schemaVersion: z.literal(1),
  sessionId: Uuid,
  profileId: Uuid,
  planId: Uuid.optional(),
  planRevision: z.number().int().min(1).optional(),
  planDate: LocalDate.optional(),
  template: TemplateCode.optional(),
  localDate: LocalDate,
  timezone: z.string().min(1),
  mode: SessionMode,
  plannedMinutes: z.number().int().min(1).max(180),
  exerciseVersionIds: z.array(z.string()),
  sourceDevice: SourceDevice,
  state: SessionState,
  seq: z.number().int().min(0),
  readiness: Readiness.optional(),
  startedAtUtc: IsoUtc.optional(),
  endedAtUtc: IsoUtc.optional(),
  /** Wall time since start, including pauses. */
  elapsedMs: z.number().int().min(0),
  /** Time progressed through the plan, including planned rests. */
  activeMs: z.number().int().min(0),
  pausedMs: z.number().int().min(0),
  steps: z.array(SessionStep),
  feedback: Feedback.optional(),
  adaptation: AdaptationDecision.optional(),
  updatedAtUtc: IsoUtc,
});
export type SessionRecord = z.infer<typeof SessionRecord>;
