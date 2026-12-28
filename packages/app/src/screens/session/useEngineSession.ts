import { useCallback, useEffect, useRef, useState } from 'react';
import { engineTexts, type SessionEngine } from '../../domain/sessionEngine';
import { useI18n } from '../../i18n';
import { useAppState } from '../../state';

export interface EngineSession {
  /** Set only while the foreground service runs; the runners then leave the cues to it. */
  engine?: SessionEngine;
  /** True when the platform has an engine but refused to start it (e.g. a denied permission). */
  refused: boolean;
  start(): Promise<void>;
  stop(): void;
}

/** One foreground-service run per session flow; stopped at the end of the session or when the screen closes. */
export function useEngineSession(): EngineSession {
  const { engine } = useAppState();
  const { t } = useI18n();
  const [active, setActive] = useState(false);
  const [refused, setRefused] = useState(false);
  const phase = useRef<'idle' | 'starting' | 'running'>('idle');

  const stop = useCallback(() => {
    if (phase.current === 'idle') return;
    const wasRunning = phase.current === 'running';
    phase.current = 'idle';
    if (wasRunning) engine?.stop();
    setActive(false);
  }, [engine]);

  const start = useCallback(async () => {
    if (!engine || phase.current !== 'idle') return;
    phase.current = 'starting';
    const ok = await engine.start(engineTexts(t));
    if (phase.current !== 'starting') {
      // Stopped while the permission dialog was open.
      if (ok) engine.stop();
      return;
    }
    phase.current = ok ? 'running' : 'idle';
    setActive(ok);
    setRefused(!ok);
  }, [engine, t]);

  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => () => stopRef.current(), []);

  return { ...(active && engine ? { engine } : {}), refused, start, stop };
}
