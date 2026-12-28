import type { SessionCheckpoint } from '@fc/contracts';
import type { Repository } from '@fc/app';
import {
  MIN,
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
} from '../test-utils/harness';

const BANNER = 'Имаш незавършена тренировка';

afterEach(() => jest.restoreAllMocks());

/** Starts today's strength session, does one set after 3 minutes, then the process dies. */
async function leaveUnfinishedSession(repository: Repository): Promise<SessionCheckpoint> {
  const device = fakeDevice('2027-01-04T08:00:00Z', 1_000);
  const tree = await renderApp(repository, device);
  const root = tree.root;
  await press(root, 'Започни тренировката');
  await press(root, 'Нормално');
  await press(root, 'Започни');
  await skipUntil(root, 'Завърши серия');
  device.advance(3 * MIN);
  await tap(root, 'Повторения +', 2);
  await press(root, 'Завърши серия');
  await press(root, 'Следваща серия');
  const cp = await repository.get('checkpoints', 'active');
  if (!cp) throw new Error('no checkpoint written');
  expect(cp).toMatchObject({ phase: 'sets', localDate: '2027-01-04', savedMono: 181_000, updatedAtUtc: '2027-01-04T08:03:00.000Z' });
  expect(cp.strength?.runtime).toMatchObject({ state: 'running', index: 1, phase: 'work' });
  await unmount(tree);
  expect(await repository.get('checkpoints', 'active')).toEqual(cp);
  return cp;
}

test('"Продължи" on the resume banner continues after process death; the dead time is counted as a pause', async () => {
  const alerts = captureAlerts();
  const { repository } = await seed(gymProfile());
  const cp = await leaveUnfinishedSession(repository);

  // New process: the monotonic clock restarted near zero while 10 minutes of wall time passed.
  const device = fakeDevice('2027-01-04T08:13:00Z', 500);
  const tree = await renderApp(repository, device);
  const root = tree.root;
  expect(texts(root)).toEqual(
    expect.arrayContaining([BANNER, 'Започната на 2027-01-04. Времето, докато приложението беше затворено, се отчита като пауза.']),
  );
  expect(texts(root)).not.toContain('Започни тренировката');
  expect(texts(root)).not.toContain('Свободна тренировка');

  await press(root, 'Продължи');
  expect(texts(root)).toEqual(
    expect.arrayContaining([
      'На пауза',
      'Продължаваш оттам, докъдето беше стигнал/а. Времето, докато приложението беше затворено, е отчетено като пауза.',
    ]),
  );
  expect(texts(root)).not.toContain('Завърши серия');
  await press(root, 'Продължи');
  expect(texts(root)).not.toContain('На пауза');
  expect(texts(root)).toContain('Серия 1 от 3 · цел 8–12 на страна');

  device.advance(MIN);
  await press(root, 'Стоп');
  await choose(alerts.at(-1), 'Стоп');
  await press(root, '5');
  await press(root, 'Добра');
  await press(root, 'Без дискомфорт');
  await press(root, 'Нямах време');
  await press(root, 'Запази тренировката');
  expect(texts(root)).toContain('Тренировката е записана.');

  const saved = await repository.listAll('sessions');
  expect(saved).toHaveLength(1);
  const record = saved[0];
  if (!record) throw new Error('no session saved');
  // 3 min before the crash + 1 min after it are work; the 10 dead minutes are not.
  expect(record).toMatchObject({
    sessionId: cp.sessionId,
    startedAtUtc: '2027-01-04T08:00:00.000Z',
    planDate: '2027-01-04',
    state: 'stopped',
    elapsedMs: 14 * MIN,
    pausedMs: 10 * MIN,
    activeMs: 4 * MIN,
    feedback: { stopReason: 'time' },
  });
  expect(setSteps(record)[0]).toMatchObject({ id: 'e1w', completion: 'completed', actualReps: 8 });
  expect(setSteps(record).slice(1).every((s) => s.completion === 'skipped')).toBe(true);
  expect(await repository.get('checkpoints', 'active')).toBeUndefined();
  await unmount(tree);
});

test('"Откажи" on the resume banner asks first, then drops the unfinished session for good', async () => {
  const alerts = captureAlerts();
  const { repository } = await seed(gymProfile());
  await leaveUnfinishedSession(repository);

  const tree = await renderApp(repository, fakeDevice('2027-01-04T08:13:00Z', 500));
  const root = tree.root;
  await press(root, 'Откажи');
  expect(alerts.at(-1)).toMatchObject({ title: 'Откажи', message: 'Незавършената тренировка ще бъде изтрита без запис. Сигурен/а ли си?' });
  await choose(alerts.at(-1), 'Отказ');
  expect(texts(root)).toContain(BANNER);
  expect(await repository.get('checkpoints', 'active')).toBeDefined();

  await press(root, 'Откажи');
  await choose(alerts.at(-1), 'Откажи');
  expect(texts(root)).not.toContain(BANNER);
  expect(texts(root)).toContain('Започни тренировката');
  expect(await repository.get('checkpoints', 'active')).toBeUndefined();
  expect(await repository.listAll('sessions')).toEqual([]);
  await unmount(tree);

  const again = await renderApp(repository, fakeDevice('2027-01-04T08:20:00Z', 200));
  expect(texts(again.root)).not.toContain(BANNER);
  expect(texts(again.root)).toContain('Започни тренировката');
  await unmount(again);
});
