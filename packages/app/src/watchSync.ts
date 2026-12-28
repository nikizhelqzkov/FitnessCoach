import type { Plan, SessionCheckpoint, SessionRecord, WatchStateMessage } from '@fc/contracts';
import { useEffect, useRef } from 'react';
import { newId } from './domain/ids';
import { watchAck, watchResultRecord, WatchResultInbox, type WatchSessionContext, type WearBridge } from './domain/watch';

export interface WatchSyncDeps {
  profileId?: string;
  sessions: readonly SessionRecord[];
  checkpoint?: SessionCheckpoint;
  plan?: Plan;
  nowUtcMs(): number;
  timezone(): string;
  saveSession(record: SessionRecord): Promise<void>;
  clearCheckpoint(): Promise<void>;
}

function contextOf(cp: SessionCheckpoint | undefined, sessionId: string, plan: Plan | undefined): WatchSessionContext | undefined {
  if (cp?.device !== 'watch' || cp.sessionId !== sessionId) return undefined;
  return {
    workout: cp.workout,
    startedUtcMs: Date.parse(cp.startedAtUtc),
    ...(cp.planDate ? { planDate: cp.planDate } : {}),
    ...(cp.readiness ? { readiness: cp.readiness } : {}),
    ...(plan ? { plan: { id: plan.id, revision: plan.revision } } : {}),
  };
}

/**
 * Saves every final result from the watch exactly once (by sessionId) and acknowledges it, so the
 * watch stops resending. Results that arrive again after saving are only acknowledged.
 */
export function useWatchResults(wear: WearBridge | undefined, deps: WatchSyncDeps): void {
  const latest = useRef(deps);
  latest.current = deps;
  const inbox = useRef(new WatchResultInbox());
  const { profileId } = deps;

  useEffect(() => {
    if (!wear || !profileId) return undefined;
    let seq = 0;
    const ack = (sessionId: string, ackCommandId: string) => void wear.sendAck(watchAck(sessionId, ++seq, ackCommandId));

    const save = async (final: WatchStateMessage) => {
      const d = latest.current;
      const box = inbox.current;
      const ackId = box.commandsOf(final.sessionId).at(-1)?.commandId ?? newId();
      const claim = box.claim(final.sessionId, d.sessions.some((s) => s.sessionId === final.sessionId));
      if (claim === 'saved') ack(final.sessionId, ackId);
      if (claim !== 'new') return;
      const context = contextOf(d.checkpoint, final.sessionId, d.plan);
      try {
        const record = watchResultRecord({
          final,
          commands: box.commandsOf(final.sessionId),
          profileId,
          timezone: d.timezone(),
          nowUtcMs: d.nowUtcMs(),
          ...(context ? { context } : {}),
        });
        await d.saveSession(record);
        if (context) await d.clearCheckpoint();
        box.settle(final.sessionId, true);
        ack(final.sessionId, ackId);
      } catch {
        // Not acknowledged: the watch keeps the result and sends it again.
        box.settle(final.sessionId, false);
      }
    };

    return wear.onMessage((message) => {
      const final = inbox.current.accept(message);
      if (final) void save(final);
    });
  }, [wear, profileId]);
}
