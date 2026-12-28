import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /** Storage Access Framework "create document"; resolves false when the user cancels. */
  save(fileName: string, mime: string, content: string): Promise<boolean>;
  /** Storage Access Framework "open document" as UTF-8 text (max 20 MB); resolves null when the user cancels. */
  open(mime: string): Promise<string | null>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FcFiles');
