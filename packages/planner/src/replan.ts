import type { AdaptationDecision, Catalog, Plan, Profile, SessionRecord, SetSessionStep } from '@fc/contracts';
import { concretizeUpcoming, DEFAULT_OPTIONS } from './generate';
import { loadKey } from './workouts';

/** Last completed working load per exercise and equipment – never derived from body weight. */
export function lastLoadsFrom(records: readonly SessionRecord[]): Map<string, number> {
  const out = new Map<string, number>();
  const ordered = [...records].sort((a, b) => (a.endedAtUtc ?? a.updatedAtUtc).localeCompare(b.endedAtUtc ?? b.updatedAtUtc));
  for (const r of ordered) {
    for (const s of r.steps) {
      if (s.type !== 'set' || s.setType !== 'working' || s.completion !== 'completed' || s.loadKg === undefined) continue;
      out.set(loadKey(s.exerciseId, (s as SetSessionStep).equipment), s.loadKg);
    }
  }
  return out;
}

/**
 * Applies a confirmed (or automatic step-back) decision: new revision, history untouched,
 * only today and the following six days are re-concretised.
 */
export function applyDecision(args: {
  plan: Plan;
  profile: Profile;
  catalog: Catalog;
  decision: AdaptationDecision & { next?: Plan['progression'] };
  fromDate: string;
  history: readonly SessionRecord[];
}): Plan {
  const { plan, decision } = args;
  let progression = decision.next ?? plan.progression;
  const change = decision.change;
  if (change?.kind === 'load') {
    const equipment = args.history
      .flatMap((r) => r.steps)
      .find((s): s is SetSessionStep => s.type === 'set' && s.exerciseId === change.exerciseId && s.loadKg !== undefined)?.equipment;
    progression = {
      ...progression,
      loads: { ...progression.loads, [loadKey(change.exerciseId, equipment)]: change.toKg },
    };
  }
  return replan({ ...args, plan: { ...plan, progression } });
}

/** Loads for new workouts: history, overridden by loads the person confirmed in an adaptation. */
export function effectiveLoads(plan: Plan, history: readonly SessionRecord[]): Map<string, number> {
  const loads = lastLoadsFrom(history);
  for (const [k, v] of Object.entries(plan.progression.loads ?? {})) loads.set(k, v);
  return loads;
}

export function replan(args: {
  plan: Plan;
  profile: Profile;
  catalog: Catalog;
  fromDate: string;
  history: readonly SessionRecord[];
}): Plan {
  const lastLoads = effectiveLoads(args.plan, args.history);
  const { plan } = concretizeUpcoming(
    { ...args.plan, revision: args.plan.revision + 1 },
    args.profile,
    args.catalog,
    args.fromDate,
    { ...DEFAULT_OPTIONS, lastLoads },
  );
  return plan;
}
