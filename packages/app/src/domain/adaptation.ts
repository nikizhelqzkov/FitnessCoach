import type { AdaptationDecision, Plan, Profile, SessionRecord, SetSessionStep } from '@fc/contracts';
import { CATALOG } from '@fc/content';
import {
  availableLoadsFor,
  decideIntervalAdaptation,
  decideLoadProgression,
  harderVariantChecker,
  performancesFrom,
  RULES_VERSION,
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
 * Free workouts follow the person's own targets, so they neither trigger nor feed plan adaptation.
 */
export function decideAfterSession(args: {
  record: SessionRecord;
  history: readonly SessionRecord[];
  plan: Plan;
  profile: Profile;
  today: string;
}): Proposal {
  const { record, plan } = args;
  if (record.template === 'FREE') return { rulesVersion: RULES_VERSION, action: 'keep', reasonCode: 'free_session', requiresConfirmation: false };
  const all = [...args.history.filter((h) => h.sessionId !== record.sessionId), record].filter(
    (r) => (r.state === 'completed' || r.state === 'stopped') && r.template !== 'FREE',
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
    const last = perfs.at(-1);
    const steps = availableLoadsFor(args.profile.loadSteps, last?.equipment, last?.loadKg);
    return decideLoadProgression({ performances: perfs, ...(steps ? { availableLoads: steps } : {}) });
  });
  decisions.sort((a, b) => PRIORITY[a.action] - PRIORITY[b.action]);
  return decisions[0] ?? { rulesVersion: RULES_VERSION, action: 'keep', reasonCode: 'no_history', requiresConfirmation: false };
}
