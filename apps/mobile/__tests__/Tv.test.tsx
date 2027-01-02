import { CATALOG } from '@fc/content';
import { generatePlan } from '@fc/planner';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Text } from 'react-native';
import { AppRoot, MemoryStorage, Repository, TvScreen, type Clock, type ExternalDisplay, type SessionPlatform } from '@fc/app';
import { tvMode } from '../../../packages/app/src/tv';

const clock: Clock = { nowUtcMs: () => Date.parse('2027-01-04T08:00:00Z'), timezone: () => 'Europe/Sofia' };

type Node = ReactTestRenderer.ReactTestInstance;
const label = (n: Node) => [].concat(n.props.children).join('');
const texts = (root: Node) => root.findAllByType(Text).map(label);

async function press(root: Node, text: string) {
  const target = root.findAll((n) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => label(t) === text)).at(-1);
  if (!target) throw new Error(`nothing to press: ${text}`);
  await ReactTestRenderer.act(async () => target.props.onPress());
}

const platform: SessionPlatform = {
  monotonicNow: () => 1_000,
  speak: () => undefined,
  beep: () => undefined,
  vibrate: () => undefined,
  keepAwake: () => undefined,
  speechAvailable: async () => true,
};

function fakeDisplay() {
  let connected = false;
  const listeners = new Set<(on: boolean) => void>();
  const calls = { present: [] as boolean[], opened: 0 };
  const display: ExternalDisplay = {
    openCastSettings: async () => {
      calls.opened++;
      return false;
    },
    isConnected: async () => connected,
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    present: (on) => calls.present.push(on),
  };
  const connect = (on: boolean) =>
    ReactTestRenderer.act(async () => {
      connected = on;
      for (const l of listeners) l(on);
    });
  return { display, calls, connect };
}

async function render(el: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(el);
  });
  return tree;
}

async function seeded(): Promise<Repository> {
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
  return repository;
}

beforeEach(() => tvMode.set('mirror'));

test('the TV shows an idle screen when no workout runs', async () => {
  const tv = await render(<TvScreen />);
  expect(texts(tv.root)).toEqual(['FitnessCoach', 'Избери и започни тренировка на телефона.']);
  await ReactTestRenderer.act(async () => tv.unmount());
});

test('a connected TV in big-screen mode follows the workout and goes idle after it', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
  const { display, calls, connect } = fakeDisplay();
  const phone = await render(<AppRoot appVersion="test" repository={await seeded()} clock={clock} platform={platform} display={display} />);
  const root = phone.root;
  await press(root, 'Започни тренировката');
  await press(root, 'Нормално');

  await press(root, '📺 Свържи с телевизор');
  expect(calls.opened).toBe(1);
  expect(texts(root).some((s) => s.startsWith('Телефонът не отвори настройките за предаване.'))).toBe(true);

  await connect(true);
  expect(texts(root)).toContain('✓ Телевизорът е свързан');
  expect(calls.present).toEqual([]);
  await press(root, 'Голям екран');
  expect(calls.present).toEqual([true]);

  await press(root, 'Започни');
  const tv = await render(<TvScreen />);
  const timer = root.findAll((n) => n.props.accessibilityRole === 'timer')[0];
  if (!timer) throw new Error('no timer');
  expect(texts(tv.root)).toEqual(expect.arrayContaining(['Загрявка', label(timer)]));

  await press(root, 'Стоп');
  expect(texts(tv.root)).toContain('Избери и започни тренировка на телефона.');

  await connect(false);
  expect(calls.present).toEqual([true, false]);
  await ReactTestRenderer.act(async () => {
    tv.unmount();
    phone.unmount();
  });
});
