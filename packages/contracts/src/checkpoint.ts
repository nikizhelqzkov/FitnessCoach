import { z } from 'zod';
import { IsoUtc, LocalDate, Uuid } from './common';
import { SetStep, TimedStep, Workout } from './plan';
import { Readiness, SessionState, Technique } from './session';

// Monotonic readings are only meaningful inside the process that wrote them; they may be negative after re-anchoring.
const Mono = z.number();
const MonoOrNull = Mono.nullable();
const CommandIds = z.array(z.string().min(1)).max(64).readonly();

export const TimedRuntimeSnapshot = z.object({
  state: SessionState,
  durationsMs: z.array(z.number().int().positive()).readonly(),
  totalMs: z.number().int().min(0),
  startedAt: MonoOrNull,
  pausedAccumMs: z.number().min(0),
  pauseStartedAt: MonoOrNull,
  endedAt: MonoOrNull,
  /** Negative after "back" rewound further than earlier skips moved forward. */
  skippedMs: z.number(),
  skippedSteps: z.array(z.number().int().min(0)).readonly(),
  seq: z.number().int().min(0),
  recentCommandIds: CommandIds,
});
export type TimedRuntimeSnapshot = z.infer<typeof TimedRuntimeSnapshot>;

export const SetResultSnapshot = z.object({
  completion: z.enum(['completed', 'skipped']),
  actualReps: z.number().int().min(0).max(200).optional(),
  loadKg: z.number().min(0).max(500).optional(),
  repsInReserve: z.number().int().min(0).max(10).optional(),
  technique: Technique.optional(),
  restActualSec: z.number().int().min(0).optional(),
});

export const StrengthRuntimeSnapshot = z.object({
  state: SessionState,
  setIds: z.array(z.string().min(1)).readonly(),
  index: z.number().int().min(0),
  phase: z.enum(['work', 'rest']),
  restStartedAt: MonoOrNull,
  restTargetMs: z.number().min(0),
  restExtraMs: z.number().min(0),
  results: z.record(z.string(), SetResultSnapshot).readonly(),
  startedAt: MonoOrNull,
  endedAt: MonoOrNull,
  pausedAccumMs: z.number().min(0),
  pauseStartedAt: MonoOrNull,
  seq: z.number().int().min(0),
  recentCommandIds: CommandIds,
});
export type StrengthRuntimeSnapshot = z.infer<typeof StrengthRuntimeSnapshot>;

export const CheckpointPhase = z.enum(['warmup', 'sets', 'cooldown', 'feedback']);
export type CheckpointPhase = z.infer<typeof CheckpointPhase>;

export const ACTIVE_CHECKPOINT_ID = 'active' as const;

/**
 * The one unfinished session, rewritten at start, step/set changes and pause/resume.
 * Transient: never part of a backup. `updatedAtUtc` and `savedMono` are the same instant on two clocks.
 */
export const SessionCheckpoint = z.object({
  schemaVersion: z.literal(2),
  id: z.literal(ACTIVE_CHECKPOINT_ID),
  profileId: Uuid,
  sessionId: Uuid,
  localDate: LocalDate,
  planDate: LocalDate.optional(),
  workout: Workout,
  readiness: Readiness.optional(),
  phase: CheckpointPhase,
  /** Where the session runs; absent means the phone. A watch session waits here for the watch's final result. */
  device: z.enum(['phone', 'watch']).optional(),
  startedAtUtc: IsoUtc,
  startedMono: Mono,
  endedMono: Mono.optional(),
  /** Pauses inside the warm-up/cool-down of a strength session that already ended. */
  auxPausedMs: z.number().min(0),
  alarming: z.boolean(),
  timed: z.object({ runtime: TimedRuntimeSnapshot, steps: z.array(TimedStep).min(1) }).optional(),
  strength: z.object({ runtime: StrengthRuntimeSnapshot, sets: z.array(SetStep) }).optional(),
  savedMono: Mono,
  updatedAtUtc: IsoUtc,
});
export type SessionCheckpoint = z.infer<typeof SessionCheckpoint>;
