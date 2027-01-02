import { TvScreen } from '@fc/app';
import React from 'react';
import { AndroidVideoSurface } from './video';

/** Root of the `FitnessCoachTv` surface shown on a TV by the display module. */
export function TvApp() {
  return <TvScreen video={AndroidVideoSurface} />;
}
