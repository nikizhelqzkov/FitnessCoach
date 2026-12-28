import type { VideoSurfaceProps } from '@fc/app';
import React from 'react';
import FcVideoView from '../specs/FcVideoViewNativeComponent';

export function AndroidVideoSurface({ file, paused, style, accessibilityLabel }: Readonly<VideoSurfaceProps>) {
  return <FcVideoView asset={file} paused={paused} style={style} accessible accessibilityLabel={accessibilityLabel} />;
}
