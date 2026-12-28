import { describe, expect, it, vi } from 'vitest';
import { showAlert, type BrowserDialogs } from './alert';

function dialogs(answer: boolean) {
  const shown: string[] = [];
  const port: BrowserDialogs = {
    alert: (m) => void shown.push(`alert:${m}`),
    confirm: (m) => {
      shown.push(`confirm:${m}`);
      return answer;
    },
  };
  return { port, shown };
}

describe('web Alert', () => {
  const stop = () => [
    { text: 'Отказ', style: 'cancel' as const, onPress: vi.fn() },
    { text: 'Стоп', style: 'destructive' as const, onPress: vi.fn() },
  ];

  it('runs the destructive action only after the user confirms', () => {
    const buttons = stop();
    const yes = dialogs(true);
    showAlert(yes.port, 'Стоп', 'Да спрем ли?', buttons);
    expect(yes.shown).toEqual(['confirm:Стоп\n\nДа спрем ли?']);
    expect(buttons[1]?.onPress).toHaveBeenCalledOnce();
    expect(buttons[0]?.onPress).not.toHaveBeenCalled();
  });

  it('runs the cancel handler when the user declines', () => {
    const buttons = stop();
    showAlert(dialogs(false).port, 'Стоп', undefined, buttons);
    expect(buttons[0]?.onPress).toHaveBeenCalledOnce();
    expect(buttons[1]?.onPress).not.toHaveBeenCalled();
  });

  it('shows a plain message, e.g. the emergency notice, and then runs a single button', () => {
    const plain = dialogs(true);
    showAlert(plain.port, 'Тревожен симптом', 'Обади се на 112.');
    expect(plain.shown).toEqual(['alert:Тревожен симптом\n\nОбади се на 112.']);

    const ok = vi.fn();
    showAlert(dialogs(true).port, 'Готово', undefined, [{ text: 'OK', onPress: ok }]);
    expect(ok).toHaveBeenCalledOnce();
  });
});
