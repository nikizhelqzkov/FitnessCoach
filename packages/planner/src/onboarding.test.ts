import { describe, expect, it } from 'vitest';
import { isAggressiveWeightGoal, suggestStyle } from './onboarding';
import { GYM, HOME_BARE } from './test-fixtures';

describe('style suggestion', () => {
  it('no equipment anywhere → calisthenics', () => {
    expect(suggestStyle({ goal: 'muscle', experience: 'regular', locations: [{ ...HOME_BARE, equipment: [] }] })).toEqual({
      style: 'calisthenics',
      reasonCode: 'suggest_no_equipment',
    });
  });

  it('gym plus bare home → mixed', () => {
    expect(suggestStyle({ goal: 'general_fitness', experience: 'beginner', locations: [GYM, HOME_BARE] }).style).toBe('mixed');
  });

  it('experienced strength goal with a gym → fitness', () => {
    expect(suggestStyle({ goal: 'strength', experience: 'regular', locations: [GYM] })).toEqual({
      style: 'fitness',
      reasonCode: 'suggest_strength_goal',
    });
  });
});

describe('weight goal advisory', () => {
  it('flags −10 kg in 8 weeks but not −5 kg', () => {
    expect(isAggressiveWeightGoal(-10)).toBe(true);
    expect(isAggressiveWeightGoal(-5)).toBe(false);
    expect(isAggressiveWeightGoal(undefined)).toBe(false);
  });
});
