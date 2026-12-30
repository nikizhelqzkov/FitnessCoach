import type { Measurement } from '@fc/contracts';
import { makeProfile } from '../../../planner/src/test-fixtures';
import { describe, expect, it } from 'vitest';
import { bodyWeightKg } from './energy';

const weight = (value: number, measuredAtUtc: string, type: Measurement['type'] = 'weight'): Measurement => ({
  schemaVersion: 1,
  id: '1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  profileId: '0b8f7c1e-4d2a-4c3b-9a1e-2f6d5c4b3a21',
  type,
  value,
  unit: type === 'weight' ? 'kg' : 'cm',
  measuredAtUtc,
  localDate: measuredAtUtc.slice(0, 10),
  source: 'manual',
  updatedAtUtc: measuredAtUtc,
});

describe('body weight for energy estimates', () => {
  it('uses the latest weighing, otherwise the questionnaire weight, otherwise nothing', () => {
    const profile = makeProfile({ weightKg: 90 });
    expect(bodyWeightKg(profile, [weight(84, '2027-01-02T07:00:00.000Z'), weight(83, '2027-01-03T07:00:00.000Z'), weight(95, '2027-01-03T08:00:00.000Z', 'waist')])).toBe(83);
    expect(bodyWeightKg(profile, [])).toBe(90);
    expect(bodyWeightKg(makeProfile(), [])).toBeUndefined();
  });
});
