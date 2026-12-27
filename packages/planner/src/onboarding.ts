import type { Goal, Location, TrainingStyle, WeightExperience } from '@fc/contracts';

const LOADABLE = new Set(['dumbbells', 'kettlebell', 'barbell']);

export interface StyleSuggestion {
  style: TrainingStyle;
  reasonCode: string;
}

/** "Предложи ми": a transparent rule with a reason the person must confirm. */
export function suggestStyle(input: { goal: Goal; experience: WeightExperience; locations: readonly Location[] }): StyleSuggestion {
  const hasGym = input.locations.some((l) => l.kind === 'gym');
  const hasWeights = input.locations.some((l) => l.equipment.some((e) => LOADABLE.has(e)));
  const hasBare = input.locations.some((l) => l.kind !== 'gym' && !l.equipment.some((e) => LOADABLE.has(e)));
  if (!hasGym && !hasWeights) return { style: 'calisthenics', reasonCode: 'suggest_no_equipment' };
  if ((hasGym || hasWeights) && hasBare) return { style: 'mixed', reasonCode: 'suggest_mixed_locations' };
  if ((input.goal === 'strength' || input.goal === 'muscle') && input.experience !== 'beginner') {
    return { style: 'fitness', reasonCode: 'suggest_strength_goal' };
  }
  return { style: hasGym ? 'fitness' : 'mixed', reasonCode: hasGym ? 'suggest_gym_available' : 'suggest_home_weights' };
}

/** 0.9 kg/week is the upper end of the usual gradual pace (CDC); beyond that we show the advisory message. */
export const GRADUAL_KG_PER_WEEK = 0.9;

export function isAggressiveWeightGoal(targetChangeKg: number | undefined, weeks = 8): boolean {
  return targetChangeKg !== undefined && Math.abs(targetChangeKg) > GRADUAL_KG_PER_WEEK * weeks;
}
