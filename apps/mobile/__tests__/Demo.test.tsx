import { getExercise } from '@fc/content';
import type { VideoAsset } from '@fc/contracts';
import { makeProfile } from '../../../packages/planner/src/test-fixtures';
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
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
  source: 'commons',
  title: 'March in place.webm',
  author: 'Jane Doe',
  license: 'CC BY-SA 4.0',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:March_in_place.webm',
  startMs: 2000,
  width: 1280,
  height: 720,
  durationMs: 8000,
  sha256: 'a'.repeat(64),
  status: 'draft',
};

const mockPortrait: VideoAsset = {
  ...mockClip,
  exerciseId: 'm.lat_pulldown',
  file: 'm.lat_pulldown.mp4',
  source: 'pixabay',
  author: 'John Roe',
  license: 'Pixabay Content License',
  width: 720,
  height: 1280,
};

jest.mock('@fc/content', () => ({
  ...jest.requireActual('@fc/content'),
  videoFor: (id: string) => ({ 'bw.march': mockClip, 'm.lat_pulldown': mockPortrait })[id],
}));

const clock: Clock = { nowUtcMs: () => Date.parse('2027-01-04T08:00:00Z'), timezone: () => 'Europe/Sofia' };

function FakeSurface({ file, style }: Readonly<VideoSurfaceProps>) {
  return <View testID={`video:${file}`} style={style} />;
}

async function renderDemo(id: string, demoMedia: 'video' | 'illustration', surface = true) {
  const repository = new Repository(new MemoryStorage());
  await repository.save('profiles', makeProfile({ preferences: { demoMedia, voiceGuide: 'full' } }));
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
  const box = StyleSheet.flatten(videos[0]?.props.style) as { width: number; height: number } | undefined;
  await ReactTestRenderer.act(async () => tree.unmount());
  return { videos: videos.length, captions, box };
}

test('shows the real clip with author, licence and review state when video is preferred', async () => {
  const r = await renderDemo('bw.march', 'video');
  expect(r.videos).toBeGreaterThan(0);
  expect(r.captions).toContain('Jane Doe · CC BY-SA 4.0 · Wikimedia Commons, откъс');
  expect(r.captions).toContain('Очаква преглед от треньор');
});

test('keeps a portrait clip within 45% of the screen height and its aspect ratio', async () => {
  const { box, captions } = await renderDemo('m.lat_pulldown', 'video');
  expect(box?.height).toBeLessThanOrEqual(Dimensions.get('window').height * 0.45);
  expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(720 / 1280, 2);
  expect(captions).toContain('John Roe · Pixabay Content License · Pixabay, откъс');
});

test('falls back to the illustration when the user prefers it, no clip exists or the platform has no player', async () => {
  expect((await renderDemo('bw.march', 'illustration')).videos).toBe(0);
  expect((await renderDemo('bw.pushup', 'video')).videos).toBe(0);
  expect((await renderDemo('bw.march', 'video', false)).videos).toBe(0);
});
