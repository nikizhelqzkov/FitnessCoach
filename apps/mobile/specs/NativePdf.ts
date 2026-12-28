import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /** Renders the HTML in an off-screen WebView (no JavaScript, no file access) and opens the system print dialog on A4. */
  print(html: string, jobName: string): Promise<void>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FcPdf');
