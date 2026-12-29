import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Linking, Text } from 'react-native';
import { AppStateProvider, I18nProvider, MemoryStorage, Repository, type Clock } from '@fc/app';
import { ExerciseDetailScreen } from '../../../packages/app/src/screens/ExerciseScreens';

const clock: Clock = { nowUtcMs: () => Date.parse('2027-01-04T08:00:00Z'), timezone: () => 'Europe/Sofia' };

async function renderExercise(id: string) {
  const repository = new Repository(new MemoryStorage());
  await repository.save('profiles', makeProfile());
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider locale="bg">
        <AppStateProvider repository={repository} clock={clock}>
          <ExerciseDetailScreen id={id} onOpen={() => undefined} />
        </AppStateProvider>
      </I18nProvider>,
    );
  });
  return tree;
}

const texts = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root.findAllByType(Text).map((n) => [].concat(n.props.children).join(''));

async function press(tree: ReactTestRenderer.ReactTestRenderer, label: string) {
  const button = tree.root
    .findAll((n) => typeof n.props.onPress === 'function' && n.findAllByType(Text).some((t) => [].concat(t.props.children).join('') === label))
    .at(-1);
  if (!button) throw new Error(label);
  await ReactTestRenderer.act(async () => button.props.onPress());
  await ReactTestRenderer.act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

test('opens the YouTube demonstration outside the app for an exercise without a bundled clip', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const tree = await renderExercise('bw.glute_bridge');
  expect(texts(tree)).toContain('PureGym · „How To Do A Glute Bridge“');
  expect(texts(tree)).toContain('Отваря се извън приложението и иска интернет.');
  await press(tree, '▶ Гледай в YouTube');
  expect(openURL).toHaveBeenCalledWith('https://www.youtube.com/watch?v=tqp5XQPpTxY');
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('shows a message when no app can open the link', async () => {
  jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no handler'));
  const tree = await renderExercise('bw.dead_bug');
  await press(tree, '▶ Гледай в YouTube');
  expect(texts(tree)).toContain('Връзката не може да се отвори. Провери дали има браузър или YouTube.');
  await ReactTestRenderer.act(async () => tree.unmount());
});

test('offers no external link where the app ships its own clip', async () => {
  const tree = await renderExercise('bw.pushup');
  expect(texts(tree)).not.toContain('▶ Гледай в YouTube');
  await ReactTestRenderer.act(async () => tree.unmount());
});
