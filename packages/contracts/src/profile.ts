import { z } from 'zod';
import { HourMinute, IsoUtc, Locale, Uuid } from './common';
import { Equipment, ExcludableTag } from './exercise';

export const GOALS = [
  'consistency',
  'general_fitness',
  'strength',
  'muscle',
  'endurance',
  'weight_management',
] as const;
export const Goal = z.enum(GOALS);
export type Goal = z.infer<typeof Goal>;

export const TRAINING_STYLES = ['fitness', 'calisthenics', 'mixed'] as const;
export const TrainingStyle = z.enum(TRAINING_STYLES);
export type TrainingStyle = z.infer<typeof TrainingStyle>;

export const CommandTone = z.enum(['calm', 'military']);
export type CommandTone = z.infer<typeof CommandTone>;

export const WeightExperience = z.enum(['beginner', 'returning', 'regular']);
export type WeightExperience = z.infer<typeof WeightExperience>;

export const DailyActivity = z.enum(['sedentary', 'active', 'physical', 'shifts']);
export type DailyActivity = z.infer<typeof DailyActivity>;

export const Comfort = z.enum(['yes', 'with_help', 'no', 'unknown']);
export type Comfort = z.infer<typeof Comfort>;

export const SafetyAnswers = z.object({
  doctorProhibition: z.boolean(),
  symptomsOnExertion: z.boolean(),
  currentPain: z.boolean(),
  specialConditions: z.boolean(),
  unsure: z.boolean(),
});
export type SafetyAnswers = z.infer<typeof SafetyAnswers>;

export const LocationKind = z.enum(['home', 'outdoor', 'gym', 'custom']);
export type LocationKind = z.infer<typeof LocationKind>;

export const Location = z.object({
  id: z.string().min(1).max(40),
  kind: LocationKind,
  name: z.string().min(1).max(60),
  equipment: z.array(Equipment),
  floorAvailable: z.boolean(),
  noiseSensitive: z.boolean(),
});
export type Location = z.infer<typeof Location>;

export const SessionMinutes = z.number().int().min(10).max(120);

export const DayMode = z.enum(['auto', 'fitness', 'calisthenics']);
export type DayMode = z.infer<typeof DayMode>;

export const ScheduleDay = z.object({
  weekday: z.number().int().min(1).max(7),
  locationId: z.string().min(1),
  minutes: SessionMinutes,
  mode: DayMode,
  reminder: HourMinute.optional(),
});
export type ScheduleDay = z.infer<typeof ScheduleDay>;

export const Tracking = z.object({
  weight: z.boolean(),
  waist: z.boolean(),
  journal: z.boolean(),
  watch: z.boolean(),
});
export type Tracking = z.infer<typeof Tracking>;

/** Available load steps per equipment, e.g. adjustable dumbbells [2, 4, 6, 8, 10]. */
export const LoadSteps = z.record(z.string(), z.array(z.number().positive().max(500)).max(60));

export const DemoMedia = z.enum(['video', 'illustration']);
export type DemoMedia = z.infer<typeof DemoMedia>;

/** `full`: the voice also reads the description and the technique cues; `names`: only names and commands. */
export const VoiceGuide = z.enum(['full', 'names']);
export type VoiceGuide = z.infer<typeof VoiceGuide>;

export const Preferences = z.object({
  demoMedia: DemoMedia,
  voiceGuide: VoiceGuide,
});
export type Preferences = z.infer<typeof Preferences>;

export const DEFAULT_PREFERENCES: Preferences = { demoMedia: 'video', voiceGuide: 'full' };

export const Profile = z.object({
  schemaVersion: z.literal(3),
  id: Uuid,
  createdAtUtc: IsoUtc,
  updatedAtUtc: IsoUtc,
  locale: Locale,
  timezone: z.string().min(1).max(64),
  adultConfirmed: z.boolean(),
  age: z.number().int().min(0).max(120),
  goal: Goal,
  trainingStyle: TrainingStyle,
  styleSuggested: z.boolean(),
  commandTone: CommandTone,
  weightExperience: WeightExperience,
  knownExerciseIds: z.array(z.string()),
  heightCm: z.number().min(100).max(250).optional(),
  weightKg: z.number().min(30).max(350).optional(),
  targetWeightChangeKg: z.number().min(-100).max(100).optional(),
  dailyActivity: DailyActivity,
  sleepHours: z.number().min(0).max(16).optional(),
  recentTrainingDaysPerWeek: z.number().int().min(0).max(7).optional(),
  chairStandComfort: Comfort,
  wallSupportComfort: Comfort,
  safety: SafetyAnswers,
  excludedTags: z.array(ExcludableTag),
  locations: z.array(Location).min(1).max(10),
  schedule: z.array(ScheduleDay).max(7),
  tracking: Tracking,
  loadSteps: LoadSteps,
  preferences: Preferences,
});
export type Profile = z.infer<typeof Profile>;
