import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /** Opens the default music app; resolves false when the device has none. */
  openPlayer(): Promise<boolean>;
  /** Sends a media key (play_pause, next, previous) to whichever app is playing. */
  press(key: string): void;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FcMusic');
