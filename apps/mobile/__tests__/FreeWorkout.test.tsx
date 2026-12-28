import { CATALOG } from '@fc/content';
import { localize } from '@fc/contracts';
import { freeCandidates } from '@fc/planner';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import { captureAlerts, choose, fakeDevice, press, renderApp, seed, texts, typeInto, unmount } from '../test-utils/harness';

const NO_TEMPLATES = 'Още нямаш запазени шаблони.';
const SUMMARY = '2 упр. · 2 кр. · 20/40 сек';

afterEach(() => jest.restoreAllMocks());

test('free workout: two exercises kept as a named template, listed and deleted after confirmation; a stopped free session is saved without plan linkage', async () => {
  const alerts = captureAlerts();
  const profile = makeProfile();
  const { repository } = await seed(profile);
  const [first, second] = freeCandidates(profile, CATALOG, 'home', 'intervals');
  if (!first || !second) throw new Error('need two candidates');
  const device = fakeDevice('2027-01-04T08:00:00Z');
  const tree = await renderApp(repository, device);
  const root = tree.root;
  const [planBefore] = await repository.listAll('plans');

  await press(root, 'Свободна тренировка');
  expect(texts(root)).toEqual(expect.arrayContaining(['Моите шаблони', NO_TEMPLATES, 'Избрани: 0']));
  await press(root, localize(first.name, 'bg'));
  await press(root, localize(second.name, 'bg'));
  expect(texts(root)).toContain('Избрани: 2');
  await typeInto(root, 'Име на шаблона', 'Сутрешна');
  await press(root, 'Запази като шаблон');
  expect(texts(root)).toEqual(expect.arrayContaining(['Шаблонът „Сутрешна“ е запазен.', 'Сутрешна', SUMMARY]));
  expect(texts(root)).not.toContain(NO_TEMPLATES);
  expect(await repository.listAll('templates')).toEqual([
    expect.objectContaining({
      name: 'Сутрешна',
      profileId: profile.id,
      locationId: 'home',
      exerciseIds: [first.id, second.id],
      format: { mode: 'intervals', workSec: 20, rounds: 2 },
    }),
  ]);

  await press(root, 'Изтрий');
  expect(alerts.at(-1)).toMatchObject({ title: 'Изтрий', message: 'Да изтрием ли шаблона „Сутрешна“?' });
  await choose(alerts.at(-1), 'Изтрий');
  expect(texts(root)).toContain(NO_TEMPLATES);
  expect(texts(root)).not.toContain(SUMMARY);
  expect(await repository.listAll('templates')).toEqual([]);

  await press(root, 'Започни свободна тренировка');
  await press(root, 'Нормално');
  await press(root, 'Започни');
  device.advance(30_000);
  await press(root, 'Стоп');
  await choose(alerts.at(-1), 'Стоп');
  expect(texts(root)).toEqual(expect.arrayContaining(['Как мина?', 'Защо спря?']));
  await press(root, '3');
  await press(root, 'Добра');
  await press(root, 'Без дискомфорт');
  await press(root, 'Нямах време');
  await press(root, 'Запази тренировката');
  expect(texts(root)).toContain('Тренировката е записана.');
  expect(texts(root)).not.toContain('Предложение за следващите тренировки');

  const saved = await repository.listAll('sessions');
  expect(saved).toHaveLength(1);
  const record = saved[0];
  if (!record) throw new Error('no session saved');
  expect(record).toMatchObject({ template: 'FREE', mode: 'intervals', state: 'stopped', localDate: '2027-01-04', activeMs: 30_000 });
  expect(record).not.toHaveProperty('planId');
  expect(record).not.toHaveProperty('planRevision');
  expect(record).not.toHaveProperty('planDate');
  expect(record.exerciseVersionIds.some((v) => v.startsWith(`${first.id}@`))).toBe(true);
  expect(record.exerciseVersionIds.some((v) => v.startsWith(`${second.id}@`))).toBe(true);
  expect(await repository.listAll('plans')).toEqual([planBefore]);

  await press(root, 'Продължи');
  expect(texts(root)).toContain('Започни тренировката');
  expect(texts(root)).not.toContain('Днешната тренировка е записана.');
  await unmount(tree);
});
