import { CATALOG } from '@fc/content';
import type { SessionRecord } from '@fc/contracts';
import { generatePlan } from '@fc/planner';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import session from '../../../packages/contracts/fixtures/session.strength.v1.json';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import { AppRoot, MemoryStorage, Repository, type Clock } from '@fc/app';

const clock: Clock = { nowUtcMs: () => Date.parse('2027-01-07T08:00:00Z'), timezone: () => 'Europe/Sofia' };
type Node = ReactTestRenderer.ReactTestInstance;
const label = (n: Node) => [].concat(n.props.children).join('');
const texts = (root: Node) => root.findAllByType(Text).map(label);

async function press(root: Node, text: string) {
  const target = root.findAll((n) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => label(t) === text)).at(-1);
  if (!target) throw new Error(`nothing to press: ${text}`);
  await ReactTestRenderer.act(async () => target.props.onPress());
}

async function renderWith(weightKg?: number) {
  const repository = new Repository(new MemoryStorage());
  const profile = makeProfile(weightKg === undefined ? {} : { weightKg });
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
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<AppRoot appVersion="test" repository={repository} clock={clock} />);
  });
  await press(tree.root, 'Напредък');
  return tree;
}

test('a known weight gives a calorie estimate per workout and for the week, with the method and weight explained', async () => {
  const tree = await renderWith(80);
  const kcalLine = texts(tree.root).find((s) => /^≈ \d+ kcal \(оценка\)$/.test(s));
  expect(kcalLine).toBeDefined();
  expect(texts(tree.root).find((s) => s.startsWith('Тази седмица: 1 тренировки'))).toMatch(/· ≈ \d+ kcal$/);
  await press(tree.root, 'Подробности');
  expect(texts(tree.root)).toContain(kcalLine);
  expect(texts(tree.root).find((s) => s.startsWith('Калориите са оценка'))).toContain('тегло 80 kg');
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('without a weight the app asks for one instead of guessing', async () => {
  const tree = await renderWith();
  expect(texts(tree.root).some((s) => s.includes('kcal'))).toBe(false);
  await press(tree.root, 'Подробности');
  expect(texts(tree.root)).toContain('Въведи тегло (въпросника или „Тегло“ в Напредък), за да видиш оценка на калориите.');
  await ReactTestRenderer.act(async () => tree.unmount());
});
