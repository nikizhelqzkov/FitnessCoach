import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /** Opens the system screen-casting settings; resolves false when the device has none. */
  openCastSettings(): Promise<boolean>;
  /** Whether a TV or monitor that can show a second screen is connected. */
  isConnected(): Promise<boolean>;
  /** Shows (true) or removes (false) the `FitnessCoachTv` surface on the connected screen. */
  present(on: boolean): void;
  readonly onDisplayChange: CodegenTypes.EventEmitter<boolean>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FcDisplay');
