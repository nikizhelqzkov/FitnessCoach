import { getExercise } from '@fc/content';
import type { VideoAsset } from '@fc/contracts';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text, View } from 'react-native';
import {
  AppStateProvider,
  ExerciseDemo,
  I18nProvider,
  MemoryStorage,
  Repository,
  VideoSurfaceProvider,
  type Clock,
  type VideoSurfaceProps,
} from '@fc/app';

const mockClip: VideoAsset = {
  exerciseId: 'bw.march',
  file: 'bw.march.mp4',
  poster: 'bw.march.jpg',
  trainer: 'f',
  model: 'Wan-AI/Wan2.2-TI2V-5B-Diffusers',
  license: 'Apache-2.0',
  seed: 1,
  width: 832,
  height: 480,
  durationMs: 3375,
  sha256: 'a'.repeat(64),
  generatedAtUtc: '2026-12-28T00:00:00.000Z',
  status: 'draft',
};

jest.mock('@fc/content', () => ({
  ...jest.requireActual('@fc/content'),
  videoFor: (id: string) => (id === 'bw.march' ? mockClip : undefined),
}));

const clock: Clock = { nowUtcMs: () => Date.parse('2027-01-04T08:00:00Z'), timezone: () => 'Europe/Sofia' };

function FakeSurface({ file }: Readonly<VideoSurfaceProps>) {
  return <View testID={`video:${file}`} />;
}

async function renderDemo(id: string, demoMedia: 'video' | 'illustration', surface = true) {
  const repository = new Repository(new MemoryStorage());
  await repository.save('profiles', makeProfile({ preferences: { demoMedia } }));
  const card = getExercise(id);
  if (!card) throw new Error(id);
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider locale="bg">
        <AppStateProvider repository={repository} clock={clock}>
          <VideoSurfaceProvider value={surface ? FakeSurface : undefined}>
            <ExerciseDemo card={card} size={200} animated={false} />
          </VideoSurfaceProvider>
        </AppStateProvider>
      </I18nProvider>,
    );
  });
  const videos = tree.root.findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('video:'));
  const captions = tree.root.findAllByType(Text).map((n) => [].concat(n.props.children).join(''));
  await ReactTestRenderer.act(async () => tree.unmount());
  return { videos: videos.length, captions };
}

test('shows the AI clip with a transparency label when video is preferred', async () => {
  const r = await renderDemo('bw.march', 'video');
  expect(r.videos).toBeGreaterThan(0);
  expect(r.captions).toContain('AI видео с въображаем човек · очаква преглед от треньор');
});

test('falls back to the illustration when the user prefers it, no clip exists or the platform has no player', async () => {
  expect((await renderDemo('bw.march', 'illustration')).videos).toBe(0);
  expect((await renderDemo('bw.pushup', 'video')).videos).toBe(0);
  expect((await renderDemo('bw.march', 'video', false)).videos).toBe(0);
});
