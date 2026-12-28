import { CATALOG } from '@fc/content';
import { generatePlan } from '@fc/planner';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import {
  AppRoot,
  MemoryStorage,
  Repository,
  type Clock,
  type EngineAction,
  type EngineStatus,
  type EngineTexts,
  type EngineTimeline,
  type SessionEngine,
  type SessionPlatform,
} from '@fc/app';

const clock: Clock = { nowUtcMs: () => Date.parse('2027-01-04T08:00:00Z'), timezone: () => 'Europe/Sofia' };

function label(n: ReactTestRenderer.ReactTestInstance): string {
  return [].concat(n.props.children).join('');
}

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root.findAllByType(Text).map(label);
}

async function press(root: ReactTestRenderer.ReactTestInstance, match: (text: string) => boolean) {
  const target = root
    .findAll((n) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => match(label(t))))
    .at(-1);
  if (!target) throw new Error('nothing to press');
  await ReactTestRenderer.act(async () => target.props.onPress());
}

function fakePlatform() {
  const cues: string[] = [];
  let mono = 1_000;
  const platform: SessionPlatform = {
    monotonicNow: () => mono,
    speak: (text) => cues.push(`speak:${text}`),
    beep: (kind) => cues.push(`beep:${kind}`),
    vibrate: (ms) => cues.push(`vibrate:${ms}`),
    keepAwake: () => undefined,
    speechAvailable: async () => true,
  };
  return { platform, cues, now: () => mono, advance: (ms: number) => (mono += ms) };
}

function fakeEngine(grant: boolean) {
  const calls: string[] = [];
  const started: EngineTexts[] = [];
  const timelines: EngineTimeline[] = [];
  const statuses: EngineStatus[] = [];
  let listener: ((action: EngineAction) => void) | undefined;
  const engine: SessionEngine = {
    start: async (t) => {
      started.push(t);
      return grant;
    },
    setTimeline: (timeline, status) => {
      timelines.push(timeline);
      statuses.push(status);
    },
    setStatus: (status) => statuses.push(status),
    setIdle: (caption, paused) => calls.push(`idle:${caption}:${paused}`),
    stop: () => calls.push('stop'),
    onAction: (next) => {
      listener = next;
      return () => {
        listener = undefined;
      };
    },
  };
  const emit = (action: EngineAction) => ReactTestRenderer.act(async () => listener?.(action));
  return { engine, calls, started, timelines, statuses, emit };
}

async function startIntervals(platform: SessionPlatform, engine: SessionEngine) {
  const repository = new Repository(new MemoryStorage());
  const profile = makeProfile();
  const res = generatePlan({
    profile,
    catalog: CATALOG,
    startDate: '2027-01-04',
    seed: 'jest',
    planId: '6a0c2f3e-1b4d-4e5f-8a9b-0c1d2e3f4a5b',
    createdAtUtc: '2027-01-04T08:00:00.000Z',
  });
  if (res.status !== 'ok') throw new Error(res.status);
  await repository.save('profiles', profile);
  await repository.save('plans', res.plan);
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<AppRoot appVersion="test" repository={repository} clock={clock} platform={platform} engine={engine} />);
  });
  await press(tree.root, (s) => s === 'Започни тренировката');
  await press(tree.root, (s) => s === 'Нормално');
  await press(tree.root, (s) => s === 'Започни');
  return tree;
}

test('with a running session engine the screen plays no cues and forwards every command', async () => {
  const { platform, cues, now, advance } = fakePlatform();
  const fake = fakeEngine(true);
  const tree = await startIntervals(platform, fake.engine);
  const root = tree.root;

  expect(fake.started).toEqual([{ title: 'Тренировка', pause: 'Пауза', resume: 'Продължи', stop: 'Стоп', paused: 'На пауза' }]);
  expect(fake.timelines).toHaveLength(1);
  expect(fake.timelines[0]).toMatchObject({ countdown: true, announcedStep: -1, end: { kind: 'finish' } });
  expect(fake.timelines[0]?.steps.length).toBeGreaterThan(1);
  expect(fake.statuses.at(-1)).toEqual({ running: true, activeMs: 0, at: now() });

  // Several step boundaries pass; the on-screen runner would have beeped and spoken for each of them.
  advance(5 * 60_000);
  await press(root, (s) => s === 'Пауза');
  expect(fake.statuses.at(-1)).toEqual({ running: false, activeMs: 5 * 60_000, at: now() });
  await press(root, (s) => s === 'Продължи');
  expect(fake.statuses.at(-1)).toMatchObject({ running: true, activeMs: 5 * 60_000 });

  advance(1_000);
  await fake.emit({ action: 'pause', at: now() });
  expect(texts(root)).toContain('На пауза');
  expect(fake.statuses.at(-1)).toMatchObject({ running: false, activeMs: 5 * 60_000 + 1_000 });
  advance(30_000);
  await fake.emit({ action: 'resume', at: now() });
  expect(fake.statuses.at(-1)).toMatchObject({ running: true, activeMs: 5 * 60_000 + 1_000 });

  await fake.emit({ action: 'stop', at: now() });
  expect(texts(root)).toContain('Как мина?');
  expect(fake.calls).toEqual(['stop']);
  expect(cues).toEqual([]);
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('a refused engine leaves the cues to the screen and tells why', async () => {
  const { platform, cues } = fakePlatform();
  const fake = fakeEngine(false);
  const tree = await startIntervals(platform, fake.engine);

  expect(fake.started).toHaveLength(1);
  expect(fake.timelines).toEqual([]);
  expect(cues).toContain('beep:start');
  expect(cues.some((c) => c.startsWith('speak:'))).toBe(true);
  expect(texts(tree.root).some((s) => s.startsWith('Без разрешение „Физическа активност“'))).toBe(true);
  await press(tree.root, (s) => s === 'Пауза');
  expect(fake.statuses).toEqual([]);
  expect(fake.calls).toEqual([]);
  await ReactTestRenderer.act(async () => tree.unmount());
});
