import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import { fakeDevice, press, renderApp, seed, texts, unmount } from '../test-utils/harness';

test('"Промени днес": 15 → 30 min and a light day rebuild only today as a new plan revision; the profile is untouched', async () => {
  const profile = makeProfile();
  const { repository } = await seed(profile);
  const tree = await renderApp(repository, fakeDevice('2027-01-04T08:00:00Z'));
  const root = tree.root;
  const [planBefore] = await repository.listAll('plans');
  const profileBefore = await repository.get('profiles', profile.id);
  if (!planBefore || !profileBefore) throw new Error('seed missing');
  expect(texts(root)).toContain('Пн · Базова сила · 15 мин');

  await press(root, 'Промени днес');
  expect(texts(root)).toEqual(expect.arrayContaining(['Промени само днешната тренировка', 'Профилът и останалите дни остават същите.']));
  await press(root, '30 мин');
  await press(root, 'Лек ден');
  await press(root, 'Приложи');

  const shown = texts(root);
  expect(shown).toEqual(
    expect.arrayContaining([
      'Пн · Базова сила · 30 мин',
      'Лек ден – за възстановяване.',
      'Променено само за днес – профилът и останалите дни са без промяна.',
      'Промени днес',
      'Започни тренировката',
    ]),
  );
  expect(shown).not.toContain('Пн · Базова сила · 15 мин');
  expect(shown).not.toContain('Промени само днешната тренировка');

  const plans = await repository.listAll('plans');
  expect(plans).toHaveLength(1);
  const planAfter = plans[0];
  expect(planAfter?.revision).toBe(planBefore.revision + 1);
  expect(planAfter?.days[0]).toMatchObject({ date: '2027-01-04', plannedMinutes: 30, locationId: 'home', workout: { intensity: 'light' } });
  expect(planAfter?.days[0]?.flags).toContain('changed_today');
  expect(planAfter?.days.slice(1)).toEqual(planBefore.days.slice(1));
  expect(await repository.get('profiles', profile.id)).toEqual(profileBefore);
  expect(profileBefore).toEqual(profile);
  await unmount(tree);
});
