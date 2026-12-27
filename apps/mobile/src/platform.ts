import type { SessionPlatform } from '@fc/app';
import NativeSessionSupport from '../specs/NativeSessionSupport';

export const androidPlatform: SessionPlatform = {
  monotonicNow: () => NativeSessionSupport.monotonicNow(),
  speak: (text) => NativeSessionSupport.speak(text),
  beep: (kind) => NativeSessionSupport.beep(kind),
  vibrate: (ms) => NativeSessionSupport.vibrate(ms),
  keepAwake: (on) => NativeSessionSupport.keepAwake(on),
  speechAvailable: () => NativeSessionSupport.speechAvailable(),
};
