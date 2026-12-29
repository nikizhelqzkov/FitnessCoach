import { CATALOG, EXERCISES } from '@fc/content';
import { generatePlan } from '@fc/planner';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import { AppRoot, I18nProvider, MemoryStorage, Repository, type Clock } from '@fc/app';
import { ExerciseLibraryScreen } from '../../../packages/app/src/screens/ExerciseScreens';

const clock: Clock = { nowUtcMs: () => Date.parse('2027-01-04T08:00:00Z'), timezone: () => 'Europe/Sofia' };

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root.findAllByType(Text).map((n) => [].concat(n.props.children).join(''));
}

async function render(el: React.ReactElement) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(el);
  });
  return tree;
}

test('first start shows the welcome screen with "try without registration"', async () => {
  const tree = await render(<AppRoot appVersion="test" repository={new Repository(new MemoryStorage())} clock={clock} />);
  expect(texts(tree.root)).toEqual(expect.arrayContaining(['Добре дошъл/дошла', 'Опитай без регистрация']));
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('with a saved profile and plan the app opens on Today with the planned workout', async () => {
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
  const tree = await render(<AppRoot appVersion="test" repository={repository} clock={clock} />);
  const all = texts(tree.root);
  expect(all).toContain('Пн · Базова сила · 15 мин');
  expect(all).toEqual(expect.arrayContaining(['Днес', 'План', 'Напредък', 'Профил']));
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('opening the app in week 2 concretises the next seven days as a new plan revision', async () => {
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
  const inWeek = (d: { date: string; kind: string }) => d.kind === 'training' && d.date >= '2027-01-13' && d.date <= '2027-01-19';
  expect(res.plan.days.filter(inWeek).some((d) => !d.workout)).toBe(true);

  const later: Clock = { nowUtcMs: () => Date.parse('2027-01-13T08:00:00Z'), timezone: () => 'Europe/Sofia' };
  const tree = await render(<AppRoot appVersion="test" repository={repository} clock={later} />);
  const saved = await repository.get('plans', res.plan.id);
  expect(saved?.revision).toBe(res.plan.revision + 1);
  const week = saved?.days.filter(inWeek) ?? [];
  expect(week.length).toBeGreaterThan(0);
  expect(week.every((d) => d.workout)).toBe(true);
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('exercise library lists every catalog card; reviewed catalog shows no demo banner', async () => {
  const tree = await render(
    <I18nProvider locale="bg">
      <ExerciseLibraryScreen onOpen={() => undefined} />
    </I18nProvider>,
  );
  const all = texts(tree.root);
  expect(all).not.toContain('Демонстрационно съдържание – непроверено от треньор');
  expect(all).toContain('Лицева опора на стена');
  const buttons = tree.root.findAll((n) => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function');
  expect(buttons.length).toBeGreaterThanOrEqual(EXERCISES.length);
  await ReactTestRenderer.act(async () => tree.unmount());
});
