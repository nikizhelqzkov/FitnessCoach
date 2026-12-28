import type { SessionRecord } from '@fc/contracts';
import session from '../../../packages/contracts/fixtures/session.strength.v1.json';
import { fakeDevice, gymProfile, press, renderApp, seed, setSteps, tap, texts, unmount } from '../test-utils/harness';

const PROPOSAL = 'Предложение за следващите тренировки';

test('a saved set corrected 10 → 8 reps on the same day updates the record in place; the new proposal is shown, not applied', async () => {
  const { repository } = await seed(gymProfile());
  const original = session as SessionRecord;
  await repository.save('sessions', original);
  const tree = await renderApp(repository, fakeDevice('2027-01-05T18:00:00Z'));
  const root = tree.root;
  // Opening the app on the 5th may concretise the next week; that is the plan the edit must leave alone.
  const plansBefore = await repository.listAll('plans');

  await press(root, 'Напредък');
  expect(texts(root)).toContain('2027-01-05 · Цяло тяло A');
  await press(root, 'Подробности');
  expect(texts(root)).toEqual(
    expect.arrayContaining([
      'Общо 10 повторения · обем 200 kg',
      'Гребане на долен скрипец · серия 1',
      '10 повт. × 20 kg · RIR 3 · техника: Добра',
      'Повторенията и тежестта могат да се поправят до края на деня, в който е тренировката.',
    ]),
  );
  expect(texts(root)).not.toContain(PROPOSAL);

  await press(root, 'Редактирай');
  await tap(root, 'Повторения −', 2);
  await press(root, 'Запази');
  expect(texts(root)).toEqual(
    expect.arrayContaining([
      'Серията е обновена. Отчетът и предложението са преизчислени.',
      'Общо 8 повторения · обем 160 kg',
      '8 повт. × 20 kg · RIR 3 · техника: Добра',
      PROPOSAL,
      'Запазваме нивото – критериите за промяна още не са изпълнени.',
    ]),
  );
  const saved = await repository.listAll('sessions');
  expect(saved).toHaveLength(1);
  const fixed = saved[0];
  if (!fixed) throw new Error('session lost');
  expect(fixed.sessionId).toBe(original.sessionId);
  expect(fixed.updatedAtUtc).toBe('2027-01-05T18:00:00.000Z');
  expect(fixed.updatedAtUtc).not.toBe(original.updatedAtUtc);
  expect(setSteps(fixed)[0]).toMatchObject({ id: 'e1s1', completion: 'completed', actualReps: 8, loadKg: 20 });
  expect({ ...fixed, steps: [], updatedAtUtc: '' }).toEqual({ ...original, steps: [], updatedAtUtc: '' });
  expect(await repository.listAll('plans')).toEqual(plansBefore);

  // Below the target range the proposal becomes a step back – still only a proposal here.
  await press(root, 'Редактирай');
  await tap(root, 'Повторения −');
  await press(root, 'Запази');
  expect(texts(root)).toEqual(
    expect.arrayContaining(['Общо 7 повторения · обем 140 kg', 'Последната тренировка беше трудна. Връщаме една стъпка назад.']),
  );
  expect(texts(root)).not.toContain('Запазваме нивото – критериите за промяна още не са изпълнени.');
  expect(await repository.listAll('plans')).toEqual(plansBefore);
  await unmount(tree);
});
