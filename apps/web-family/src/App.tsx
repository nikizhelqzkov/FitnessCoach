import { AppRoot, BACKUP_EXTENSION, Repository, colors, type Clock } from '@fc/app';
import { createTranslator } from '@fc/i18n';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { version } from '../package.json';
import { WebBackupCrypto } from './backupCrypto';
import { browserPlatform } from './browser';
import { browserFileExchange, iframePdfExporter } from './documents';
import { registerServiceWorker } from './offline';
import { OfflineStatus } from './OfflineStatus';
import { openWebStorage } from './storage';
import { WebVideoSurface } from './video';

const LOCALE = 'bg';

const deviceClock: Clock = {
  nowUtcMs: () => Date.now(),
  timezone: () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'Europe/Sofia',
};

const platform = browserPlatform();
const registration = import.meta.env.PROD ? registerServiceWorker(import.meta.env.BASE_URL) : undefined;
const pdfExporter = iframePdfExporter(document);
const fileExchange = browserFileExchange(document, [BACKUP_EXTENSION]);
// WebCrypto exists only in secure contexts (HTTPS or localhost); without it the backup section stays hidden.
const backupCrypto = globalThis.crypto?.subtle ? new WebBackupCrypto(globalThis.crypto) : undefined;

export function App() {
  const [repository, setRepository] = useState<Repository>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    openWebStorage()
      .then((adapter) => setRepository(new Repository(adapter)))
      .catch(() => setFailed(true));
    if ('storage' in navigator && 'persist' in navigator.storage) navigator.storage.persist().catch(() => false);
  }, []);

  let content: React.ReactNode;
  if (failed) {
    content = (
      <View style={styles.center}>
        <Text style={styles.error}>{createTranslator(LOCALE)('app.storageError')}</Text>
      </View>
    );
  } else if (repository) {
    content = (
      <AppRoot
        appVersion={version}
        repository={repository}
        clock={deviceClock}
        platform={platform}
        video={WebVideoSurface}
        pdfExporter={pdfExporter}
        fileExchange={fileExchange}
        {...(backupCrypto ? { backupCrypto } : {})}
        locale={LOCALE}
      />
    );
  } else {
    content = (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  return (
    <View style={styles.root}>
      <OfflineStatus registration={registration} locale={LOCALE} />
      <View style={styles.app}>{content}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  app: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.background },
  error: { fontSize: 18, color: colors.danger, textAlign: 'center' },
});
