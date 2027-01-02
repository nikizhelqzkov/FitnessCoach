import type { DemoMedia, Locale } from '@fc/contracts';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useDocumentPorts } from './documentPorts';
import type { ExternalDisplay } from './ports';
import type { Phase } from './theme';

/** What the TV shows; plain values so the TV surface (a separate React root) needs no app state. */
export interface TvFrame {
  locale: Locale;
  phase: Phase;
  clock?: string | undefined;
  /** Share of the current step or rest that has passed, 0–1. */
  progress?: number | undefined;
  exerciseId?: string | undefined;
  nextExerciseId?: string | undefined;
  /** Already localised line under the name (set and target, round). */
  caption?: string | undefined;
  demo: DemoMedia;
  moving: boolean;
  paused: boolean;
}

export type TvMode = 'mirror' | 'big';

function sameFrame(a: TvFrame | null, b: TvFrame | null): boolean {
  if (a === null || b === null) return a === b;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof TvFrame)[]);
  return [...keys].every((k) => a[k] === b[k]);
}

function createStore<T>(initial: T, same: (a: T, b: T) => boolean) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      if (same(value, next)) return;
      value = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Shared by the phone screen and the TV surface, which run in the same JS runtime. */
export const tvFeed = createStore<TvFrame | null>(null, sameFrame);
export const tvMode = createStore<TvMode>('mirror', Object.is);

export function useTvFrame(): TvFrame | null {
  return useSyncExternalStore(tvFeed.subscribe, tvFeed.get);
}

export function useTvMode(): TvMode {
  return useSyncExternalStore(tvMode.subscribe, tvMode.get);
}

/** Publishes the runner's current frame; the TV goes idle when the runner leaves. */
export function usePublishTv(frame: TvFrame) {
  useEffect(() => tvFeed.set(frame));
  useEffect(() => () => tvFeed.set(null), []);
}

export function useTvConnected(display: ExternalDisplay | undefined): boolean {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!display) return undefined;
    let alive = true;
    display.isConnected().then(
      (on) => alive && setConnected(on),
      () => alive && setConnected(false),
    );
    const off = display.onChange((on) => alive && setConnected(on));
    return () => {
      alive = false;
      off();
    };
  }, [display]);
  return connected;
}

/** While a session runs with "big screen" chosen, the TV shows the workout view instead of the mirrored phone. */
export function useTvPresentation() {
  const { display } = useDocumentPorts();
  const connected = useTvConnected(display);
  const mode = useTvMode();
  useEffect(() => {
    if (!display || !connected || mode !== 'big') return undefined;
    display.present(true);
    return () => display.present(false);
  }, [display, connected, mode]);
}
