import type { MusicControl } from '@fc/app';
import NativeMusic from '../specs/NativeMusic';

export const androidMusic: MusicControl = {
  openPlayer: () => NativeMusic.openPlayer(),
  press: (key) => NativeMusic.press(key),
};
