import type { ExternalDisplay } from '@fc/app';
import NativeDisplay from '../specs/NativeDisplay';

export const androidDisplay: ExternalDisplay = {
  openCastSettings: () => NativeDisplay.openCastSettings(),
  isConnected: () => NativeDisplay.isConnected(),
  onChange: (listener) => {
    const subscription = NativeDisplay.onDisplayChange(listener);
    return () => subscription.remove();
  },
  present: (on) => NativeDisplay.present(on),
};
