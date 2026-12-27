import { z } from 'zod';
import { LocalizedText } from './common';

export const MOVEMENT_PATTERNS = ['push', 'pull', 'squat', 'hinge', 'core', 'conditioning', 'mobility'] as const;
export const MovementPattern = z.enum(MOVEMENT_PATTERNS);
export type MovementPattern = z.infer<typeof MovementPattern>;

export const EQUIPMENT = [
  'wall',
  'chair',
  'mat',
  'pullup_bar',
  'bands',
  'band_anchor',
  'dumbbells',
  'kettlebell',
  'bench',
  'barbell',
  'squat_rack',
  'cable_station',
  'machine_leg_press',
  'machine_chest_press',
  'machine_incline_press',
  'machine_seated_row',
  'machine_lat_pulldown',
  'machine_leg_curl',
  'machine_leg_extension',
  'machine_shoulder_press',
  'assisted_pullup_machine',
  'stationary_bike',
  'elliptical',
  'treadmill',
] as const;
export const Equipment = z.enum(EQUIPMENT);
export type Equipment = z.infer<typeof Equipment>;

/** Equipment that the questionnaire must confirm as stable before it can be used. */
export const SUPPORT_EQUIPMENT: readonly Equipment[] = ['wall', 'chair', 'pullup_bar', 'band_anchor', 'bench'];

export const EXERCISE_CATEGORIES = [
  'bodyweight',
  'bar_bands',
  'free_weights',
  'machines',
  'cardio',
  'warmup',
  'cooldown',
] as const;
export const ExerciseCategory = z.enum(EXERCISE_CATEGORIES);
export type ExerciseCategory = z.infer<typeof ExerciseCategory>;

/** Tags a person can exclude in the questionnaire ("нежелани позиции и движения"). */
export const EXCLUDABLE_TAGS = [
  'floor',
  'kneeling',
  'lying_back',
  'lying_front',
  'overhead',
  'wrist_load',
  'deep_knee_flexion',
  'hanging',
  'spinal_load',
  'single_leg',
  'jumping',
] as const;
export const ExcludableTag = z.enum(EXCLUDABLE_TAGS);
export type ExcludableTag = z.infer<typeof ExcludableTag>;

export const EXERCISE_TAGS = [...EXCLUDABLE_TAGS, 'barbell_experience', 'needs_space'] as const;
export const ExerciseTag = z.enum(EXERCISE_TAGS);
export type ExerciseTag = z.infer<typeof ExerciseTag>;

export const WORKOUT_MODES = ['intervals', 'strength', 'cardio'] as const;
export const CardMode = z.enum(WORKOUT_MODES);
export type CardMode = z.infer<typeof CardMode>;

export const LOAD_BASES = ['bodyweight', 'per_dumbbell', 'total', 'machine_stack', 'assistance', 'band'] as const;
export const LoadBasis = z.enum(LOAD_BASES);
export type LoadBasis = z.infer<typeof LoadBasis>;

export const FIGURE_PROPS = [
  'wall',
  'chair',
  'bench',
  'bar',
  'dumbbell',
  'kettlebell',
  'barbell',
  'band_front',
  'band_back',
  'band_feet',
  'cable_low',
  'cable_back_low',
  'cable_high',
  'cable_mid',
  'machine',
  'bike',
  'treadmill',
  'elliptical',
  'mat',
  'block',
] as const;
export const FigureProp = z.enum(FIGURE_PROPS);
export type FigureProp = z.infer<typeof FigureProp>;

export const FigurePin = z.enum(['foot', 'hand', 'hip', 'neck']);
export type FigurePin = z.infer<typeof FigurePin>;

export const ExerciseMedia = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  pin: FigurePin,
  at: z.tuple([z.number(), z.number()]).optional(),
  props: z.array(FigureProp),
  /** Path to an approved video clip inside the content bundle. Absent until a clip is recorded and reviewed. */
  clip: z.string().optional(),
});
export type ExerciseMedia = z.infer<typeof ExerciseMedia>;

export const ReviewStatus = z.enum(['draft', 'reviewed', 'retired']);
export type ReviewStatus = z.infer<typeof ReviewStatus>;

export const ExerciseCard = z.object({
  id: z.string().regex(/^[a-z]{1,3}\.[a-z0-9_]+$/),
  version: z.number().int().min(1),
  kind: z.enum(['main', 'warmup', 'cooldown']),
  category: ExerciseCategory,
  pattern: MovementPattern,
  level: z.number().int().min(1).max(5),
  /** AND of OR-groups: every inner group must be satisfied by at least one available item. */
  equipment: z.array(z.array(Equipment).min(1)),
  tags: z.array(ExerciseTag),
  impact: z.enum(['none', 'low', 'high']),
  noise: z.enum(['quiet', 'moderate', 'loud']),
  setupSec: z.number().int().min(0).max(300),
  modes: z.array(CardMode).min(1),
  loadBasis: LoadBasis,
  perSide: z.boolean(),
  /** Isolation/accessory movement – ranked after compound movements of the same pattern. */
  accessory: z.boolean(),
  repSeconds: z.number().min(1).max(10),
  name: LocalizedText,
  description: LocalizedText,
  cues: z.tuple([LocalizedText, LocalizedText]),
  mistakes: z.array(LocalizedText).min(1),
  easierId: z.string().optional(),
  harderId: z.string().optional(),
  limitationNote: LocalizedText.optional(),
  media: ExerciseMedia,
  reviewStatus: ReviewStatus,
});
export type ExerciseCard = z.infer<typeof ExerciseCard>;

export const Catalog = z.object({
  catalogVersion: z.string().min(1),
  exercises: z.array(ExerciseCard),
});
export type Catalog = z.infer<typeof Catalog>;
