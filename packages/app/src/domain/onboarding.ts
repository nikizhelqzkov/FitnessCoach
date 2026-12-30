import type {
  CommandTone,
  Comfort,
  DailyActivity,
  ExcludableTag,
  Goal,
  Location,
  Profile,
  SafetyAnswers,
  ScheduleDay,
  Tracking,
  TrainingStyle,
  WeightExperience,
} from '@fc/contracts';
import { DEFAULT_PREFERENCES, Profile as ProfileSchema, SUPPORT_EQUIPMENT } from '@fc/contracts';

export type StyleChoice = TrainingStyle | 'suggest';

/** Everything the questionnaire collects; optional fields stay undefined until answered or skipped. */
export interface OnboardingDraft {
  adultConfirmed: boolean;
  age?: number;
  goal?: Goal;
  styleChoice?: StyleChoice;
  confirmedStyle?: TrainingStyle;
  commandTone: CommandTone;
  weightExperience?: WeightExperience;
  heightCm?: number;
  weightKg?: number;
  targetWeightChangeKg?: number;
  dailyActivity?: DailyActivity;
  recentTrainingDaysPerWeek?: number;
  chairStandComfort: Comfort;
  wallSupportComfort: Comfort;
  safety: SafetyAnswers;
  excludedTags: ExcludableTag[];
  locations: Location[];
  /** Stable supports (wall, chair, bar, anchor, bench) count only after explicit confirmation. */
  supportsConfirmed: Record<string, boolean>;
  schedule: ScheduleDay[];
  tracking: Tracking;
}

export const STEPS = [
  'age',
  'goal',
  'style',
  'experience',
  'body',
  'day',
  'activity',
  'safety',
  'locations',
  'styleConfirm',
  'schedule',
  'tracking',
] as const;
export type StepId = (typeof STEPS)[number];

/** "Предложи ми" can only be resolved once goal, experience and locations are known. */
export function visibleSteps(d: OnboardingDraft): StepId[] {
  return STEPS.filter((s) => s !== 'styleConfirm' || d.styleChoice === 'suggest');
}

export function emptyDraft(): OnboardingDraft {
  return {
    adultConfirmed: false,
    commandTone: 'calm',
    chairStandComfort: 'unknown',
    wallSupportComfort: 'unknown',
    safety: { doctorProhibition: false, symptomsOnExertion: false, currentPain: false, specialConditions: false, unsure: false },
    excludedTags: [],
    locations: [
      { id: 'home', kind: 'home', name: 'home', equipment: [], floorAvailable: true, noiseSensitive: false },
    ],
    supportsConfirmed: {},
    schedule: [],
    tracking: { weight: false, waist: false, journal: false, watch: false },
  };
}

/** Whether the person may move past a step. Optional data (body, day) can always be skipped. */
export function stepComplete(step: StepId, d: OnboardingDraft): boolean {
  switch (step) {
    case 'age':
      return d.adultConfirmed && d.age !== undefined && d.age >= 18;
    case 'goal':
      return d.goal !== undefined;
    case 'style':
      return d.styleChoice !== undefined;
    case 'styleConfirm':
      return d.styleChoice !== 'suggest' || d.confirmedStyle !== undefined;
    case 'experience':
      return d.weightExperience !== undefined;
    case 'body':
    case 'day':
    case 'activity':
    case 'safety':
    case 'tracking':
      return true;
    case 'locations':
      return d.locations.length > 0;
    case 'schedule':
      return d.schedule.length > 0 && d.schedule.every((s) => d.locations.some((l) => l.id === s.locationId));
  }
}

/** Re-opens the questionnaire with the saved answers so edits never start from scratch. */
export function draftFromProfile(p: Profile): OnboardingDraft {
  return {
    adultConfirmed: p.adultConfirmed,
    age: p.age,
    goal: p.goal,
    styleChoice: p.trainingStyle,
    commandTone: p.commandTone,
    weightExperience: p.weightExperience,
    ...(p.heightCm !== undefined ? { heightCm: p.heightCm } : {}),
    ...(p.weightKg !== undefined ? { weightKg: p.weightKg } : {}),
    ...(p.targetWeightChangeKg !== undefined ? { targetWeightChangeKg: p.targetWeightChangeKg } : {}),
    dailyActivity: p.dailyActivity,
    ...(p.recentTrainingDaysPerWeek !== undefined ? { recentTrainingDaysPerWeek: p.recentTrainingDaysPerWeek } : {}),
    chairStandComfort: p.chairStandComfort,
    wallSupportComfort: p.wallSupportComfort,
    safety: p.safety,
    excludedTags: p.excludedTags,
    locations: p.locations,
    supportsConfirmed: Object.fromEntries(p.locations.map((l) => [l.id, true])),
    schedule: p.schedule,
    tracking: p.tracking,
  };
}

export function resolvedStyle(d: OnboardingDraft): TrainingStyle | undefined {
  if (d.styleChoice === 'suggest') return d.confirmedStyle;
  return d.styleChoice;
}

/** Builds the profile from answers; fields the questionnaire does not ask about survive an edit. */
export function toProfile(
  d: OnboardingDraft,
  meta: { id: string; nowUtc: string; timezone: string; previous?: Profile },
): Profile {
  const prev = meta.previous;
  return ProfileSchema.parse({
    schemaVersion: 3,
    id: meta.id,
    createdAtUtc: prev?.createdAtUtc ?? meta.nowUtc,
    updatedAtUtc: meta.nowUtc,
    locale: 'bg',
    timezone: meta.timezone,
    adultConfirmed: d.adultConfirmed,
    age: d.age ?? 0,
    goal: d.goal,
    trainingStyle: resolvedStyle(d),
    styleSuggested: d.styleChoice === 'suggest',
    commandTone: d.commandTone,
    weightExperience: d.weightExperience,
    knownExerciseIds: prev?.knownExerciseIds ?? [],
    ...(d.heightCm !== undefined ? { heightCm: d.heightCm } : {}),
    ...(d.weightKg !== undefined ? { weightKg: d.weightKg } : {}),
    ...(d.targetWeightChangeKg !== undefined ? { targetWeightChangeKg: d.targetWeightChangeKg } : {}),
    dailyActivity: d.dailyActivity ?? 'sedentary',
    ...(d.recentTrainingDaysPerWeek !== undefined ? { recentTrainingDaysPerWeek: d.recentTrainingDaysPerWeek } : {}),
    chairStandComfort: d.chairStandComfort,
    wallSupportComfort: d.wallSupportComfort,
    safety: d.safety,
    excludedTags: d.excludedTags,
    locations: d.locations.map((l) =>
      d.supportsConfirmed[l.id] ? l : { ...l, equipment: l.equipment.filter((e) => !SUPPORT_EQUIPMENT.includes(e)) },
    ),
    schedule: [...d.schedule].sort((a, b) => a.weekday - b.weekday),
    tracking: d.tracking,
    loadSteps: prev?.loadSteps ?? {},
    preferences: prev?.preferences ?? DEFAULT_PREFERENCES,
  });
}
