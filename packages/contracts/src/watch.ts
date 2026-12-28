import { z } from 'zod';
import { IsoUtc, LocalDate, Uuid } from './common';
import { SessionMode, SessionState } from './session';

export const WATCH_PROTOCOL_VERSION = 1 as const;

const Base = {
  protocolVersion: z.literal(WATCH_PROTOCOL_VERSION),
  sessionId: Uuid,
  seq: z.number().int().min(0),
};

export const WatchStep = z.object({
  id: z.string().min(1),
  kind: z.enum(['warmup', 'work', 'rest', 'cooldown', 'mobility', 'steady', 'set']),
  title: z.string().max(40),
  durationMs: z.number().int().positive().optional(),
  targetRepMin: z.number().int().optional(),
  targetRepMax: z.number().int().optional(),
  lastLoadKg: z.number().optional(),
  restTargetSec: z.number().int().optional(),
});
export type WatchStep = z.infer<typeof WatchStep>;

export const WatchPlanMessage = z.object({
  ...Base,
  type: z.literal('plan'),
  mode: SessionMode,
  steps: z.array(WatchStep).min(1).max(400),
});
export type WatchPlanMessage = z.infer<typeof WatchPlanMessage>;

export const WatchCommandName = z.enum(['start', 'pause', 'resume', 'skip', 'complete_set', 'extend_rest', 'end']);
export type WatchCommandName = z.infer<typeof WatchCommandName>;

export const WatchCommandMessage = z.object({
  ...Base,
  type: z.literal('command'),
  commandId: Uuid,
  command: WatchCommandName,
  actualReps: z.number().int().min(0).max(200).optional(),
});
export type WatchCommandMessage = z.infer<typeof WatchCommandMessage>;

export const WatchStateMessage = z.object({
  ...Base,
  type: z.literal('state'),
  state: SessionState,
  stepIndex: z.number().int().min(0),
  elapsedMs: z.number().int().min(0),
  activeMs: z.number().int().min(0),
  pausedMs: z.number().int().min(0),
  ackCommandId: Uuid.optional(),
  heartRateBpm: z.number().int().min(20).max(250).optional(),
});
export type WatchStateMessage = z.infer<typeof WatchStateMessage>;

export const WatchAckMessage = z.object({
  ...Base,
  type: z.literal('ack'),
  ackCommandId: Uuid,
});
export type WatchAckMessage = z.infer<typeof WatchAckMessage>;

export const WatchMessage = z.discriminatedUnion('type', [
  WatchPlanMessage,
  WatchCommandMessage,
  WatchStateMessage,
  WatchAckMessage,
]);
export type WatchMessage = z.infer<typeof WatchMessage>;

export const Measurement = z.object({
  schemaVersion: z.literal(1),
  id: Uuid,
  profileId: Uuid,
  type: z.enum(['weight', 'waist']),
  value: z.number().positive().max(500),
  unit: z.enum(['kg', 'cm']),
  measuredAtUtc: IsoUtc,
  localDate: LocalDate,
  source: z.enum(['manual', 'health_connect', 'healthkit']),
  externalId: z.string().max(200).optional(),
  updatedAtUtc: IsoUtc,
});
export type Measurement = z.infer<typeof Measurement>;

export const FoodEntry = z.object({
  schemaVersion: z.literal(2),
  id: Uuid,
  profileId: Uuid,
  localDate: LocalDate,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  description: z.string().min(1).max(200),
  portionGrams: z.number().positive().max(5000).optional(),
  kcalPer100g: z.number().min(0).max(1000).optional(),
  state: z.enum(['raw', 'cooked', 'unknown']),
  waterMl: z.number().int().min(0).max(5000).optional(),
  /** Added in v2; entries written before have no answer. */
  habitDone: z.boolean().optional(),
  updatedAtUtc: IsoUtc,
});
export type FoodEntry = z.infer<typeof FoodEntry>;
