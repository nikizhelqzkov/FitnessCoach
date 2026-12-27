import type { Plan, Profile, SessionRecord } from '@fc/contracts';
import { CATALOG } from '@fc/content';
import { generatePlan, localDateOf, toIsoUtc, type GenerateResult } from '@fc/planner';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { newId } from './domain/ids';
import { toProfile, type OnboardingDraft } from './domain/onboarding';
import type { Repository } from './storage/repository';

export interface AppData {
  ready: boolean;
  profile?: Profile;
  plan?: Plan;
  sessions: SessionRecord[];
}

export interface Clock {
  nowUtcMs(): number;
  timezone(): string;
}

interface AppStateValue extends AppData {
  completeOnboarding(draft: OnboardingDraft): Promise<GenerateResult>;
  today(): string;
  resetAll(): Promise<void>;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ repository, clock, children }: { repository: Repository; clock: Clock; children: React.ReactNode }) {
  const [data, setData] = useState<AppData>({ ready: false, sessions: [] });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const profile = (await repository.listAll('profiles'))[0];
      const plans = profile ? await repository.list('plans', profile.id) : [];
      const sessions = profile ? await repository.list('sessions', profile.id) : [];
      const plan = plans.sort((a, b) => b.revision - a.revision)[0];
      if (!cancelled) setData({ ready: true, ...(profile ? { profile } : {}), ...(plan ? { plan } : {}), sessions });
    })();
    return () => {
      cancelled = true;
    };
  }, [repository]);

  const today = useCallback(() => localDateOf(clock.nowUtcMs(), clock.timezone()), [clock]);

  const completeOnboarding = useCallback(
    async (draft: OnboardingDraft) => {
      const nowUtc = toIsoUtc(clock.nowUtcMs());
      const profile = toProfile(draft, { id: data.profile?.id ?? newId(), nowUtc, timezone: clock.timezone() });
      await repository.save('profiles', profile);
      const result = generatePlan({
        profile,
        catalog: CATALOG,
        startDate: today(),
        seed: newId(),
        planId: newId(),
        createdAtUtc: nowUtc,
        revision: (data.plan?.revision ?? 0) + 1,
      });
      if (result.status === 'ok') await repository.save('plans', result.plan);
      setData((prev) => ({ ...prev, profile, ...(result.status === 'ok' ? { plan: result.plan } : {}) }));
      return result;
    },
    [clock, data.plan, data.profile, repository, today],
  );

  const resetAll = useCallback(async () => {
    await repository.wipeAll();
    setData({ ready: true, sessions: [] });
  }, [repository]);

  const value = useMemo(() => ({ ...data, completeOnboarding, today, resetAll }), [data, completeOnboarding, today, resetAll]);
  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const v = useContext(AppStateContext);
  if (!v) throw new Error('useAppState must be used inside AppStateProvider');
  return v;
}
