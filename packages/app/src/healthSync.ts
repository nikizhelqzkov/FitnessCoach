import type { Measurement, SessionRecord } from '@fc/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  IMPORT_DAYS,
  importedWeights,
  pendingBatch,
  toHealthWeight,
  type HealthAccess,
  type HealthAvailability,
  type HealthStore,
} from './domain/health';
import { newId } from './domain/ids';
import { useI18n } from './i18n';

const DAY_MS = 86_400_000;

export interface HealthSync {
  status: HealthAvailability | 'checking';
  /** Granted Health Connect permissions; sync is on while any is granted. */
  access: HealthAccess[];
  failed: boolean;
  enable(): Promise<void>;
  disable(): Promise<void>;
  /** Weights from other apps that are not imported yet; the caller saves them. */
  pullWeights(existing: readonly Measurement[]): Promise<Measurement[]>;
  /** Removes our copy of a deleted weight. */
  forget(m: Measurement): void;
}

interface SyncInput {
  profileId?: string;
  sessions: readonly SessionRecord[];
  measurements: readonly Measurement[];
  nowUtcMs: () => number;
  timezone: () => string;
}

function useAccessState(store: HealthStore | undefined) {
  const [status, setStatus] = useState<HealthSync['status']>('checking');
  const [access, setAccess] = useState<HealthAccess[]>([]);
  const refresh = useCallback(async () => {
    if (!store) return;
    const availability = await store.availability();
    setStatus(availability);
    setAccess(availability === 'available' ? await store.granted() : []);
  }, [store]);
  useEffect(() => {
    if (!store) return undefined;
    const check = () => void refresh().catch(() => setStatus('unavailable'));
    check();
    // Permissions can be withdrawn in the system settings while the app is in the background.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, [refresh, store]);
  return { status, access, setAccess };
}

/** Writes finished workouts and typed weights to Health Connect while the user allows it; ids and versions make it idempotent. */
export function useHealthSync(store: HealthStore | undefined, input: SyncInput): HealthSync | undefined {
  const { t } = useI18n();
  const { status, access, setAccess } = useAccessState(store);
  const [failed, setFailed] = useState(false);
  const synced = useRef(new Map<string, number>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const { profileId, sessions, measurements, nowUtcMs, timezone } = input;

  const run = useCallback((op: () => Promise<void>) => {
    queue.current = queue.current.then(op).then(
      () => setFailed(false),
      () => setFailed(true),
    );
  }, []);

  useEffect(() => {
    if (!store || access.length === 0) return;
    run(async () => {
      const title = (r: SessionRecord) => t(`templates.${r.template ?? 'FREE'}`);
      const batch = pendingBatch(sessions, measurements, { access, synced: synced.current, title, timezone: timezone() });
      if (batch.workouts.length > 0) await store.writeWorkouts(batch.workouts);
      if (batch.weights.length > 0) await store.writeWeights(batch.weights);
      for (const x of [...batch.workouts, ...batch.weights]) synced.current.set(x.id, x.version);
    });
  }, [access, measurements, run, sessions, store, t, timezone]);

  const enable = useCallback(async () => {
    if (!store) return;
    synced.current.clear();
    setAccess(await store.requestAccess());
  }, [setAccess, store]);

  const disable = useCallback(async () => {
    if (!store) return;
    await store.revokeAccess();
    setAccess([]);
  }, [setAccess, store]);

  const pullWeights = useCallback(
    async (existing: readonly Measurement[]) => {
      if (!store || !profileId || !access.includes('read_weight')) return [];
      const now = nowUtcMs();
      const incoming = await store.readWeights(now - IMPORT_DAYS * DAY_MS);
      return importedWeights(existing, incoming, { profileId, nowUtcMs: now, timezone: timezone(), newId });
    },
    [access, nowUtcMs, profileId, store, timezone],
  );

  const forget = useCallback(
    (m: Measurement) => {
      if (!store || !access.includes('write_weight') || !toHealthWeight(m, timezone())) return;
      run(async () => {
        await store.deleteWeights([m.id]);
        synced.current.delete(m.id);
      });
    },
    [access, run, store, timezone],
  );

  const value = useMemo(
    () => ({ status, access, failed, enable, disable, pullWeights, forget }),
    [status, access, failed, enable, disable, pullWeights, forget],
  );
  return store ? value : undefined;
}
