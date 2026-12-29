import { localize, type ExerciseCard } from '@fc/contracts';
import { videoFor } from '@fc/content';
import React, { createContext, useContext } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { useI18n } from '../i18n';
import { useDemoMedia } from '../state';
import { colors, spacing, type } from '../theme';
import { ExerciseFigure } from './ExerciseFigure';

export interface VideoSurfaceProps {
  /** File name inside the bundled `video/` media folder. */
  file: string;
  paused: boolean;
  style: StyleProp<ViewStyle>;
  accessibilityLabel: string;
}

/** Platform video player (Android native view, <video> on the web); absent → illustrations only. */
export type VideoSurface = React.ComponentType<VideoSurfaceProps>;

const VideoSurfaceContext = createContext<VideoSurface | undefined>(undefined);
export const VideoSurfaceProvider = VideoSurfaceContext.Provider;

const MAX_VIDEO_WIDTH = 520;
const MAX_VIDEO_SCREEN_SHARE = 0.45;

export function ExerciseDemo({ card, size, animated = true }: Readonly<{ card: ExerciseCard; size: number; animated?: boolean }>) {
  const { t, locale } = useI18n();
  const Surface = useContext(VideoSurfaceContext);
  const preference = useDemoMedia();
  const window = useWindowDimensions();
  const video = videoFor(card.id);
  const name = localize(card.name, locale);
  if (!Surface || !video || preference !== 'video') {
    return <ExerciseFigure media={card.media} size={size} animated={animated} label={t('screens.exercise.illustration', { name })} />;
  }
  const maxWidth = Math.min(window.width - spacing.l * 2, MAX_VIDEO_WIDTH);
  const scale = Math.min(maxWidth / video.width, (window.height * MAX_VIDEO_SCREEN_SHARE) / video.height);
  return (
    <View style={styles.wrap}>
      <View style={styles.video}>
        <Surface
          file={video.file}
          paused={!animated}
          style={{ width: Math.round(video.width * scale), height: Math.round(video.height * scale) }}
          accessibilityLabel={t('media.videoLabel', { name })}
        />
      </View>
      <Text style={styles.caption}>
        {t('media.credit', { author: video.author, license: video.license, source: t(`media.sources.${video.source}`) })}
      </Text>
      {video.status !== 'reviewed' && <Text style={styles.caption}>{t('media.draft')}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: spacing.xs },
  video: { borderRadius: 12, overflow: 'hidden', backgroundColor: colors.border },
  caption: { fontSize: type.small, color: colors.textMuted, textAlign: 'center' },
});
