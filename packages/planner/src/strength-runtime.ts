import type { SessionState, Technique } from '@fc/contracts';

export interface SetResult {
  completion: 'completed' | 'skipped';
  actualReps?: number;
  loadKg?: number;
  repsInReserve?: number;
  technique?: Technique;
  restActualSec?: number;
}

/**
 * Event-driven strength session. The rest timer only signals readiness – it never advances
 * the set or records repetitions by itself.
 */
export interface StrengthRuntime {
  readonly state: SessionState;
  readonly setIds: readonly string[];
  readonly index: number;
  readonly phase: 'work' | 'rest';
  readonly restStartedAt: number | null;
  readonly restTargetMs: number;
  readonly restExtraMs: number;
  readonly results: Readonly<Record<string, SetResult>>;
  readonly startedAt: number | null;
  readonly endedAt: number | null;
  readonly pausedAccumMs: number;
  readonly pauseStartedAt: number | null;
  readonly seq: number;
  readonly recentCommandIds: readonly string[];
}

export type StrengthCommand = { at: number; commandId?: string; seq?: number } & (
  | { type: 'start' }
  | { type: 'complete_set'; result: Omit<SetResult, 'completion' | 'restActualSec'>; restTargetSec: number }
  | { type: 'skip_set'; restTargetSec: number }
  | { type: 'next_set' }
  | { type: 'extend_rest'; ms: number }
  | { type: 'add_set'; newSetId: string; afterSetId: string }
  /** Skips the current set and the following ones listed here (the rest of the exercise), then rests 0 s. */
  | { type: 'skip_sets'; setIds: readonly string[] }
  | { type: 'edit_set'; setId: string; result: Omit<SetResult, 'completion' | 'restActualSec'> }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'stop' }
  | { type: 'finish' }
);

export function createStrengthRuntime(setIds: readonly string[]): StrengthRuntime {
  return {
    state: 'ready',
    setIds,
    index: 0,
    phase: 'work',
    restStartedAt: null,
    restTargetMs: 0,
    restExtraMs: 0,
    results: {},
    startedAt: null,
    endedAt: null,
    pausedAccumMs: 0,
    pauseStartedAt: null,
    seq: 0,
    recentCommandIds: [],
  };
}

export function restStatus(rt: StrengthRuntime, now: number): { elapsedMs: number; remainingMs: number; ready: boolean } {
  if (rt.phase !== 'rest' || rt.restStartedAt === null) return { elapsedMs: 0, remainingMs: 0, ready: true };
  const elapsedMs = Math.max(0, now - rt.restStartedAt);
  const target = rt.restTargetMs + rt.restExtraMs;
  return { elapsedMs, remainingMs: Math.max(0, target - elapsedMs), ready: elapsedMs >= target };
}

export function strengthElapsed(rt: StrengthRuntime, now: number): { elapsedMs: number; pausedMs: number } {
  if (rt.startedAt === null) return { elapsedMs: 0, pausedMs: 0 };
  const end = rt.endedAt ?? now;
  const open = rt.pauseStartedAt !== null ? Math.max(0, end - rt.pauseStartedAt) : 0;
  return { elapsedMs: Math.max(0, end - rt.startedAt), pausedMs: rt.pausedAccumMs + open };
}

const isActive = (s: SessionState) => s === 'running' || s === 'paused';

function closeRest(rt: StrengthRuntime, at: number): Record<string, SetResult> {
  const prevId = rt.setIds[rt.index - 1];
  if (rt.phase !== 'rest' || rt.restStartedAt === null || !prevId) return { ...rt.results };
  const prev = rt.results[prevId];
  if (!prev) return { ...rt.results };
  return { ...rt.results, [prevId]: { ...prev, restActualSec: Math.round(Math.max(0, at - rt.restStartedAt) / 1000) } };
}

function isIgnored(rt: StrengthRuntime, cmd: StrengthCommand): boolean {
  if (cmd.commandId && rt.recentCommandIds.includes(cmd.commandId)) return true;
  if (cmd.seq !== undefined && cmd.seq <= rt.seq) return true;
  return rt.state === 'completed' || rt.state === 'stopped';
}

function recordSet(
  rt: StrengthRuntime,
  base: StrengthRuntime,
  cmd: Extract<StrengthCommand, { type: 'complete_set' | 'skip_set' }>,
): StrengthRuntime {
  const currentId = rt.setIds[rt.index];
  if (rt.state !== 'running' || rt.phase !== 'work' || !currentId) return rt;
  const result: SetResult =
    cmd.type === 'complete_set' ? { completion: 'completed', ...cmd.result } : { completion: 'skipped' };
  return {
    ...base,
    results: { ...rt.results, [currentId]: result },
    index: rt.index + 1,
    phase: 'rest',
    restStartedAt: cmd.at,
    restTargetMs: cmd.restTargetSec * 1000,
    restExtraMs: 0,
  };
}

function nextSet(rt: StrengthRuntime, base: StrengthRuntime, at: number): StrengthRuntime {
  if (rt.state !== 'running' || rt.phase !== 'rest') return rt;
  return { ...base, results: closeRest(rt, at), phase: 'work', restStartedAt: null, restExtraMs: 0 };
}

function skipSets(rt: StrengthRuntime, base: StrengthRuntime, setIds: readonly string[], at: number): StrengthRuntime {
  if (rt.state !== 'running' || rt.phase !== 'work') return rt;
  const wanted = new Set(setIds);
  let end = rt.index;
  while (end < rt.setIds.length && wanted.has(rt.setIds[end] as string)) end++;
  if (end === rt.index) return rt;
  const results = { ...rt.results };
  for (const id of rt.setIds.slice(rt.index, end)) results[id] = { completion: 'skipped' };
  return { ...base, results, index: end, phase: 'rest', restStartedAt: at, restTargetMs: 0, restExtraMs: 0 };
}

/** Inserts after `afterSetId`, but never before the current set, so finished sets keep their order. */
function addSet(rt: StrengthRuntime, base: StrengthRuntime, newSetId: string, afterSetId: string): StrengthRuntime {
  if (!isActive(rt.state) || rt.setIds.includes(newSetId)) return rt;
  const ids = [...rt.setIds];
  ids.splice(Math.max(rt.index, ids.indexOf(afterSetId) + 1), 0, newSetId);
  return { ...base, setIds: ids };
}

function editSet(
  rt: StrengthRuntime,
  base: StrengthRuntime,
  setId: string,
  result: Omit<SetResult, 'completion' | 'restActualSec'>,
): StrengthRuntime {
  const existing = rt.results[setId];
  if (!existing) return rt;
  return { ...base, results: { ...rt.results, [setId]: { ...existing, ...result, completion: 'completed' } } };
}

function resumeStrength(rt: StrengthRuntime, base: StrengthRuntime, at: number): StrengthRuntime {
  if (rt.state !== 'paused' || rt.pauseStartedAt === null) return rt;
  return { ...base, state: 'running', pausedAccumMs: rt.pausedAccumMs + (at - rt.pauseStartedAt), pauseStartedAt: null };
}

function endStrength(rt: StrengthRuntime, base: StrengthRuntime, at: number, finish: boolean): StrengthRuntime {
  const closePause = rt.pauseStartedAt !== null ? Math.max(0, at - rt.pauseStartedAt) : 0;
  return {
    ...base,
    results: closeRest(rt, at),
    state: finish && rt.state !== 'ready' ? 'completed' : 'stopped',
    endedAt: at,
    pausedAccumMs: rt.pausedAccumMs + closePause,
    pauseStartedAt: null,
    phase: 'work',
    restStartedAt: null,
  };
}

export function reduceStrength(rt: StrengthRuntime, cmd: StrengthCommand): StrengthRuntime {
  if (isIgnored(rt, cmd)) return rt;
  const base: StrengthRuntime = {
    ...rt,
    seq: Math.max(rt.seq + 1, cmd.seq ?? 0),
    recentCommandIds: cmd.commandId ? [...rt.recentCommandIds, cmd.commandId].slice(-64) : rt.recentCommandIds,
  };

  switch (cmd.type) {
    case 'start':
      return rt.state === 'ready' ? { ...base, state: 'running', startedAt: cmd.at } : rt;
    case 'complete_set':
    case 'skip_set':
      return recordSet(rt, base, cmd);
    case 'next_set':
      return nextSet(rt, base, cmd.at);
    case 'skip_sets':
      return skipSets(rt, base, cmd.setIds, cmd.at);
    case 'extend_rest':
      if (rt.phase !== 'rest') return rt;
      return { ...base, restExtraMs: rt.restExtraMs + Math.max(0, cmd.ms) };
    case 'add_set':
      return addSet(rt, base, cmd.newSetId, cmd.afterSetId);
    case 'edit_set':
      return editSet(rt, base, cmd.setId, cmd.result);
    case 'pause':
      return rt.state === 'running' ? { ...base, state: 'paused', pauseStartedAt: cmd.at } : rt;
    case 'resume':
      return resumeStrength(rt, base, cmd.at);
    case 'stop':
    case 'finish':
      return endStrength(rt, base, cmd.at, cmd.type === 'finish');
  }
}
