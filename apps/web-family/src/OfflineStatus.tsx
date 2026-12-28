import { colors, spacing, touch, type } from '@fc/app';
import type { Locale } from '@fc/contracts';
import { createTranslator } from '@fc/i18n';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { isStandalone, readOfflineState } from './offline';
import type { OfflineState } from './offlineProtocol';

const POLL_MS = 1500;
const READY_VISIBLE_MS = 5000;

function useOfflineState(registration: Promise<ServiceWorkerRegistration> | undefined): OfflineState {
  const [state, setState] = useState<OfflineState>({ kind: registration ? 'checking' : 'unsupported' });
  useEffect(() => {
    if (!registration) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const next = await readOfflineState(await registration);
      if (stopped) return;
      setState(next);
      if (next.kind !== 'ready') timer = setTimeout(() => void poll(), POLL_MS);
    };
    const poll = () =>
      tick().catch(() => {
        if (!stopped) setState({ kind: 'unsupported' });
      });
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [registration]);
  return state;
}

/** Thin strip above the app: offline readiness of the service worker cache and, in Safari, how to install. */
export function OfflineStatus({ registration, locale }: Readonly<{ registration: Promise<ServiceWorkerRegistration> | undefined; locale: Locale }>) {
  const t = useMemo(() => createTranslator(locale), [locale]);
  const state = useOfflineState(registration);
  const [dismissed, setDismissed] = useState(false);
  const standalone = isStandalone();
  const ready = state.kind === 'ready';

  useEffect(() => {
    if (!ready || !standalone) return;
    const timer = setTimeout(() => setDismissed(true), READY_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [ready, standalone]);

  if (dismissed || state.kind === 'unsupported' || state.kind === 'checking') return null;
  const progress = state.kind === 'caching' && state.total > 0 ? ` · ${t('web.offlineProgress', { cached: state.cached, total: state.total })}` : '';
  return (
    <View style={[styles.strip, ready ? styles.ready : styles.caching]} accessibilityLiveRegion="polite" testID="offline-status">
      <View style={styles.texts}>
        <Text style={[styles.text, ready && styles.readyText]}>{ready ? t('web.offlineReady') : `${t('web.offlineCaching')}${progress}`}</Text>
        {!standalone && <Text style={[styles.hint, ready && styles.readyText]}>{t('web.installHint')}</Text>}
      </View>
      <Pressable accessibilityRole="button" onPress={() => setDismissed(true)} style={styles.dismiss}>
        <Text style={[styles.dismissText, ready && styles.readyText]}>{t('web.dismiss')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.m, gap: spacing.s },
  caching: { backgroundColor: colors.warningBg },
  ready: { backgroundColor: colors.primary },
  texts: { flex: 1, paddingVertical: spacing.xs },
  text: { fontSize: type.small, color: colors.text, fontWeight: '600' },
  hint: { fontSize: type.small, color: colors.text },
  readyText: { color: colors.onPrimary },
  dismiss: { minHeight: touch.minHeight, justifyContent: 'center', paddingHorizontal: spacing.m },
  dismissText: { fontSize: type.small, color: colors.text, textDecorationLine: 'underline' },
});
