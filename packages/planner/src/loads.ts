import type { Profile } from '@fc/contracts';
import { LOAD_STEP_GROUPS, type LoadStepGroup } from './rules';

export function loadStepGroupOf(equipment: string): LoadStepGroup | undefined {
  return LOAD_STEP_GROUPS.find((g) => (g.equipment as readonly string[]).includes(equipment));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Loads that may follow `currentKg` for this equipment: the owned weights for a list,
 * or exactly one increment for a stack or bar. Undefined when the person entered nothing.
 */
export function availableLoadsFor(
  loadSteps: Profile['loadSteps'],
  equipment: string | undefined,
  currentKg: number | undefined,
): number[] | undefined {
  const group = equipment ? loadStepGroupOf(equipment) : undefined;
  const values = equipment ? loadSteps[equipment] : undefined;
  if (!group || !values || values.length === 0) return undefined;
  if (group.kind === 'list') return [...values];
  const step = values[0];
  return currentKg === undefined || step === undefined ? undefined : [round2(currentKg + step)];
}
