import { PLAN_ID } from '../../../packages/planner/src/test-fixtures';
import {
  captureAlerts,
  choose,
  fakeDevice,
  gymProfile,
  press,
  renderApp,
  seed,
  setSteps,
  skipUntil,
  tap,
  texts,
  unmount,
  type Node,
} from '../test-utils/harness';

afterEach(() => jest.restoreAllMocks());

async function beginTodaysStrength(root: Node): Promise<void> {
  await press(root, 'Започни тренировката');
  await press(root, 'Нормално');
  await press(root, 'Започни');
  expect(texts(root)).toContain('Загрявка');
  await skipUntil(root, 'Завърши серия');
}

test('strength session: steppers, RIR/technique chips, +30 s rest, an added set, cool-down and feedback end up in the record', async () => {
  const { repository } = await seed(gymProfile());
  const device = fakeDevice('2027-01-04T08:00:00Z');
  const tree = await renderApp(repository, device);
  const root = tree.root;
  // The 30-minute budget trims several exercises; the reason must still be shown once.
  expect(texts(root).filter((s) => s === 'Премахнахме второстепенно упражнение, за да се побере във времето.')).toHaveLength(1);
  await beginTodaysStrength(root);

  expect(texts(root)).toEqual(expect.arrayContaining(['Напад с дъмбели', 'Серия 1 от 1 · цел 6–8 на страна · Загрявка']));
  await tap(root, 'Повторения +', 2);
  await tap(root, 'Тежест (kg) +', 4);
  await press(root, '2');
  await press(root, 'Добра');
  device.advance(40_000);
  await press(root, 'Завърши серия');
  expect(texts(root)).toEqual(expect.arrayContaining(['Почивка', '1:00', 'Следва', 'Напад с дъмбели', 'Серия 1 от 3 · цел 8–12 на страна', 'Как се прави']));
  await press(root, '+30 сек');
  expect(texts(root)).toContain('1:30');
  expect(texts(root)).not.toContain('1:00');
  device.advance(95_000);
  await press(root, 'Следваща серия');

  expect(texts(root)).toContain('Серия 1 от 3 · цел 8–12 на страна');
  await tap(root, 'Повторения +', 3);
  await tap(root, 'Повторения −');
  await tap(root, 'Тежест (kg) +', 9);
  await tap(root, 'Тежест (kg) −');
  await press(root, '1');
  await press(root, 'Приемлива');
  device.advance(40_000);
  await press(root, 'Завърши серия');
  device.advance(60_000);
  await press(root, 'Следваща серия');

  expect(texts(root)).toContain('Серия 2 от 3 · цел 8–12 на страна');
  await press(root, 'Добави серия');
  expect(texts(root)).toContain('Серия 2 от 4 · цел 8–12 на страна');
  await tap(root, 'Повторения +');
  await tap(root, 'Тежест (kg) +', 8);
  await press(root, '0');
  await press(root, 'Добра');
  device.advance(40_000);
  await press(root, 'Завърши серия');
  await press(root, 'Следваща серия');
  expect(texts(root)).toContain('Серия 3 от 4 · цел 8–12 на страна');

  // The six planned sets that are left (including the added one) are skipped; the last one ends the strength part.
  for (let i = 0; i < 6; i++) {
    await press(root, 'Пропусни');
    if (i < 5) await press(root, 'Следваща серия');
  }
  expect(texts(root)).toContain('Разпускане');
  await skipUntil(root, 'Как мина?');
  expect(texts(root)).not.toContain('Защо спря?');
  await press(root, '6');
  await press(root, 'Добра');
  await press(root, 'Без дискомфорт');
  await press(root, 'Запази тренировката');
  expect(texts(root)).toContain('Тренировката е записана.');

  const saved = await repository.listAll('sessions');
  expect(saved).toHaveLength(1);
  const record = saved[0];
  if (!record) throw new Error('no session saved');
  expect(record).toMatchObject({
    state: 'completed',
    mode: 'strength',
    template: 'FA',
    planId: PLAN_ID,
    planDate: '2027-01-04',
    readiness: 'normal',
    startedAtUtc: '2027-01-04T08:00:00.000Z',
    elapsedMs: 275_000,
    pausedMs: 0,
    activeMs: 275_000,
    feedback: { effort: 6, technique: 'good', discomfort: 'none' },
  });
  const sets = setSteps(record);
  expect(sets.map((s) => s.id.split('+')[0])).toEqual(['e1w', 'e1s1', 'e1s2', 'e1s3', 'e1s3', 'e2w', 'e2s1', 'e2s2', 'e2s3']);
  expect(sets[0]).toMatchObject({ id: 'e1w', setType: 'warmup', completion: 'completed', actualReps: 8, loadKg: 2, repsInReserve: 2, technique: 'good', restActualSec: 95 });
  expect(sets[1]).toMatchObject({ id: 'e1s1', completion: 'completed', actualReps: 10, loadKg: 4, repsInReserve: 1, technique: 'ok', restActualSec: 60 });
  expect(sets[2]).toMatchObject({ id: 'e1s2', setType: 'working', completion: 'completed', actualReps: 9, loadKg: 4, repsInReserve: 0, technique: 'good' });
  expect(sets[4]?.id).toMatch(/^e1s3\+/);
  expect(sets.slice(3).every((s) => s.completion === 'skipped' && s.actualReps === undefined)).toBe(true);
  expect(record.steps.filter((s) => s.type === 'timed').every((s) => s.completion === 'completed')).toBe(true);
  expect(await repository.get('checkpoints', 'active')).toBeUndefined();
  // The first set reads the whole description; the rest before a set of the same exercise only names it.
  expect(device.spoken.find((s) => s.startsWith('Напад с дъмбели.'))).toMatch(/^Напад с дъмбели\. Серия 1 от 1\. .{40,}/);
  expect(device.spoken).toContain('Почивка. Следва Напад с дъмбели, серия 1 от 3.');
  await unmount(tree);
});

test('skipping the rest of an exercise marks its sets skipped and introduces the next exercise in the rest', async () => {
  const alerts = captureAlerts();
  const { repository } = await seed(gymProfile());
  const device = fakeDevice('2027-01-04T08:00:00Z');
  const tree = await renderApp(repository, device);
  const root = tree.root;
  await beginTodaysStrength(root);

  await press(root, 'Пропусни упражнението');
  expect(alerts.at(-1)?.message).toBe('Оставащите 4 серии на „Напад с дъмбели“ ще бъдат отбелязани като пропуснати.');
  await choose(alerts.at(-1), 'Пропусни упражнението');
  expect(texts(root)).toEqual(expect.arrayContaining(['Следва', 'Избутване от пейка с дъмбели', 'Готов/а си за следващата серия']));
  expect(device.spoken.at(-1)).toMatch(/^Почивка\. Следва Избутване от пейка с дъмбели, серия 1 от 1\. .{40,}/);
  await press(root, 'Следваща серия');
  expect(texts(root)).toContain('Избутване от пейка с дъмбели');
  await unmount(tree);
});

test('a confirmed stop after one set saves a stopped record with that set, the reason and no cool-down', async () => {
  const alerts = captureAlerts();
  const { repository } = await seed(gymProfile());
  const device = fakeDevice('2027-01-04T08:00:00Z');
  const tree = await renderApp(repository, device);
  const root = tree.root;
  await beginTodaysStrength(root);

  device.advance(30_000);
  await press(root, 'Завърши серия');
  await press(root, 'Следваща серия');
  await press(root, 'Стоп');
  expect(alerts.at(-1)).toMatchObject({ title: 'Стоп', message: 'Да спрем ли тренировката? Изпълненото досега ще се запише.' });
  await choose(alerts.at(-1), 'Отказ');
  expect(texts(root)).toContain('Завърши серия');
  await press(root, 'Стоп');
  await choose(alerts.at(-1), 'Стоп');

  expect(texts(root)).toEqual(expect.arrayContaining(['Как мина?', 'Защо спря?']));
  expect(texts(root)).not.toContain('Разпускане');
  await press(root, '7');
  await press(root, 'Приемлива');
  await press(root, 'Без дискомфорт');
  await press(root, 'Умора');
  await press(root, 'Запази тренировката');
  expect(texts(root)).toContain('Тренировката е записана.');

  const [record] = await repository.listAll('sessions');
  if (!record) throw new Error('no session saved');
  expect(record).toMatchObject({
    state: 'stopped',
    elapsedMs: 30_000,
    activeMs: 30_000,
    feedback: { effort: 7, technique: 'ok', discomfort: 'none', stopReason: 'fatigue' },
  });
  const sets = setSteps(record);
  expect(sets[0]).toMatchObject({ id: 'e1w', completion: 'completed', actualReps: 6, loadKg: 0 });
  expect(sets.slice(1).every((s) => s.completion === 'skipped')).toBe(true);
  expect(record.steps.filter((s) => s.type === 'timed' && s.kind === 'cooldown').every((s) => s.completion === 'skipped')).toBe(true);
  await unmount(tree);
});
