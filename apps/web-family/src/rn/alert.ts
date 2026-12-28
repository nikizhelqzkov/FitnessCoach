import type { AlertButton } from 'react-native';

export interface BrowserDialogs {
  alert(message: string): void;
  confirm(message: string): boolean;
}

/** React Native `Alert.alert` on top of the browser's blocking dialogs (react-native-web's Alert does nothing). */
export function showAlert(dialogs: BrowserDialogs, title: string, message?: string, buttons: readonly AlertButton[] = []): void {
  const text = message ? `${title}\n\n${message}` : title;
  const cancel = buttons.find((b) => b.style === 'cancel');
  const action = buttons.find((b) => b.style !== 'cancel');
  if (!cancel || !action) {
    dialogs.alert(text);
    (action ?? cancel)?.onPress?.();
    return;
  }
  (dialogs.confirm(text) ? action : cancel).onPress?.();
}

export const Alert = {
  alert: (title: string, message?: string, buttons?: readonly AlertButton[]) => showAlert(globalThis.window, title, message, buttons),
};
