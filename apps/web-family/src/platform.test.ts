import { describe, expect, it, vi } from 'vitest';
import { BEEPS, createWebPlatform, pickBulgarianVoice, type SpeechPort, type Voice, type VisibilityPort, type WakeLockPort } from './platform';

const BG_LOCAL: Voice = { lang: 'bg-BG', localService: true };
const BG_REMOTE: Voice = { lang: 'bg-BG', localService: false };
const EN_LOCAL: Voice = { lang: 'en-US', localService: true };

function fakeSpeech(initial: Voice[]) {
  let voices = initial;
  const listeners = new Set<() => void>();
  const calls: string[] = [];
  const port: SpeechPort<Voice> = {
    voices: () => voices,
    onVoicesChanged: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    cancel: () => calls.push('cancel'),
    speak: (text, voice) => calls.push(`speak:${voice.lang}:${text}`),
  };
  const load = (next: Voice[]) => {
    voices = next;
    for (const fn of [...listeners]) fn();
  };
  return { port, calls, load, listeners };
}

function fakeVisibility(initial = true) {
  let visible = initial;
  const listeners: Array<() => void> = [];
  const port: VisibilityPort = { visible: () => visible, onChange: (fn) => listeners.push(fn) };
  const set = (v: boolean) => {
    visible = v;
    for (const fn of listeners) fn();
  };
  return { port, set };
}

function fakeWakeLock(deferred = false) {
  const log: string[] = [];
  let grant: (() => void) | undefined;
  const lock = {
    release: async () => {
      log.push('release');
    },
  };
  const port: WakeLockPort = {
    request: () => {
      log.push('request');
      if (!deferred) return Promise.resolve(lock);
      return new Promise((resolve) => {
        grant = () => resolve(lock);
      });
    },
  };
  return { log, port, grant: () => grant?.() };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('web SessionPlatform', () => {
  it('reads the monotonic clock from the injected source', () => {
    const platform = createWebPlatform({ now: () => 1234.5, visibility: fakeVisibility().port });
    expect(platform.monotonicNow()).toBe(1234.5);
  });

  it('accepts only an on-device Bulgarian voice', () => {
    expect(pickBulgarianVoice([EN_LOCAL, BG_REMOTE])).toBeUndefined();
    expect(pickBulgarianVoice([EN_LOCAL, { lang: 'bg_BG', localService: true }])).toEqual({ lang: 'bg_BG', localService: true });
    expect(pickBulgarianVoice([BG_REMOTE, BG_LOCAL])).toBe(BG_LOCAL);
  });

  it('cancels the previous utterance before speaking and stays silent without a Bulgarian voice', () => {
    const withVoice = fakeSpeech([BG_LOCAL]);
    const platform = createWebPlatform({ now: () => 0, speech: withVoice.port, visibility: fakeVisibility().port });
    platform.speak('Работа');
    platform.speak('Почивка');
    expect(withVoice.calls).toEqual(['cancel', 'speak:bg-BG:Работа', 'cancel', 'speak:bg-BG:Почивка']);

    const without = fakeSpeech([EN_LOCAL]);
    createWebPlatform({ now: () => 0, speech: without.port, visibility: fakeVisibility().port }).speak('Работа');
    expect(without.calls).toEqual([]);
  });

  it('waits for voices that load late and gives up after the timeout', async () => {
    const late = fakeSpeech([]);
    const platform = createWebPlatform({ now: () => 0, speech: late.port, visibility: fakeVisibility().port, voiceTimeoutMs: 5000 });
    const available = platform.speechAvailable();
    late.load([EN_LOCAL, BG_LOCAL]);
    await expect(available).resolves.toBe(true);
    expect(late.listeners.size).toBe(0);

    const none = fakeSpeech([EN_LOCAL]);
    const silent = createWebPlatform({ now: () => 0, speech: none.port, visibility: fakeVisibility().port, voiceTimeoutMs: 5 });
    await expect(silent.speechAvailable()).resolves.toBe(false);
    await expect(createWebPlatform({ now: () => 0, visibility: fakeVisibility().port }).speechAvailable()).resolves.toBe(false);
  });

  it('plays a distinct tone pattern per cue and ignores missing audio or vibration', () => {
    const playTones = vi.fn();
    const platform = createWebPlatform({ now: () => 0, playTones, visibility: fakeVisibility().port });
    platform.beep('countdown');
    platform.beep('finish');
    expect(playTones.mock.calls).toEqual([[BEEPS.countdown], [BEEPS.finish]]);
    const patterns = Object.values(BEEPS).map((t) => JSON.stringify(t));
    expect(new Set(patterns).size).toBe(patterns.length);

    const bare = createWebPlatform({ now: () => 0, visibility: fakeVisibility().port });
    expect(() => {
      bare.beep('start');
      bare.vibrate(150);
      bare.keepAwake(true);
    }).not.toThrow();
  });

  it('forwards vibration when the device supports it', () => {
    const vibrate = vi.fn();
    createWebPlatform({ now: () => 0, vibrate, visibility: fakeVisibility().port }).vibrate(300);
    expect(vibrate).toHaveBeenCalledWith(300);
  });

  it('holds the screen wake lock, re-acquires it after the page returns and releases it on stop', async () => {
    const wake = fakeWakeLock();
    const visibility = fakeVisibility();
    const platform = createWebPlatform({ now: () => 0, wakeLock: wake.port, visibility: visibility.port });
    platform.keepAwake(true);
    await flush();
    visibility.set(false);
    visibility.set(true);
    await flush();
    platform.keepAwake(false);
    await flush();
    expect(wake.log).toEqual(['request', 'request', 'release']);
    visibility.set(true);
    await flush();
    expect(wake.log).toHaveLength(3);
  });

  it('releases a lock that arrives after the session already ended', async () => {
    const wake = fakeWakeLock(true);
    const platform = createWebPlatform({ now: () => 0, wakeLock: wake.port, visibility: fakeVisibility().port });
    platform.keepAwake(true);
    platform.keepAwake(false);
    wake.grant();
    await flush();
    expect(wake.log).toEqual(['request', 'release']);
  });
});
