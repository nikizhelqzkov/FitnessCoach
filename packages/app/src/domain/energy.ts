import type { Measurement, Profile } from '@fc/contracts';

/** The latest weighing wins over the questionnaire answer; undefined when neither exists. */
export function bodyWeightKg(profile: Profile | undefined, measurements: readonly Measurement[]): number | undefined {
  const latest = measurements
    .filter((m) => m.type === 'weight' && m.unit === 'kg')
    .reduce<Measurement | undefined>((best, m) => (!best || m.measuredAtUtc > best.measuredAtUtc ? m : best), undefined);
  return latest?.value ?? profile?.weightKg;
}
