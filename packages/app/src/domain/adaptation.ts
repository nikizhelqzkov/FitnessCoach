import type { AdaptationDecision, Plan, Profile, SessionRecord, SetSessionStep } from '@fc/contracts';
import { CATALOG } from '@fc/content';
import {
  decideIntervalAdaptation,
  decideLoadProgression,
  harderVariantChecker,
  performancesFrom,
  summarizeIntervalSession,
} from '@fc/planner';

export type Proposal = AdaptationDecision & { next?: Plan['progression'] };

const PRIORITY: Record<AdaptationDecision['action'], number> = {
  stop: 0,
  step_back: 1,
  easy_return: 1,
  reduce: 2,
  propose_progression: 3,
  propose_load_increase: 3,
  keep: 4,
};

/**
 * One decision after a session: safety first, then step-backs, then at most ONE proposed increase.
 */
export function decideAfterSession(args: {
  record: SessionRecord;
  history: readonly SessionRecord[];
  plan: Plan;
  profile: Profile;
  today: string;
}): Proposal {
  const { record, plan } = args;
  const all = [...args.history.filter((h) => h.sessionId !== record.sessionId), record].filter(
    (r) => r.state === 'completed' || r.state === 'stopped',
  );
  if (record.mode === 'intervals') {
    const sameTemplate = all.filter((r) => r.mode === 'intervals' && r.template === record.template).map(summarizeIntervalSession);
    return decideIntervalAdaptation({
      history: sameTemplate,
      progression: plan.progression,
      today: args.today,
      hasHarderVariant: harderVariantChecker(CATALOG.exercises),
    });
  }
  const exercises = [
    ...new Set(record.steps.filter((s): s is SetSessionStep => s.type === 'set' && s.setType === 'working').map((s) => s.exerciseId)),
  ];
  const decisions = exercises.map((id) => {
    const perfs = performancesFrom(all, id);
    const equipment = perfs[perfs.length - 1]?.equipment;
    const steps = equipment ? args.profile.loadSteps[equipment] : undefined;
    return decideLoadProgression({ performances: perfs, ...(steps ? { availableLoads: steps } : {}) });
  });
  const sorted = decisions.sort((a, b) => PRIORITY[a.action] - PRIORITY[b.action]);
  return sorted[0] ?? { rulesVersion: '', action: 'keep', reasonCode: 'no_history', requiresConfirmation: false };
}
