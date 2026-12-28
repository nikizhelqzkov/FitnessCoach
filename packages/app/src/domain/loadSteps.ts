import type { Equipment, Profile } from '@fc/contracts';
import { LOAD_STEP_GROUPS, type LoadStepGroup, type LoadStepKind } from '@fc/planner';
import { parseDecimal } from './inputs';

export const MAX_LOAD_STEPS = 60;
export const MAX_LOAD_KG = 500;

type LoadSteps = Profile['loadSteps'];

export type LoadStepsCheck = { status: 'ok'; values: number[] } | { status: 'empty' } | { status: 'invalid'; errorKey: string };

const invalid = (reason: string): LoadStepsCheck => ({ status: 'invalid', errorKey: `loadSteps.errors.${reason}` });

/** A decimal comma belongs to the number ("2,5"); values are separated by ";", spaces or a comma followed by a space. */
export function parseLoadSteps(input: string, kind: LoadStepKind): LoadStepsCheck {
  const tokens = input
    .split(/;|,\s+|\s+/)
    .map((s) => s.replace(/,$/, ''))
    .filter((s) => s.length > 0);
  if (tokens.length === 0) return { status: 'empty' };
  const values = tokens.map(parseDecimal);
  if (values.some((v) => v === undefined || v <= 0)) return invalid('invalid');
  const nums = values as number[];
  if (nums.some((v) => v > MAX_LOAD_KG)) return invalid('tooHeavy');
  if (kind === 'increment' && nums.length !== 1) return invalid('single');
  if (nums.length > MAX_LOAD_STEPS) return invalid('tooMany');
  if (new Set(nums).size !== nums.length) return invalid('duplicate');
  if (nums.some((v, i) => i > 0 && v < (nums[i - 1] as number))) return invalid('notAscending');
  return { status: 'ok', values: nums };
}

export function formatLoadSteps(values: readonly number[] | undefined): string {
  return (values ?? []).map((v) => String(v).replace('.', ',')).join('; ');
}

export function presentEquipment(profile: Pick<Profile, 'locations'>): Set<Equipment> {
  return new Set(profile.locations.flatMap((l) => l.equipment));
}

/** Only equipment the person actually has gets a field. */
export function loadStepGroupsFor(profile: Pick<Profile, 'locations'>): LoadStepGroup[] {
  const present = presentEquipment(profile);
  return LOAD_STEP_GROUPS.filter((g) => g.equipment.some((e) => present.has(e)));
}

export function groupValues(loadSteps: LoadSteps, group: LoadStepGroup, present: ReadonlySet<Equipment>): number[] | undefined {
  const key = group.equipment.find((e) => present.has(e) && loadSteps[e]);
  return key ? loadSteps[key] : undefined;
}

/** One field per group: a machine stack increment is written for every machine the person has. */
export function withGroupValues(
  loadSteps: LoadSteps,
  group: LoadStepGroup,
  present: ReadonlySet<Equipment>,
  values: readonly number[] | undefined,
): LoadSteps {
  const next: LoadSteps = Object.fromEntries(Object.entries(loadSteps).filter(([k]) => !(group.equipment as readonly string[]).includes(k)));
  if (!values) return next;
  for (const e of group.equipment) if (present.has(e)) next[e] = [...values];
  return next;
}
