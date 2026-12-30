import {
  ACTIVE_CHECKPOINT_ID,
  DEFAULT_PREFERENCES,
  type BackupPayload,
  type DemoMedia,
  type FoodEntry,
  type Measurement,
  type Plan,
  type Preferences,
  type Profile,
  type SessionCheckpoint,
  type SessionRecord,
  type VoiceGuide,
  type Tracking,
  type WorkoutTemplate,
} from '@fc/contracts';
import { CATALOG } from '@fc/content';
import {
  applyDecision,
  addDays,
  changeDay,
  daysBetween,
  generatePlan,
  localDateOf,
  replan,
  toIsoUtc,
  type ChangeDayResult,
  type DayOverride,
  type GenerateResult,
} from '@fc/planner';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Proposal } from './domain/adaptation';
import { buildBackup, readBackupData, restoreBackup } from './domain/backup';
import type { HealthStore } from './domain/health';
import { newId } from './domain/ids';
import { recordFromCheckpoint } from './domain/liveSession';
import { toProfile, type OnboardingDraft } from './domain/onboarding';
import { silentPlatform, type SessionPlatform } from './domain/session';
import type { SessionEngine } from './domain/sessionEngine';
import type { WearBridge } from './domain/watch';
import { useHealthSync, type HealthSync } from './healthSync';
import { useJournalActions, type JournalActions } from './journalState';
import { StorageError, type Repository } from './storage/repository';
import { useWatchResults } from './watchSync';

export interface AppData {
  ready: boolean;
  profile?: Profile;
  plan?: Plan;
  sessions: SessionRecord[];
  templates: WorkoutTemplate[];
  measurements: Measurement[];
  food: FoodEntry[];
  /** An unfinished session left behind when the app was closed or killed. */
  checkpoint?: SessionCheckpoint;
}

const EMPTY: Omit<AppData, 'ready'> = { sessions: [], templates: [], measurements: [], food: [] };

export interface Clock {
  nowUtcMs(): number;
  timezone(): string;
}

interface CheckpointActions {
  saveCheckpoint(cp: SessionCheckpoint): Promise<void>;
  clearCheckpoint(): Promise<void>;
  /** Saves the unfinished session as stopped, with what was done, and removes the checkpoint. */
  finishCheckpoint(): Promise<void>;
}

interface TemplateActions {
  saveTemplate(template: WorkoutTemplate): Promise<void>;
  deleteTemplate(id: string): Promise<void>;
}

interface AppStateValue extends AppData, CheckpointActions, TemplateActions, JournalActions {
  platform: SessionPlatform;
  /** Android foreground service for cues with the screen off; absent on web and in tests. */
  engine?: SessionEngine;
  /** Link to a paired watch; absent where there is none. */
  wear?: WearBridge;
  /** Health Connect sync; absent where the platform has none. */
  health?: HealthSync;
  clock: Clock;
  completeOnboarding(draft: OnboardingDraft): Promise<GenerateResult>;
  saveSession(record: SessionRecord): Promise<void>;
  applyProposal(proposal: Proposal): Promise<void>;
  updatePreferences(patch: Partial<Preferences>): Promise<void>;
  updateLoadSteps(loadSteps: Profile['loadSteps']): Promise<void>;
  /** Turns tracking modules on or off without repeating the questionnaire. */
  updateTracking(tracking: Tracking): Promise<void>;
  /** Adds weights from other apps that were not imported before; returns how many. */
  importHealthWeights(): Promise<number>;
  /** Rebuilds today's workout only; the profile is not touched. */
  changeToday(override: DayOverride): Promise<ChangeDayResult>;
  today(): string;
  resetAll(): Promise<void>;
  backupPayload(appVersion: string): Promise<BackupPayload | undefined>;
  /** Replaces all local data; the payload is validated again before anything is wiped. */
  restoreFromBackup(payload: BackupPayload): Promise<void>;
}

type SetData = React.Dispatch<React.SetStateAction<AppData>>;

const AppStateContext = createContext<AppStateValue | null>(null);

/** True when a training day in the next seven days has not been concretised yet. */
function needsReplan(plan: Plan, today: string): boolean {
  const until = addDays(today, 6);
  return plan.days.some((d) => d.kind === 'training' && !d.workout && daysBetween(today, d.date) >= 0 && daysBetween(d.date, until) >= 0);
}

/** A checkpoint that cannot be read (corrupted, or written by a newer version) is dropped – it is transient. */
async function readCheckpoint(repository: Repository, profileId: string): Promise<SessionCheckpoint | undefined> {
  try {
    const cp = await repository.get('checkpoints', ACTIVE_CHECKPOINT_ID);
    return cp?.profileId === profileId ? cp : undefined;
  } catch (error) {
    if (!(error instanceof StorageError)) throw error;
    await repository.remove('checkpoints', ACTIVE_CHECKPOINT_ID);
    return undefined;
  }
}

function useCheckpointActions(repository: Repository, data: AppData, setData: SetData, clock: Clock, platform: SessionPlatform): CheckpointActions {
  // Checkpoint writes are serialised so a late write can never resurrect a cleared session.
  const writes = useRef<Promise<void>>(Promise.resolve());
  const enqueue = useCallback((op: () => Promise<void>) => {
    const next = writes.current.then(op);
    // The caller receives the failure through `next`; the queue itself must keep going.
    writes.current = next.catch(() => undefined);
    return next;
  }, []);

  const saveCheckpoint = useCallback(
    (cp: SessionCheckpoint) =>
      enqueue(async () => {
        await repository.save('checkpoints', cp);
        setData((prev) => ({ ...prev, checkpoint: cp }));
      }),
    [enqueue, repository, setData],
  );

  const clearCheckpoint = useCallback(
    () =>
      enqueue(async () => {
        await repository.remove('checkpoints', ACTIVE_CHECKPOINT_ID);
        setData(({ checkpoint: _cleared, ...rest }) => rest);
      }),
    [enqueue, repository, setData],
  );

  const finishCheckpoint = useCallback(async () => {
    const cp = data.checkpoint;
    if (!cp) return;
    const now = { mono: platform.monotonicNow(), utcMs: clock.nowUtcMs() };
    const record = recordFromCheckpoint(cp, clock.timezone(), data.plan, now);
    await repository.save('sessions', record);
    setData((prev) => ({ ...prev, sessions: [...prev.sessions.filter((s) => s.sessionId !== record.sessionId), record] }));
    await clearCheckpoint();
  }, [clearCheckpoint, clock, data.checkpoint, data.plan, platform, repository, setData]);

  return useMemo(() => ({ saveCheckpoint, clearCheckpoint, finishCheckpoint }), [saveCheckpoint, clearCheckpoint, finishCheckpoint]);
}

function useTemplateActions(repository: Repository, setData: SetData): TemplateActions {
  const saveTemplate = useCallback(
    async (template: WorkoutTemplate) => {
      await repository.save('templates', template);
      setData((prev) => ({ ...prev, templates: [...prev.templates.filter((t) => t.id !== template.id), template] }));
    },
    [repository, setData],
  );
  const deleteTemplate = useCallback(
    async (id: string) => {
      await repository.remove('templates', id);
      setData((prev) => ({ ...prev, templates: prev.templates.filter((t) => t.id !== id) }));
    },
    [repository, setData],
  );
  return useMemo(() => ({ saveTemplate, deleteTemplate }), [saveTemplate, deleteTemplate]);
}

function useProfileUpdate(repository: Repository, data: AppData, setData: SetData, clock: Clock) {
  return useCallback(
    async (patch: Partial<Pick<Profile, 'preferences' | 'loadSteps' | 'tracking'>>) => {
      if (!data.profile) return;
      const profile: Profile = { ...data.profile, ...patch, updatedAtUtc: toIsoUtc(clock.nowUtcMs()) };
      await repository.save('profiles', profile);
      setData((prev) => ({ ...prev, profile }));
    },
    [clock, data.profile, repository, setData],
  );
}

function useChangeToday(repository: Repository, data: AppData, setData: SetData, today: () => string) {
  return useCallback(
    async (override: DayOverride): Promise<ChangeDayResult> => {
      if (!data.plan || !data.profile) return { ok: false, reasonCodes: ['not_training_day'] };
      const res = changeDay({ plan: data.plan, profile: data.profile, catalog: CATALOG, date: today(), override, history: data.sessions });
      if (res.ok) {
        await repository.save('plans', res.plan);
        setData((prev) => ({ ...prev, plan: res.plan }));
      }
      return res;
    },
    [data.plan, data.profile, data.sessions, repository, setData, today],
  );
}

function useJournalWithHealth(repository: Repository, data: AppData, setData: SetData, clock: Clock, store: HealthStore | undefined) {
  const journal = useJournalActions(repository, setData);
  const nowUtcMs = useCallback(() => clock.nowUtcMs(), [clock]);
  const timezone = useCallback(() => clock.timezone(), [clock]);
  const health = useHealthSync(store, {
    ...(data.profile ? { profileId: data.profile.id } : {}),
    sessions: data.sessions,
    measurements: data.measurements,
    nowUtcMs,
    timezone,
  });
  const { measurements } = data;
  const deleteMeasurement = useCallback(
    async (id: string) => {
      const removed = measurements.find((m) => m.id === id);
      await journal.deleteMeasurement(id);
      if (removed) health?.forget(removed);
    },
    [health, journal, measurements],
  );
  const importHealthWeights = useCallback(async () => {
    const fresh = (await health?.pullWeights(measurements)) ?? [];
    if (fresh.length > 0) await journal.saveMeasurements(fresh);
    return fresh.length;
  }, [health, journal, measurements]);
  const actions = useMemo(() => ({ ...journal, deleteMeasurement, importHealthWeights }), [journal, deleteMeasurement, importHealthWeights]);
  return { actions, health };
}

export function AppStateProvider({
  repository,
  clock,
  platform = silentPlatform,
  engine,
  wear,
  health: healthStore,
  children,
}: Readonly<{
  repository: Repository;
  clock: Clock;
  platform?: SessionPlatform;
  engine?: SessionEngine;
  wear?: WearBridge;
  health?: HealthStore;
  children: React.ReactNode;
}>) {
  const [data, setData] = useState<AppData>({ ready: false, ...EMPTY });
  const today = useCallback(() => localDateOf(clock.nowUtcMs(), clock.timezone()), [clock]);

  const load = useCallback(async (): Promise<AppData> => {
    const profile = (await repository.listAll('profiles'))[0];
    if (!profile) return { ready: true, ...EMPTY };
    const plans = await repository.list('plans', profile.id);
    const sessions = await repository.list('sessions', profile.id);
    const templates = await repository.list('templates', profile.id);
    const measurements = await repository.list('measurements', profile.id);
    const food = await repository.list('food', profile.id);
    const checkpoint = await readCheckpoint(repository, profile.id);
    plans.sort((a, b) => b.revision - a.revision);
    let plan = plans[0];
    if (plan && needsReplan(plan, today())) {
      plan = replan({ plan, profile, catalog: CATALOG, fromDate: today(), history: sessions });
      await repository.save('plans', plan);
    }
    return { ready: true, profile, ...(plan ? { plan } : {}), sessions, templates, measurements, food, ...(checkpoint ? { checkpoint } : {}) };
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
    setData({ ready: true, ...EMPTY });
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

  const updateProfile = useProfileUpdate(repository, data, setData, clock);
  const updatePreferences = useCallback(
    (patch: Partial<Preferences>) => updateProfile({ preferences: { ...(data.profile?.preferences ?? DEFAULT_PREFERENCES), ...patch } }),
    [data.profile, updateProfile],
  );
  const updateLoadSteps = useCallback((loadSteps: Profile['loadSteps']) => updateProfile({ loadSteps }), [updateProfile]);
  const updateTracking = useCallback((tracking: Tracking) => updateProfile({ tracking }), [updateProfile]);
  const changeToday = useChangeToday(repository, data, setData, today);
  const checkpoints = useCheckpointActions(repository, data, setData, clock, platform);
  const templates = useTemplateActions(repository, setData);
  const { actions: journal, health } = useJournalWithHealth(repository, data, setData, clock, healthStore);
  useWatchResults(wear, {
    ...(data.profile ? { profileId: data.profile.id } : {}),
    sessions: data.sessions,
    ...(data.checkpoint ? { checkpoint: data.checkpoint } : {}),
    ...(data.plan ? { plan: data.plan } : {}),
    nowUtcMs: () => clock.nowUtcMs(),
    timezone: () => clock.timezone(),
    saveSession,
    clearCheckpoint: checkpoints.clearCheckpoint,
  });

  const value = useMemo(
    () => ({
      ...data,
      ...checkpoints,
      ...templates,
      ...journal,
      platform,
      ...(engine ? { engine } : {}),
      ...(wear ? { wear } : {}),
      ...(health ? { health } : {}),
      clock,
      completeOnboarding,
      saveSession,
      applyProposal,
      updatePreferences,
      updateLoadSteps,
      updateTracking,
      changeToday,
      today,
      resetAll,
      backupPayload,
      restoreFromBackup,
    }),
    [
      data,
      checkpoints,
      templates,
      journal,
      platform,
      engine,
      wear,
      health,
      clock,
      completeOnboarding,
      saveSession,
      applyProposal,
      updatePreferences,
      updateLoadSteps,
      updateTracking,
      changeToday,
      today,
      resetAll,
      backupPayload,
      restoreFromBackup,
    ],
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

export function useVoiceGuide(): VoiceGuide {
  return useContext(AppStateContext)?.profile?.preferences.voiceGuide ?? DEFAULT_PREFERENCES.voiceGuide;
}

/** Reads text aloud with the session voice; undefined outside the provider. */
export function useSpeak(): ((text: string) => void) | undefined {
  const platform = useContext(AppStateContext)?.platform;
  return platform ? (text) => platform.speak(text) : undefined;
}
