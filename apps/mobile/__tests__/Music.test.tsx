import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import type { MusicControl, MusicKey } from '@fc/app';
import { I18nProvider } from '../../../packages/app/src/i18n';
import { DocumentPortsProvider } from '../../../packages/app/src/documentPorts';
import { MusicBar } from '../../../packages/app/src/components/MusicBar';

type Node = ReactTestRenderer.ReactTestInstance;
const label = (n: Node) => [].concat(n.props.children).join('');

async function render(music?: MusicControl) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider locale="bg">
        <DocumentPortsProvider value={{ music }}>
          <MusicBar />
        </DocumentPortsProvider>
      </I18nProvider>,
    );
  });
  return tree.root;
}

async function press(root: Node, match: (n: Node) => boolean) {
  const target = root.findAll((n) => typeof n.props.onPress === 'function' && match(n)).at(-1);
  if (!target) throw new Error('nothing to press');
  await ReactTestRenderer.act(async () => target.props.onPress());
}

function fakeMusic(hasPlayer: boolean) {
  const pressed: MusicKey[] = [];
  const music: MusicControl = { openPlayer: async () => hasPlayer, press: (key) => pressed.push(key) };
  return { music, pressed };
}

test('media keys reach the music port', async () => {
  const { music, pressed } = fakeMusic(true);
  const root = await render(music);
  for (const name of ['Предишна песен', 'Пусни или спри музиката', 'Следваща песен']) {
    await press(root, (n) => n.props.accessibilityLabel === name);
  }
  expect(pressed).toEqual(['previous', 'play_pause', 'next']);
});

test('a device without a music app gets an explanation', async () => {
  const root = await render(fakeMusic(false).music);
  await press(root, (n) => n.findAllByType(Text).some((t) => label(t) === '🎵 Отвори музика'));
  expect(root.findAllByType(Text).map(label)).toContain('Няма приложение за музика на това устройство.');
});

test('the bar is hidden where the platform cannot control music', async () => {
  const root = await render();
  expect(root.findAllByType(Text)).toHaveLength(0);
});
