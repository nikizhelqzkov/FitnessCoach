import { CATALOG } from '@fc/content';
import type { Profile, SessionRecord } from '@fc/contracts';
import { generatePlan } from '@fc/planner';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import session from '../../../packages/contracts/fixtures/session.strength.v1.json';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Text, TextInput, type AlertButton } from 'react-native';
import { AppRoot, MemoryStorage, Repository, type Clock, type HealthAccess, type HealthStore, type HealthWeight, type HealthWorkout } from '@fc/app';

let now = Date.parse('2027-01-04T08:00:00Z');
const clock: Clock = { nowUtcMs: () => now, timezone: () => 'Europe/Sofia' };

type Node = ReactTestRenderer.ReactTestInstance;
const label = (n: Node) => [].concat(n.props.children).join('');
const texts = (root: Node) => root.findAllByType(Text).map(label);

async function settle() {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 0));
  });
}

async function press(root: Node, text: string, which: 'first' | 'last' = 'last') {
  const matches = root.findAll((n) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => label(t) === text));
  const target = which === 'first' ? matches[0] : matches.at(-1);
  if (!target) throw new Error(`nothing to press: ${text}`);
  await ReactTestRenderer.act(async () => target.props.onPress());
  await settle();
}

async function type(root: Node, field: string, value: string) {
  const input = root.findAllByType(TextInput).find((n) => n.props.accessibilityLabel === field);
  if (!input) throw new Error(`no field: ${field}`);
  await ReactTestRenderer.act(async () => input.props.onChangeText(value));
}

async function seeded(overrides: Partial<Profile> = {}): Promise<Repository> {
  const repository = new Repository(new MemoryStorage());
  const profile = makeProfile(overrides);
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
  await repository.save('sessions', session as SessionRecord);
  return repository;
}

async function render(el: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(el);
  });
  await settle();
  return tree;
}

function captureAlerts() {
  const alerts: { title?: string | null; message?: string | null; buttons?: AlertButton[] }[] = [];
  jest.spyOn(Alert, 'alert').mockImplementation((title, message, buttons) => void alerts.push({ title, message, buttons }));
  return alerts;
}

async function choose(alert: { buttons?: AlertButton[] } | undefined, text: string) {
  await ReactTestRenderer.act(async () => alert?.buttons?.find((b) => b.text === text)?.onPress?.());
  await settle();
}

function fakeHealth(grantOnRequest: HealthAccess[]) {
  const calls = { workouts: [] as HealthWorkout[], weights: [] as HealthWeight[], deleted: [] as string[], requests: 0, revoked: 0 };
  let access: HealthAccess[] = [];
  const store: HealthStore = {
    availability: async () => 'available',
    granted: async () => access,
    requestAccess: async () => {
      calls.requests += 1;
      access = grantOnRequest;
      return access;
    },
    revokeAccess: async () => {
      calls.revoked += 1;
      access = [];
    },
    writeWorkouts: async (w) => void calls.workouts.push(...w),
    writeWeights: async (w) => void calls.weights.push(...w),
    deleteWeights: async (ids) => void calls.deleted.push(...ids),
    readWeights: async () => [{ externalId: 'samsung-1', kg: 81.2, timeMs: Date.parse('2027-01-02T06:00:00Z') }],
  };
  return { store, calls };
}

beforeEach(() => {
  now = Date.parse('2027-01-04T08:00:00Z');
});
afterEach(() => jest.restoreAllMocks());

test('weight tracking switched on in Profile; entries with a decimal comma, a jump confirmation, edit and delete', async () => {
  const repository = await seeded();
  const alerts = captureAlerts();
  const tree = await render(<AppRoot appVersion="test" repository={repository} clock={clock} />);
  await press(tree.root, 'Напредък');
  expect(texts(tree.root)).not.toContain('Тегло');

  await press(tree.root, 'Профил');
  expect(texts(tree.root)).toContain('Какво следиш');
  await press(tree.root, 'Тегло');
  expect((await repository.listAll('profiles'))[0]?.tracking).toMatchObject({ weight: true, waist: false, journal: false });
  expect((await repository.listAll('profiles'))[0]?.schemaVersion).toBe(2);

  await press(tree.root, 'Напредък');
  expect(texts(tree.root)).toContain('Още няма записи.');
  await press(tree.root, 'Тегло · въведи и виж записите');
  await type(tree.root, 'Тегло (kg)', '20');
  await press(tree.root, 'Запази');
  expect(texts(tree.root)).toContain('Въведи стойност между 30 и 350 kg, например 80,5.');
  await type(tree.root, 'Тегло (kg)', '80,5');
  await press(tree.root, 'Запази');
  now += 86_400_000;
  await type(tree.root, 'Тегло (kg)', '80,1');
  await press(tree.root, 'Запази');
  expect(texts(tree.root)).toEqual(expect.arrayContaining(['2027-01-05 · 80,1 kg', '2027-01-04 · 80,5 kg', 'Средно за 7 дни: 80,3 kg']));

  await type(tree.root, 'Тегло (kg)', '75');
  await press(tree.root, 'Запази');
  expect(alerts.at(-1)).toMatchObject({ title: 'Провери стойността', message: 'Разликата от предишното измерване е -5,1 kg. Ако е въведено правилно, запази.' });
  await choose(alerts.at(-1), 'Отказ');
  expect((await repository.list('measurements', makeProfile().id)).map((m) => m.value).sort()).toEqual([80.1, 80.5]);

  await press(tree.root, 'Поправи');
  expect(texts(tree.root)).toContain('Поправяш записа от 2027-01-04');
  await type(tree.root, 'Тегло (kg)', '80,4');
  await press(tree.root, 'Запази промяната');
  expect(texts(tree.root)).toContain('2027-01-04 · 80,4 kg');

  await press(tree.root, 'Изтрий');
  expect(alerts.at(-1)?.message).toBe('Да изтрием ли записа 80,4 kg от 2027-01-04?');
  await choose(alerts.at(-1), 'Изтрий');
  const left = await repository.list('measurements', makeProfile().id);
  expect(left.map((m) => [m.value, m.unit, m.source])).toEqual([[80.1, 'kg', 'manual']]);
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('food journal from Today: 150 g × 80 kcal/100 g = 120 kcal; a missing value makes the day total incomplete', async () => {
  const repository = await seeded({ tracking: { weight: false, waist: false, journal: true, watch: false } });
  const tree = await render(<AppRoot appVersion="test" repository={repository} clock={clock} />);
  await press(tree.root, 'Дневник на храната');
  expect(texts(tree.root)).toContain('Няма записи за този ден.');

  await press(tree.root, 'Нов запис');
  await type(tree.root, 'Какво', 'Кисело мляко');
  await type(tree.root, 'Порция (g)', '150');
  await type(tree.root, 'kcal на 100 g (от етикета)', '80');
  expect(texts(tree.root)).toContain('= 120 kcal');
  await press(tree.root, 'суров');
  await press(tree.root, 'Отметка за навик');
  await press(tree.root, 'Запази записа');
  expect(texts(tree.root)).toEqual(expect.arrayContaining(['10:00 · Кисело мляко', '150 g · суров · 120 kcal', 'Общо за деня: 120 kcal', 'Отметки за навик: 1']));

  await press(tree.root, 'Нов запис');
  await type(tree.root, 'Час', '13:15');
  await type(tree.root, 'Какво', 'Баница');
  await type(tree.root, 'Вода (ml)', '250');
  await press(tree.root, 'Запази записа');
  expect(texts(tree.root)).toEqual(
    expect.arrayContaining(['13:15 · Баница', 'не знам · неизвестно', 'Общо за деня: 120 kcal + неизвестно (1) · непълен сбор', 'Вода: 250 ml']),
  );
  const stored = await repository.list('food', makeProfile().id);
  expect(stored).toHaveLength(2);
  expect(stored.every((e) => e.schemaVersion === 2 && e.localDate === '2027-01-04')).toBe(true);
  expect(stored.find((e) => e.description === 'Баница')).not.toHaveProperty('kcalPer100g');
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('Health Connect: hidden without a store; asks permissions only when switched on, writes workouts and weights with our ids, imports weight once', async () => {
  const bare = await render(<AppRoot appVersion="test" repository={await seeded()} clock={clock} />);
  await press(bare.root, 'Профил');
  expect(texts(bare.root)).not.toContain('Health Connect');
  await ReactTestRenderer.act(async () => bare.unmount());

  const repository = await seeded({ tracking: { weight: true, waist: false, journal: false, watch: false } });
  const { store, calls } = fakeHealth(['write_exercise', 'write_weight', 'read_weight']);
  const alerts = captureAlerts();
  const tree = await render(<AppRoot appVersion="test" repository={repository} clock={clock} health={store} />);
  await press(tree.root, 'Профил');
  expect(texts(tree.root)).toContain('Синхронизирай с Health Connect');
  expect(calls.requests).toBe(0);
  expect(calls.workouts).toHaveLength(0);

  await press(tree.root, 'Синхронизирай с Health Connect');
  expect(calls.requests).toBe(1);
  expect(texts(tree.root)).toContain('Синхронизацията е включена: тренировки, запис на тегло, четене на тегло.');
  expect(calls.workouts).toEqual([
    expect.objectContaining({ id: session.sessionId, version: Date.parse(session.updatedAtUtc), title: 'Цяло тяло A', mode: 'strength', timezone: 'Europe/Sofia' }),
  ]);

  await press(tree.root, 'Импортирай тегло');
  expect(texts(tree.root)).toContain('Добавени записи за тегло: 1.');
  await press(tree.root, 'Импортирай тегло');
  expect(texts(tree.root)).toContain('Няма нови записи за тегло.');
  const imported = await repository.list('measurements', makeProfile().id);
  expect(imported).toEqual([expect.objectContaining({ value: 81.2, source: 'health_connect', externalId: 'samsung-1', localDate: '2027-01-02' })]);
  expect(calls.weights).toHaveLength(0);

  await press(tree.root, 'Напредък');
  await press(tree.root, 'Тегло · въведи и виж записите');
  await type(tree.root, 'Тегло (kg)', '80,9');
  await press(tree.root, 'Запази');
  expect(calls.weights).toEqual([expect.objectContaining({ kg: 80.9, timezone: 'Europe/Sofia' })]);
  const typed = calls.weights[0];
  await press(tree.root, 'Изтрий', 'first');
  expect(alerts.at(-1)?.message).toBe('Да изтрием ли записа 80,9 kg от 2027-01-04?');
  await choose(alerts.at(-1), 'Изтрий');
  expect(calls.deleted).toEqual([typed?.id]);
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('Health Connect not available: the switch is replaced by a notice and everything else keeps working', async () => {
  const store: HealthStore = { ...fakeHealth([]).store, availability: async () => 'unavailable' };
  const tree = await render(<AppRoot appVersion="test" repository={await seeded()} clock={clock} health={store} />);
  await press(tree.root, 'Профил');
  expect(texts(tree.root)).toContain('Health Connect не е наличен');
  expect(texts(tree.root)).not.toContain('Синхронизирай с Health Connect');
  await press(tree.root, 'Напредък');
  expect(texts(tree.root)).toContain('2027-01-05 · Цяло тяло A');
  await ReactTestRenderer.act(async () => tree.unmount());
});
