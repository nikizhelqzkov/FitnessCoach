import type { SessionPlatform } from '@fc/app';

export type BeepKind = Parameters<SessionPlatform['beep']>[0];
export interface Tone {
  hz: number;
  ms: number;
}

/** Distinct, short sine tones per cue; played back to back. */
export const BEEPS: Record<BeepKind, readonly Tone[]> = {
  countdown: [{ hz: 880, ms: 120 }],
  start: [{ hz: 1320, ms: 380 }],
  finish: [
    { hz: 880, ms: 180 },
    { hz: 660, ms: 180 },
    { hz: 440, ms: 420 },
  ],
};

export interface Voice {
  lang: string;
  localService: boolean;
}

export interface SpeechPort<V extends Voice> {
  voices(): readonly V[];
  onVoicesChanged(listener: () => void): () => void;
  cancel(): void;
  speak(text: string, voice: V): void;
}

export interface WakeLockPort {
  request(): Promise<{ release(): Promise<void> }>;
}

export interface VisibilityPort {
  visible(): boolean;
  onChange(listener: () => void): void;
}

export interface WebPlatformPorts<V extends Voice> {
  now(): number;
  speech?: SpeechPort<V>;
  playTones?(tones: readonly Tone[]): void;
  vibrate?(ms: number): void;
  wakeLock?: WakeLockPort;
  visibility: VisibilityPort;
  voiceTimeoutMs?: number;
}

/** Only an on-device Bulgarian voice is used, so cues never depend on the network. */
export function pickBulgarianVoice<V extends Voice>(voices: readonly V[]): V | undefined {
  return voices.find((v) => v.localService && v.lang.toLowerCase().replace('_', '-').startsWith('bg'));
}

function waitForVoice<V extends Voice>(speech: SpeechPort<V>, timeoutMs: number): Promise<V | undefined> {
  const found = pickBulgarianVoice(speech.voices());
  if (found) return Promise.resolve(found);
  return new Promise((resolve) => {
    const timer = setTimeout(finish, timeoutMs);
    const off = speech.onVoicesChanged(finish);
    function finish() {
      clearTimeout(timer);
      off();
      resolve(pickBulgarianVoice(speech.voices()));
    }
  });
}

function wakeLockController(port: WakeLockPort | undefined, visibility: VisibilityPort): (on: boolean) => void {
  let wanted = false;
  let held: { release(): Promise<void> } | undefined;
  let pending = false;
  const acquire = () => {
    if (!port || held || pending || !wanted || !visibility.visible()) return;
    pending = true;
    port.request().then(
      (lock) => {
        pending = false;
        if (wanted) held = lock;
        else void lock.release();
      },
      () => {
        pending = false;
      },
    );
  };
  // Browsers drop the lock whenever the page is hidden; take it again on return.
  visibility.onChange(() => {
    held = undefined;
    acquire();
  });
  return (on) => {
    wanted = on;
    if (on) {
      acquire();
      return;
    }
    const lock = held;
    held = undefined;
    if (lock) void lock.release();
  };
}

export function createWebPlatform<V extends Voice>(ports: WebPlatformPorts<V>): SessionPlatform {
  const { speech } = ports;
  let voice: V | undefined;
  return {
    monotonicNow: () => ports.now(),
    speak: (text) => {
      voice ??= speech ? pickBulgarianVoice(speech.voices()) : undefined;
      if (!speech || !voice) return;
      speech.cancel();
      speech.speak(text, voice);
    },
    beep: (kind) => ports.playTones?.(BEEPS[kind]),
    vibrate: (ms) => ports.vibrate?.(ms),
    keepAwake: wakeLockController(ports.wakeLock, ports.visibility),
    speechAvailable: async () => {
      if (!speech) return false;
      voice = await waitForVoice(speech, ports.voiceTimeoutMs ?? 1500);
      return voice !== undefined;
    },
  };
}
