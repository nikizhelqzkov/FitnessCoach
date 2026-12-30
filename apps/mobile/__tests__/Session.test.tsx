import { CATALOG } from '@fc/content';
import { generatePlan } from '@fc/planner';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Text } from 'react-native';
import { AppRoot, MemoryStorage, Repository, type Clock, type SessionPlatform } from '@fc/app';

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
  const calls = { spoken: [] as string[], beeps: [] as string[], awake: [] as boolean[] };
  let mono = 1_000;
  const platform: SessionPlatform = {
    monotonicNow: () => mono,
    speak: (text) => calls.spoken.push(text),
    beep: (kind) => calls.beeps.push(kind),
    vibrate: () => undefined,
    keepAwake: (on) => calls.awake.push(on),
    speechAvailable: async () => true,
  };
  return { platform, calls, advance: (ms: number) => (mono += ms) };
}

async function startToday() {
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
  const { platform, calls, advance } = fakePlatform();
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<AppRoot appVersion="test" repository={repository} clock={clock} platform={platform} />);
  });
  const root = tree.root;
  await press(root, (s) => s === 'Започни тренировката');
  await press(root, (s) => s === 'Нормално');
  await press(root, (s) => s === 'Започни');
  return { root, tree, repository, calls, advance };
}

test('the voice reads the warm-up description, and "Back" restarts the step and announces it again', async () => {
  const { root, tree, calls, advance } = await startToday();
  expect(calls.spoken[0]).toMatch(/^Загрявка: .+\. .{30,}/);
  expect(texts(root)).toEqual(expect.arrayContaining(['Как се прави', '🔊 Прочети на глас']));
  advance(10_000);
  const before = calls.spoken.length;
  await press(root, (s) => s === '◀ Назад');
  expect(calls.spoken).toHaveLength(before + 1);
  expect(calls.spoken.at(-1)).toBe(calls.spoken[0]);
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('an interval session can be started, stopped and saved with feedback', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
  const { root, tree, repository, calls, advance } = await startToday();
  expect(calls.awake).toEqual([true]);
  expect(calls.spoken.length).toBeGreaterThan(0);

  advance(5 * 60_000);
  await press(root, (s) => s === 'Стоп');
  expect(calls.awake.at(-1)).toBe(false);
  expect(texts(root)).toContain('Как мина?');

  await press(root, (s) => s.startsWith('Изпълних всички'));
  await press(root, (s) => s === '4');
  await press(root, (s) => s === 'Добра');
  await press(root, (s) => s === 'Без дискомфорт');
  await press(root, (s) => s === 'Прекъсване (обаждане, външна причина)');
  await press(root, (s) => s === 'Запази тренировката');

  expect(texts(root)).toContain('Тренировката е записана.');
  const saved = await repository.listAll('sessions');
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ state: 'stopped', feedback: { effort: 4, technique: 'good', discomfort: 'none', stopReason: 'interruption' } });
  await ReactTestRenderer.act(async () => tree.unmount());
});
