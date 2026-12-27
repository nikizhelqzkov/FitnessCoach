import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /** SystemClock.elapsedRealtime – monotonic and keeps counting during deep sleep. */
  monotonicNow(): number;
  speak(text: string): void;
  beep(kind: string): void;
  vibrate(ms: number): void;
  keepAwake(on: boolean): void;
  speechAvailable(): Promise<boolean>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FcSessionSupport');
