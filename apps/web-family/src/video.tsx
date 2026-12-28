import type { VideoSurfaceProps } from '@fc/app';
import React, { useEffect, useRef, type CSSProperties } from 'react';
import { View } from 'react-native';
import { videoSources } from './videoFile';

const fill: CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', display: 'block' };

export function WebVideoSurface({ file, paused, style, accessibilityLabel }: Readonly<VideoSurfaceProps>) {
  const ref = useRef<HTMLVideoElement>(null);
  const sources = videoSources(import.meta.env.BASE_URL, file);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (paused) {
      el.pause();
      return;
    }
    // Autoplay can still be refused (e.g. Low Power Mode); then the user starts the clip with the native controls.
    el.play().catch(() => {
      el.controls = true;
    });
  }, [paused, sources?.src]);

  if (!sources) return null;
  return (
    <View style={style} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <video
        ref={ref}
        src={sources.src}
        poster={sources.poster}
        muted
        loop
        playsInline
        autoPlay={!paused}
        preload="metadata"
        aria-hidden
        style={fill}
      />
    </View>
  );
}
