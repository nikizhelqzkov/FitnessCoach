import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  isWatchConnected(): Promise<boolean>;
  /** Sends one protocol message (JSON) to every connected watch; false when none received it. */
  send(path: string, json: string): Promise<boolean>;
  /** While listening, watch messages are emitted; otherwise final results are kept for `takePending`. */
  setListening(on: boolean): void;
  /** Messages kept while the app was not listening, oldest first; the store is emptied. */
  takePending(): Promise<string[]>;
  readonly onMessage: CodegenTypes.EventEmitter<string>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FcWearBridge');
