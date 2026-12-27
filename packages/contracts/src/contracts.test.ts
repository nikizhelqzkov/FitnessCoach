import { describe, expect, it } from 'vitest';
import session from '../fixtures/session.strength.v1.json';
import watchMessages from '../fixtures/watch-messages.v1.json';
import { SessionRecord, WatchMessage, localize } from './index';

describe('shared JSON fixtures (also consumed by Kotlin/Swift tests)', () => {
  it('session record fixture parses', () => {
    const parsed = SessionRecord.parse(session);
    expect(parsed.steps).toHaveLength(3);
  });

  it('watch message fixtures parse', () => {
    for (const m of watchMessages) expect(() => WatchMessage.parse(m)).not.toThrow();
  });

  it('rejects out-of-range values at the trust boundary', () => {
    const bad = { ...session, elapsedMs: -1 };
    expect(SessionRecord.safeParse(bad).success).toBe(false);
    const badReps = structuredClone(session) as { steps: { actualReps?: number }[] };
    badReps.steps[1]!.actualReps = 9999;
    expect(SessionRecord.safeParse(badReps).success).toBe(false);
  });

  it('falls back to Bulgarian when English text is missing', () => {
    expect(localize({ bg: 'Клек' }, 'en')).toBe('Клек');
    expect(localize({ bg: 'Клек', en: 'Squat' }, 'en')).toBe('Squat');
  });
});
