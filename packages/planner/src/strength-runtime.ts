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
  | { type: 'add_set'; newSetId: string }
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

export function reduceStrength(rt: StrengthRuntime, cmd: StrengthCommand): StrengthRuntime {
  if (cmd.commandId && rt.recentCommandIds.includes(cmd.commandId)) return rt;
  if (cmd.seq !== undefined && cmd.seq <= rt.seq) return rt;
  if (rt.state === 'completed' || rt.state === 'stopped') return rt;
  const base: StrengthRuntime = {
    ...rt,
    seq: Math.max(rt.seq + 1, cmd.seq ?? 0),
    recentCommandIds: cmd.commandId ? [...rt.recentCommandIds, cmd.commandId].slice(-64) : rt.recentCommandIds,
  };
  const currentId = rt.setIds[rt.index];

  switch (cmd.type) {
    case 'start':
      return rt.state === 'ready' ? { ...base, state: 'running', startedAt: cmd.at } : rt;
    case 'complete_set':
    case 'skip_set': {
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
    case 'next_set':
      if (rt.state !== 'running' || rt.phase !== 'rest') return rt;
      return { ...base, results: closeRest(rt, cmd.at), phase: 'work', restStartedAt: null, restExtraMs: 0 };
    case 'extend_rest':
      if (rt.phase !== 'rest') return rt;
      return { ...base, restExtraMs: rt.restExtraMs + Math.max(0, cmd.ms) };
    case 'add_set': {
      if (!isActive(rt.state) || rt.setIds.includes(cmd.newSetId)) return rt;
      const ids = [...rt.setIds];
      ids.splice(rt.index, 0, cmd.newSetId);
      return { ...base, setIds: ids };
    }
    case 'edit_set': {
      const existing = rt.results[cmd.setId];
      if (!existing) return rt;
      return { ...base, results: { ...rt.results, [cmd.setId]: { ...existing, ...cmd.result, completion: 'completed' } } };
    }
    case 'pause':
      return rt.state === 'running' ? { ...base, state: 'paused', pauseStartedAt: cmd.at } : rt;
    case 'resume':
      if (rt.state !== 'paused' || rt.pauseStartedAt === null) return rt;
      return { ...base, state: 'running', pausedAccumMs: rt.pausedAccumMs + (cmd.at - rt.pauseStartedAt), pauseStartedAt: null };
    case 'stop':
    case 'finish': {
      const closePause = rt.pauseStartedAt !== null ? Math.max(0, cmd.at - rt.pauseStartedAt) : 0;
      return {
        ...base,
        results: closeRest(rt, cmd.at),
        state: cmd.type === 'finish' && rt.state !== 'ready' ? 'completed' : 'stopped',
        endedAt: cmd.at,
        pausedAccumMs: rt.pausedAccumMs + closePause,
        pauseStartedAt: null,
        phase: 'work',
        restStartedAt: null,
      };
    }
  }
}
