import type { TimedStep } from '@fc/contracts';
import { createTranslator } from '@fc/i18n';
import { describe, expect, it } from 'vitest';
import { cuePhrase } from './session';
import { engineTexts, restTimeline, timedTimeline } from './sessionEngine';

const t = createTranslator('bg');
const nameOf = (id: string) => (id === 'bw.march' ? 'Тих марш' : id);
const steps: TimedStep[] = [
  { type: 'timed', id: 'w', kind: 'warmup', exerciseId: 'bw.march', durationMs: 60_000 },
  { type: 'timed', id: 'a', kind: 'work', exerciseId: 'bw.march', durationMs: 20_000 },
  { type: 'timed', id: 'b', kind: 'rest', durationMs: 40_000 },
];

describe('session engine timelines', () => {
  it('carries the same steps, phrases and finish as the on-screen interval runner', () => {
    const timeline = timedTimeline(steps, 'military', t, nameOf, 0);
    expect(timeline.steps.map((s) => s.durationMs)).toEqual([60_000, 20_000, 40_000]);
    expect(timeline.steps.map((s) => s.phrase)).toEqual(steps.map((s) => cuePhrase(s, 'military', t, nameOf)));
    expect(timeline.steps[1]?.title).toBe(`${t('stepKinds.work')} · Тих марш`);
    expect(timeline.steps[2]?.title).toBe(t('stepKinds.rest'));
    expect(timeline).toMatchObject({ countdown: true, announcedStep: 0, end: { kind: 'finish', phrase: cuePhrase(undefined, 'military', t, nameOf) } });
  });

  it('signals only the end of a strength rest, never a zero-length one', () => {
    const rest = restTimeline(90_000, 'Почивка', 'calm', t);
    expect(rest).toMatchObject({ countdown: false, announcedStep: 0, end: { kind: 'rest_ready', phrase: t('cues.calm.restOver') } });
    expect(rest.steps).toEqual([{ durationMs: 90_000, title: 'Почивка', phrase: '' }]);
    expect(restTimeline(0, 'x', 'calm', t).steps[0]?.durationMs).toBe(1);
  });

  it('takes the notification texts from the dictionary', () => {
    expect(engineTexts(t)).toEqual({ title: 'Тренировка', pause: 'Пауза', resume: 'Продължи', stop: 'Стоп', paused: 'На пауза' });
  });
});
