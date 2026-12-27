import type { PatternLevels, Profile, ProgressionState } from '@fc/contracts';

const clampLevel = (n: number) => Math.max(1, Math.min(5, Math.round(n)));

/** Starting difficulty per movement. "Не знам" and uncertainty always pick the easy option. */
export function initialProgression(profile: Profile): ProgressionState {
  const days = profile.recentTrainingDaysPerWeek;
  let base = 1;
  if (days !== undefined && !profile.safety.unsure) {
    if (days >= 4 && profile.weightExperience === 'regular') base = 3;
    else if (days >= 2) base = 2;
  }
  const levels: PatternLevels = {
    push: base,
    pull: base,
    squat: base,
    hinge: base,
    core: base,
    conditioning: 1,
  };
  if (profile.chairStandComfort !== 'yes') levels.squat = 1;
  if (profile.wallSupportComfort !== 'yes') {
    levels.push = 1;
    levels.core = 1;
  }
  for (const key of Object.keys(levels) as (keyof PatternLevels)[]) {
    levels[key] = clampLevel(levels[key]);
  }
  return { workSec: 20, levels };
}
