import type { SessionPlatform } from '@fc/app';
import { createWebPlatform, type SpeechPort, type Tone } from './platform';

const GESTURES = ['click', 'touchend', 'keydown'] as const;

function browserSpeech(synth: SpeechSynthesis): SpeechPort<SpeechSynthesisVoice> {
  return {
    voices: () => synth.getVoices(),
    onVoicesChanged: (listener) => {
      synth.addEventListener('voiceschanged', listener);
      return () => synth.removeEventListener('voiceschanged', listener);
    },
    cancel: () => synth.cancel(),
    speak: (text, voice) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      synth.speak(utterance);
    },
  };
}

function webAudioTones(): { play(tones: readonly Tone[]): void; resume(): void } {
  let context: AudioContext | undefined;
  const ctx = () => (context ??= new AudioContext());
  const resume = () => {
    if (ctx().state !== 'running') void ctx().resume();
  };
  const play = (tones: readonly Tone[]) => {
    const ac = ctx();
    resume();
    let at = ac.currentTime + 0.02;
    for (const tone of tones) {
      const seconds = tone.ms / 1000;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.frequency.value = tone.hz;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.5, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
      osc.connect(gain).connect(ac.destination);
      osc.start(at);
      osc.stop(at + seconds + 0.02);
      at += seconds + 0.07;
    }
  };
  return { play, resume };
}

/** Browser cues. iOS unlocks audio and speech only inside a user gesture, so the first taps prime both. */
export function browserPlatform(): SessionPlatform {
  const synth = 'speechSynthesis' in globalThis ? globalThis.speechSynthesis : undefined;
  const audio = 'AudioContext' in globalThis ? webAudioTones() : undefined;
  let speechPrimed = false;
  const prime = () => {
    audio?.resume();
    if (synth && !speechPrimed) {
      speechPrimed = true;
      synth.speak(new SpeechSynthesisUtterance(''));
    }
  };
  for (const type of GESTURES) document.addEventListener(type, prime, { capture: true, passive: true });

  return createWebPlatform({
    now: () => performance.timeOrigin + performance.now(),
    ...(synth ? { speech: browserSpeech(synth) } : {}),
    ...(audio ? { playTones: audio.play } : {}),
    ...(typeof navigator.vibrate === 'function' ? { vibrate: (ms: number) => void navigator.vibrate(ms) } : {}),
    ...('wakeLock' in navigator ? { wakeLock: { request: () => navigator.wakeLock.request('screen') } } : {}),
    visibility: {
      visible: () => document.visibilityState === 'visible',
      onChange: (listener) => document.addEventListener('visibilitychange', listener),
    },
  });
}
