import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type EngineTexts = {
  title: string;
  pause: string;
  resume: string;
  stop: string;
  paused: string;
};

export type EngineStep = {
  durationMs: number;
  title: string;
  phrase: string;
};

export type EngineTimeline = {
  steps: EngineStep[];
  countdown: boolean;
  /** 'finish' or 'rest_ready'. */
  endKind: string;
  endPhrase: string;
  announcedStep: number;
};

/** `at` is a SystemClock.elapsedRealtime reading, the same clock as FcSessionSupport.monotonicNow. */
export type EngineStatus = {
  running: boolean;
  activeMs: number;
  at: number;
};

export type EngineActionEvent = {
  /** 'pause', 'resume' or 'stop' from the notification. */
  action: string;
  at: number;
};

export interface Spec extends TurboModule {
  /** Starts the `health` foreground service; false when Android refuses it. */
  start(texts: EngineTexts): Promise<boolean>;
  setTimeline(timeline: EngineTimeline, status: EngineStatus): void;
  setStatus(status: EngineStatus): void;
  setIdle(caption: string, paused: boolean): void;
  stop(): void;
  readonly onAction: CodegenTypes.EventEmitter<EngineActionEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FcSessionEngine');
