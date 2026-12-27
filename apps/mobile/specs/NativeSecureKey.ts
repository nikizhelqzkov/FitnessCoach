import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /** Hex-encoded 256-bit database key, generated once and wrapped by an Android Keystore key. */
  getOrCreateDatabaseKey(): Promise<string>;
  deleteDatabaseKey(): Promise<void>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FcSecureKey');
