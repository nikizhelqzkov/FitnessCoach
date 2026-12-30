import { localize, type CommandTone, type ExerciseCard, type Locale, type PlanStep, type TimedStep, type Workout } from '@fc/contracts';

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

/** What the voice reads about an exercise: its description and both technique cues, as full sentences. */
export function exerciseGuide(card: ExerciseCard, locale: Locale): string {
  return [card.description, ...card.cues]
    .map((text) => localize(text, locale).trim())
    .map((s) => (/[.!?…]$/.test(s) ? s : `${s}.`))
    .join(' ');
}

const joined = (...parts: string[]) => parts.filter(Boolean).join(' ');

/**
 * What the voice says when a step starts; captions show the same text. With `describe`, the description of an
 * exercise is read once: during the rest before it, otherwise when it starts.
 */
export function cuePhrase(
  step: PlanStep | undefined,
  tone: CommandTone,
  t: T,
  nameOf: (exerciseId: string) => string,
  describe?: (exerciseId: string) => string,
  previous?: PlanStep,
): string {
  if (!step) return t(`cues.${tone}.finished`);
  if (step.type === 'set') return nameOf(step.exerciseId);
  const name = step.exerciseId ? nameOf(step.exerciseId) : '';
  const about = (id: string | undefined) => (id && describe ? describe(id) : '');
  switch (step.kind) {
    case 'work': {
      const toldInRest = previous?.type === 'timed' && previous.kind === 'rest' && previous.nextExerciseId === step.exerciseId;
      return joined(t(`cues.${tone}.work`, { name }), toldInRest ? '' : about(step.exerciseId));
    }
    case 'rest':
      return step.nextExerciseId
        ? joined(t(`cues.${tone}.rest`, { next: nameOf(step.nextExerciseId) }), about(step.nextExerciseId))
        : t(`cues.${tone}.restLast`);
    default:
      return joined(t(`cues.${tone}.block`, { kind: t(`stepKinds.${step.kind}`), name }), about(step.exerciseId));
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
