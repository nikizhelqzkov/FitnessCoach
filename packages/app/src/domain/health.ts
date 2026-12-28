import { TERMINAL_STATES, type Measurement, type SessionMode, type SessionRecord } from '@fc/contracts';
import { localDateOf, toIsoUtc } from '@fc/planner';
import { MEASUREMENT_LIMITS } from './measurements';

export type HealthAvailability = 'available' | 'unavailable' | 'update_required';
export type HealthAccess = 'write_exercise' | 'write_weight' | 'read_weight';
export const HEALTH_ACCESS: readonly HealthAccess[] = ['write_exercise', 'write_weight', 'read_weight'];

/** `id`/`version` become the Health Connect clientRecordId/clientRecordVersion, so a re-sync updates instead of duplicating. */
export interface HealthWorkout {
  id: string;
  version: number;
  title: string;
  mode: SessionMode;
  /** Which device ran the session; the watch counts as the recording device. */
  device: 'phone' | 'watch';
  startMs: number;
  endMs: number;
  timezone: string;
}

export interface HealthWeight {
  id: string;
  version: number;
  kg: number;
  timeMs: number;
  timezone: string;
}

/** A weight written by another app; our own records never come back. */
export interface ExternalWeight {
  externalId: string;
  kg: number;
  timeMs: number;
}

/** Health Connect on Android; absent on web, in tests and where the platform has none. */
export interface HealthStore {
  availability(): Promise<HealthAvailability>;
  granted(): Promise<HealthAccess[]>;
  /** Shows the system dialog; resolves with what is granted afterwards. */
  requestAccess(): Promise<HealthAccess[]>;
  revokeAccess(): Promise<void>;
  writeWorkouts(workouts: HealthWorkout[]): Promise<void>;
  writeWeights(weights: HealthWeight[]): Promise<void>;
  deleteWeights(ids: string[]): Promise<void>;
  readWeights(sinceMs: number): Promise<ExternalWeight[]>;
}

export const IMPORT_DAYS = 365;

const versionOf = (updatedAtUtc: string) => Date.parse(updatedAtUtc);

/** Finished workouts with a real start and end; anything else has nothing to record. */
export function toHealthWorkout(record: SessionRecord, title: string): HealthWorkout | undefined {
  if (!TERMINAL_STATES.includes(record.state) || !record.startedAtUtc) return undefined;
  const startMs = Date.parse(record.startedAtUtc);
  const endMs = record.endedAtUtc ? Date.parse(record.endedAtUtc) : startMs + record.elapsedMs;
  if (!(endMs > startMs)) return undefined;
  const device = record.sourceDevice === 'watch' ? 'watch' : 'phone';
  return { id: record.sessionId, version: versionOf(record.updatedAtUtc), title, mode: record.mode, device, startMs, endMs, timezone: record.timezone };
}

/** Only weights typed in this app; imported ones already live in Health Connect. */
export function toHealthWeight(m: Measurement, timezone: string): HealthWeight | undefined {
  if (m.type !== 'weight' || m.source !== 'manual') return undefined;
  return { id: m.id, version: versionOf(m.updatedAtUtc), kg: m.value, timeMs: Date.parse(m.measuredAtUtc), timezone };
}

export interface HealthBatch {
  workouts: HealthWorkout[];
  weights: HealthWeight[];
}

export interface BatchContext {
  access: readonly HealthAccess[];
  /** clientRecordId → version already written in this run of the app. */
  synced: ReadonlyMap<string, number>;
  title: (record: SessionRecord) => string;
  timezone: string;
}

/** What still has to be written, limited to the types the user allowed. */
export function pendingBatch(sessions: readonly SessionRecord[], measurements: readonly Measurement[], ctx: BatchContext): HealthBatch {
  const fresh = <T extends { id: string; version: number }>(x: T | undefined): x is T => !!x && ctx.synced.get(x.id) !== x.version;
  return {
    workouts: ctx.access.includes('write_exercise') ? sessions.map((s) => toHealthWorkout(s, ctx.title(s))).filter(fresh) : [],
    weights: ctx.access.includes('write_weight') ? measurements.map((m) => toHealthWeight(m, ctx.timezone)).filter(fresh) : [],
  };
}

export interface ImportContext {
  profileId: string;
  nowUtcMs: number;
  timezone: string;
  newId: () => string;
}

/** New external weights as measurements; already imported records (same externalId) and implausible values are skipped. */
export function importedWeights(existing: readonly Measurement[], incoming: readonly ExternalWeight[], ctx: ImportContext): Measurement[] {
  const known = new Set(existing.flatMap((m) => (m.externalId ? [m.externalId] : [])));
  const { min, max } = MEASUREMENT_LIMITS.weight;
  const nowUtc = toIsoUtc(ctx.nowUtcMs);
  const fresh = incoming.filter((w) => !known.has(w.externalId) && w.kg >= min && w.kg <= max && w.externalId.length <= 200);
  const unique = [...new Map(fresh.map((w) => [w.externalId, w])).values()];
  return unique.map((w) => ({
    schemaVersion: 1,
    id: ctx.newId(),
    profileId: ctx.profileId,
    type: 'weight',
    value: Math.round(w.kg * 10) / 10,
    unit: 'kg',
    measuredAtUtc: toIsoUtc(w.timeMs),
    localDate: localDateOf(w.timeMs, ctx.timezone),
    source: 'health_connect',
    externalId: w.externalId,
    updatedAtUtc: nowUtc,
  }));
}
