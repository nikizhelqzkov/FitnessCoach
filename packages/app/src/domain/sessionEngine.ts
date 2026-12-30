import type { CommandTone, TimedStep } from '@fc/contracts';
import { cuePhrase } from './session';

type T = (key: string, params?: Record<string, string | number>) => string;

export type EngineActionName = 'pause' | 'resume' | 'stop';

/** A notification action; `at` is a reading of the same monotonic clock as `SessionPlatform.monotonicNow`. */
export interface EngineAction {
  action: EngineActionName;
  at: number;
}

export interface EngineStep {
  durationMs: number;
  /** Notification text for the step; the remaining time is appended natively. */
  title: string;
  /** Spoken when the step starts; empty for no voice. */
  phrase: string;
}

/** Cue plan in active milliseconds: steps start one after another, 3-2-1 beeps before step ends when `countdown`. */
export interface EngineTimeline {
  steps: EngineStep[];
  countdown: boolean;
  end: { kind: 'finish' | 'rest_ready'; phrase: string };
  /** Steps up to this index were already announced (-1: none). */
  announcedStep: number;
}

/** Re-anchors the native clock: `activeMs` was the active time at monotonic instant `at`. */
export interface EngineStatus {
  running: boolean;
  activeMs: number;
  at: number;
}

export interface EngineTexts {
  title: string;
  pause: string;
  resume: string;
  stop: string;
  paused: string;
}

/**
 * Plays the session cues on a monotonic clock in a foreground service, so they keep coming with the
 * screen off. While it runs, the screens must not play the same cues themselves.
 */
export interface SessionEngine {
  /** Resolves false when the service cannot run (permission denied, start refused); the caller keeps its own cues. */
  start(texts: EngineTexts): Promise<boolean>;
  setTimeline(timeline: EngineTimeline, status: EngineStatus): void;
  setStatus(status: EngineStatus): void;
  /** Nothing timed (a strength set in progress, a pause): the notification only shows the caption. */
  setIdle(caption: string, paused: boolean): void;
  stop(): void;
  onAction(listener: (action: EngineAction) => void): () => void;
}

export function engineTexts(t: T): EngineTexts {
  return {
    title: t('engine.title'),
    pause: t('session.pause'),
    resume: t('session.resume'),
    stop: t('session.stop'),
    paused: t('session.paused'),
  };
}

/** The same steps, phrases and countdown as the on-screen interval runner. */
export function timedTimeline(
  steps: readonly TimedStep[],
  tone: CommandTone,
  t: T,
  nameOf: (exerciseId: string) => string,
  announcedStep: number,
  describe?: (exerciseId: string) => string,
): EngineTimeline {
  return {
    steps: steps.map((s, i) => ({
      durationMs: s.durationMs,
      title: s.exerciseId ? `${t(`stepKinds.${s.kind}`)} · ${nameOf(s.exerciseId)}` : t(`stepKinds.${s.kind}`),
      phrase: cuePhrase(s, tone, t, nameOf, describe, steps[i - 1]),
    })),
    countdown: true,
    end: { kind: 'finish', phrase: cuePhrase(undefined, tone, t, nameOf) },
    announcedStep,
  };
}

/** The strength rest timer only signals readiness – the next set still waits for the person. */
export function restTimeline(restMs: number, title: string, tone: CommandTone, t: T): EngineTimeline {
  return {
    steps: [{ durationMs: Math.max(1, restMs), title, phrase: '' }],
    countdown: false,
    end: { kind: 'rest_ready', phrase: t(`cues.${tone}.restOver`) },
    announcedStep: 0,
  };
}
