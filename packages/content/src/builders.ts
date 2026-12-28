import type { Equipment, ExerciseCard, ExerciseMedia, LocalizedText } from '@fc/contracts';

export const tx = (bg: string, en?: string): LocalizedText => (en ? { bg, en } : { bg });

type Defaults =
  | 'version'
  | 'kind'
  | 'reviewStatus'
  | 'impact'
  | 'noise'
  | 'setupSec'
  | 'perSide'
  | 'repSeconds'
  | 'loadBasis'
  | 'accessory'
  | 'tags'
  | 'equipment'
  | 'modes'
  | 'level';

export type CardInput = Omit<ExerciseCard, Defaults | 'media'> &
  Partial<Pick<ExerciseCard, Defaults>> & { media: Omit<ExerciseMedia, 'props'> & { props?: ExerciseMedia['props'] } };

export function card(input: CardInput): ExerciseCard {
  return {
    version: 2,
    kind: 'main',
    reviewStatus: 'reviewed',
    impact: 'none',
    noise: 'quiet',
    setupSec: 10,
    perSide: false,
    repSeconds: 4,
    loadBasis: 'bodyweight',
    accessory: false,
    tags: [],
    equipment: [],
    modes: ['intervals', 'strength'],
    level: 1,
    ...input,
    media: { props: [], ...input.media },
  };
}

export const req = (...groups: Equipment[][]): Equipment[][] => groups;
