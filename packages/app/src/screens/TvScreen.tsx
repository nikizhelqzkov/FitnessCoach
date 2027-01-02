import { localize, type ExerciseCard } from '@fc/contracts';
import { getExercise, videoFor } from '@fc/content';
import React, { useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import type { VideoSurface } from '../components/ExerciseDemo';
import { ExerciseFigure } from '../components/ExerciseFigure';
import { ProgressRing } from '../components/ProgressRing';
import { I18nProvider, useI18n } from '../i18n';
import { colors, phaseColors, radius, spacing, type Phase } from '../theme';
import { useTvFrame, type TvFrame } from '../tv';

interface Box {
  width: number;
  height: number;
}

const LABEL_KEY: Partial<Record<Phase, string>> = { set: 'stepKinds.work', set_rest: 'session.restTimer' };

function Demo({ card, size, frame, Surface }: Readonly<{ card: ExerciseCard; size: number; frame: TvFrame; Surface?: VideoSurface | undefined }>) {
  const { t, locale } = useI18n();
  const name = localize(card.name, locale);
  const video = frame.demo === 'video' && Surface ? videoFor(card.id) : undefined;
  if (!Surface || !video) {
    return <ExerciseFigure media={card.media} size={size} animated={frame.moving} label={t('screens.exercise.illustration', { name })} />;
  }
  const scale = Math.min(size / video.width, size / video.height);
  return (
    <View style={styles.demo}>
      <View style={styles.video}>
        <Surface
          file={video.file}
          paused={!frame.moving}
          style={{ width: Math.round(video.width * scale), height: Math.round(video.height * scale) }}
          accessibilityLabel={t('media.videoLabel', { name })}
        />
      </View>
      <Text style={styles.credit}>
        {t('media.credit', { author: video.author, license: video.license, source: t(`media.sources.${video.source}`) })}
      </Text>
    </View>
  );
}

function Live({ frame, box, Surface }: Readonly<{ frame: TvFrame; box: Box; Surface?: VideoSurface | undefined }>) {
  const { t, locale } = useI18n();
  const tint = phaseColors[frame.phase];
  const shownId = frame.exerciseId ?? frame.nextExerciseId;
  const card = shownId ? getExercise(shownId) : undefined;
  const upNext = frame.exerciseId === undefined && card !== undefined;
  const next = frame.exerciseId && frame.nextExerciseId ? getExercise(frame.nextExerciseId) : undefined;
  // One unit is 1 % of the TV height, so the view fits any TV size and density.
  const u = box.height / 100;
  const demoSize = Math.min(80 * u, box.width * 0.42);
  const ring = Math.min(40 * u, box.width * 0.3);
  const caption = [styles.caption, { fontSize: 5.5 * u }];
  return (
    <View style={[styles.live, { backgroundColor: tint.soft, padding: 4 * u, gap: 4 * u }]}>
      <View style={styles.half}>{card && <Demo card={card} size={demoSize} frame={frame} Surface={Surface} />}</View>
      <View style={[styles.half, { gap: 2.5 * u }]}>
        <View style={[styles.pill, { backgroundColor: tint.strong, paddingVertical: u, paddingHorizontal: 4 * u }]}>
          <Text style={[styles.pillText, { fontSize: 6 * u }]}>{t(LABEL_KEY[frame.phase] ?? `stepKinds.${frame.phase}`)}</Text>
        </View>
        {frame.clock !== undefined && (
          <ProgressRing size={ring} stroke={Math.max(6, ring * 0.06)} progress={frame.progress ?? 0} color={tint.strong}>
            <Text style={[styles.clock, { fontSize: Math.round(ring * 0.26) }]}>{frame.clock}</Text>
          </ProgressRing>
        )}
        {upNext && <Text style={caption}>{t('session.upNext')}</Text>}
        {card && <Text style={[styles.name, { fontSize: 8 * u }]}>{localize(card.name, locale)}</Text>}
        {frame.caption ? <Text style={caption}>{frame.caption}</Text> : null}
        {next && <Text style={caption}>{t('session.next', { name: localize(next.name, locale) })}</Text>}
        {frame.paused && <Text style={[styles.paused, { color: tint.strong, fontSize: 7 * u }]}>{t('tv.paused')}</Text>}
      </View>
    </View>
  );
}

function Idle({ box }: Readonly<{ box: Box }>) {
  const { t } = useI18n();
  const u = box.height / 100;
  return (
    <View style={[styles.idle, { gap: 3 * u }]}>
      <Text style={[styles.brand, { fontSize: 14 * u }]}>{t('app.name')}</Text>
      <Text style={[styles.caption, { fontSize: 5.5 * u }]}>{t('tv.idle')}</Text>
    </View>
  );
}

/** Root of the second screen (TV): follows the running session through the shared feed. */
export function TvScreen({ video }: Readonly<{ video?: VideoSurface }>) {
  const frame = useTvFrame();
  const [box, setBox] = useState<Box>({ width: 960, height: 540 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setBox({ width, height });
  };
  return (
    <I18nProvider locale={frame?.locale ?? 'bg'}>
      <View style={styles.root} onLayout={onLayout}>
        {frame ? <Live frame={frame} box={box} Surface={video} /> : <Idle box={box} />}
      </View>
    </I18nProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  live: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  half: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  demo: { alignItems: 'center', gap: spacing.xs },
  video: { borderRadius: radius.m, overflow: 'hidden', backgroundColor: colors.border },
  credit: { fontSize: 12, color: colors.textMuted, textAlign: 'center' },
  pill: { borderRadius: radius.pill },
  pillText: { color: colors.onPrimary, fontWeight: '800', letterSpacing: 1 },
  clock: { fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  name: { fontWeight: '800', color: colors.text, textAlign: 'center' },
  caption: { color: colors.textMuted, textAlign: 'center' },
  paused: { fontWeight: '800' },
  idle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  brand: { fontWeight: '800', color: colors.primary },
});
