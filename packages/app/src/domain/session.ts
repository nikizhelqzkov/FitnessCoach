import type { CommandTone, PlanStep, TimedStep, Workout } from '@fc/contracts';

/** Platform port for an active session: monotonic clock and cues. Android uses a TurboModule, web uses browser APIs. */
export interface SessionPlatform {
  /** Milliseconds from a clock that keeps counting while the device sleeps. */
  monotonicNow(): number;
  speak(text: string): void;
  beep(kind: 'countdown' | 'start' | 'finish'): void;
  vibrate(ms: number): void;
  keepAwake(on: boolean): void;
  speechAvailable(): Promise<boolean>;
}

export const silentPlatform: SessionPlatform = {
  monotonicNow: () => Date.now(),
  speak: () => undefined,
  beep: () => undefined,
  vibrate: () => undefined,
  keepAwake: () => undefined,
  speechAvailable: async () => false,
};

type T = (key: string, params?: Record<string, string | number>) => string;

export function timedSteps(workout: Workout): TimedStep[] {
  return workout.steps.filter((s): s is TimedStep => s.type === 'timed');
}

export function isTimedWorkout(workout: Workout): boolean {
  return workout.steps.every((s) => s.type === 'timed');
}

/** What the voice says when a step starts; captions show the same text. */
export function cuePhrase(
  step: PlanStep | undefined,
  tone: CommandTone,
  t: T,
  nameOf: (exerciseId: string) => string,
): string {
  if (!step) return t(`cues.${tone}.finished`);
  if (step.type === 'set') return nameOf(step.exerciseId);
  const name = step.exerciseId ? nameOf(step.exerciseId) : '';
  switch (step.kind) {
    case 'work':
      return t(`cues.${tone}.work`, { name });
    case 'rest':
      return step.nextExerciseId
        ? t(`cues.${tone}.rest`, { next: nameOf(step.nextExerciseId) })
        : t(`cues.${tone}.restLast`);
    default:
      return t(`cues.${tone}.block`, { kind: t(`stepKinds.${step.kind}`), name });
  }
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Work-interval count of the elapsed part – used for "Изпълних всички" confirmation. */
export function elapsedWorkCount(steps: readonly TimedStep[], activeMs: number): number {
  let acc = 0;
  let count = 0;
  for (const s of steps) {
    acc += s.durationMs;
    if (acc > activeMs) break;
    if (s.kind === 'work') count++;
  }
  return count;
}
