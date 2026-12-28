import { DEFAULT_PREFERENCES, type BackupPayload, type DemoMedia, type Plan, type Preferences, type Profile, type SessionRecord } from '@fc/contracts';
import { CATALOG } from '@fc/content';
import {
  applyDecision,
  addDays,
  daysBetween,
  generatePlan,
  localDateOf,
  replan,
  toIsoUtc,
  type GenerateResult,
} from '@fc/planner';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Proposal } from './domain/adaptation';
import { buildBackup, readBackupData, restoreBackup } from './domain/backup';
import { newId } from './domain/ids';
import { toProfile, type OnboardingDraft } from './domain/onboarding';
import { silentPlatform, type SessionPlatform } from './domain/session';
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
  platform: SessionPlatform;
  clock: Clock;
  completeOnboarding(draft: OnboardingDraft): Promise<GenerateResult>;
  saveSession(record: SessionRecord): Promise<void>;
  applyProposal(proposal: Proposal): Promise<void>;
  updatePreferences(patch: Partial<Preferences>): Promise<void>;
  today(): string;
  resetAll(): Promise<void>;
  backupPayload(appVersion: string): Promise<BackupPayload | undefined>;
  /** Replaces all local data; the payload is validated again before anything is wiped. */
  restoreFromBackup(payload: BackupPayload): Promise<void>;
}

const AppStateContext = createContext<AppStateValue | null>(null);

/** True when a training day in the next seven days has not been concretised yet. */
function needsReplan(plan: Plan, today: string): boolean {
  const until = addDays(today, 6);
  return plan.days.some((d) => d.kind === 'training' && !d.workout && daysBetween(today, d.date) >= 0 && daysBetween(d.date, until) >= 0);
}

export function AppStateProvider({
  repository,
  clock,
  platform = silentPlatform,
  children,
}: Readonly<{
  repository: Repository;
  clock: Clock;
  platform?: SessionPlatform;
  children: React.ReactNode;
}>) {
  const [data, setData] = useState<AppData>({ ready: false, sessions: [] });
  const today = useCallback(() => localDateOf(clock.nowUtcMs(), clock.timezone()), [clock]);

  const load = useCallback(async (): Promise<AppData> => {
    const profile = (await repository.listAll('profiles'))[0];
    const plans = profile ? await repository.list('plans', profile.id) : [];
    const sessions = profile ? await repository.list('sessions', profile.id) : [];
    plans.sort((a, b) => b.revision - a.revision);
    let plan = plans[0];
    if (plan && profile && needsReplan(plan, today())) {
      plan = replan({ plan, profile, catalog: CATALOG, fromDate: today(), history: sessions });
      await repository.save('plans', plan);
    }
    return { ready: true, ...(profile ? { profile } : {}), ...(plan ? { plan } : {}), sessions };
  }, [repository, today]);

  useEffect(() => {
    let cancelled = false;
    void load().then((loaded) => {
      if (!cancelled) setData(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const completeOnboarding = useCallback(
    async (draft: OnboardingDraft) => {
      const nowUtc = toIsoUtc(clock.nowUtcMs());
      const profile = toProfile(draft, {
        id: data.profile?.id ?? newId(),
        nowUtc,
        timezone: clock.timezone(),
        ...(data.profile ? { previous: data.profile } : {}),
      });
      await repository.save('profiles', profile);
      const result = generatePlan({
        profile,
        catalog: CATALOG,
        startDate: today(),
        seed: newId(),
        planId: data.plan?.id ?? newId(),
        createdAtUtc: nowUtc,
        revision: (data.plan?.revision ?? 0) + 1,
      });
      if (result.status === 'ok') await repository.save('plans', result.plan);
      setData((prev) => ({ ...prev, profile, ...(result.status === 'ok' ? { plan: result.plan } : {}) }));
      return result;
    },
    [clock, data.plan, data.profile, repository, today],
  );

  const saveSession = useCallback(
    async (record: SessionRecord) => {
      await repository.save('sessions', record);
      setData((prev) => ({ ...prev, sessions: [...prev.sessions.filter((s) => s.sessionId !== record.sessionId), record] }));
    },
    [repository],
  );

  const applyProposal = useCallback(
    async (proposal: Proposal) => {
      if (!data.plan || !data.profile) return;
      const plan = applyDecision({
        plan: data.plan,
        profile: data.profile,
        catalog: CATALOG,
        decision: { ...proposal, confirmed: true },
        fromDate: addDays(today(), 1),
        history: data.sessions,
      });
      await repository.save('plans', plan);
      setData((prev) => ({ ...prev, plan }));
    },
    [data.plan, data.profile, data.sessions, repository, today],
  );

  const resetAll = useCallback(async () => {
    await repository.wipeAll();
    setData({ ready: true, sessions: [] });
  }, [repository]);

  const backupPayload = useCallback(
    async (appVersion: string) => {
      const stored = await readBackupData(repository);
      return stored && buildBackup(stored, { createdAtUtc: toIsoUtc(clock.nowUtcMs()), appVersion });
    },
    [clock, repository],
  );

  const restoreFromBackup = useCallback(
    async (payload: BackupPayload) => {
      await restoreBackup(repository, payload);
      setData(await load());
    },
    [load, repository],
  );

  const updatePreferences = useCallback(
    async (patch: Partial<Preferences>) => {
      if (!data.profile) return;
      const profile: Profile = {
        ...data.profile,
        preferences: { ...data.profile.preferences, ...patch },
        updatedAtUtc: toIsoUtc(clock.nowUtcMs()),
      };
      await repository.save('profiles', profile);
      setData((prev) => ({ ...prev, profile }));
    },
    [clock, data.profile, repository],
  );

  const value = useMemo(
    () => ({
      ...data,
      platform,
      clock,
      completeOnboarding,
      saveSession,
      applyProposal,
      updatePreferences,
      today,
      resetAll,
      backupPayload,
      restoreFromBackup,
    }),
    [data, platform, clock, completeOnboarding, saveSession, applyProposal, updatePreferences, today, resetAll, backupPayload, restoreFromBackup],
  );
  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const v = useContext(AppStateContext);
  if (!v) throw new Error('useAppState must be used inside AppStateProvider');
  return v;
}

/** Works outside the provider too (e.g. the catalog before onboarding). */
export function useDemoMedia(): DemoMedia {
  return useContext(AppStateContext)?.profile?.preferences.demoMedia ?? DEFAULT_PREFERENCES.demoMedia;
}
