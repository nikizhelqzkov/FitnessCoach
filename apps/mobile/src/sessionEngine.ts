import type { EngineAction, SessionEngine } from '@fc/app';
import { PermissionsAndroid, Platform } from 'react-native';
import NativeSessionEngine from '../specs/NativeSessionEngine';

const API_ACTIVITY_RECOGNITION = 29;
const API_POST_NOTIFICATIONS = 33;
// From Android 14 a `health` foreground service needs ACTIVITY_RECOGNITION (or a body-sensor permission).
const API_HEALTH_FGS_PREREQUISITE = 34;

/** The notification is optional; the health service type needs "Physical activity" on Android 14+. */
async function permitted(): Promise<boolean> {
  const api = Number(Platform.Version);
  if (api >= API_POST_NOTIFICATIONS) await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  if (api < API_ACTIVITY_RECOGNITION) return true;
  const activity = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION);
  return activity === PermissionsAndroid.RESULTS.GRANTED || api < API_HEALTH_FGS_PREREQUISITE;
}

function toAction(event: { action: string; at: number }): EngineAction | undefined {
  const { action, at } = event;
  return action === 'pause' || action === 'resume' || action === 'stop' ? { action, at } : undefined;
}

export const androidSessionEngine: SessionEngine = {
  start: async (texts) => {
    try {
      return (await permitted()) && (await NativeSessionEngine.start(texts));
    } catch {
      // No visible activity: no permission dialog and no foreground service start are possible.
      return false;
    }
  },
  setTimeline: (timeline, status) =>
    NativeSessionEngine.setTimeline(
      {
        steps: timeline.steps,
        countdown: timeline.countdown,
        endKind: timeline.end.kind,
        endPhrase: timeline.end.phrase,
        announcedStep: timeline.announcedStep,
      },
      status,
    ),
  setStatus: (status) => NativeSessionEngine.setStatus(status),
  setIdle: (caption, paused) => NativeSessionEngine.setIdle(caption, paused),
  stop: () => NativeSessionEngine.stop(),
  onAction: (listener) => {
    const subscription = NativeSessionEngine.onAction((event) => {
      const action = toAction(event);
      if (action) listener(action);
    });
    return () => subscription.remove();
  },
};
