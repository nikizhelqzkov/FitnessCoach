import { AppRoot, Repository, colors, type Clock } from '@fc/app';
import { createTranslator } from '@fc/i18n';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { version } from './package.json';
import { androidBackupCrypto, androidFileExchange, androidPdfExporter } from './src/documents';
import { androidDisplay } from './src/display';
import { androidHealthStore } from './src/health';
import { androidMusic } from './src/music';
import { openEncryptedStorage } from './src/storage';
import { androidPlatform } from './src/platform';
import { androidSessionEngine } from './src/sessionEngine';
import { AndroidVideoSurface } from './src/video';
import { androidWearBridge } from './src/wear';

const deviceClock: Clock = {
  nowUtcMs: () => Date.now(),
  timezone: () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'Europe/Sofia',
};

export default function App() {
  const [repository, setRepository] = useState<Repository>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    openEncryptedStorage()
      .then((adapter) => setRepository(new Repository(adapter)))
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{createTranslator('bg')('app.storageError')}</Text>
      </View>
    );
  }
  if (!repository) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  return (
    <AppRoot
      appVersion={version}
      repository={repository}
      clock={deviceClock}
      platform={androidPlatform}
      engine={androidSessionEngine}
      wear={androidWearBridge}
      health={androidHealthStore}
      video={AndroidVideoSurface}
      pdfExporter={androidPdfExporter}
      backupCrypto={androidBackupCrypto}
      fileExchange={androidFileExchange}
      music={androidMusic}
      display={androidDisplay}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.background },
  error: { fontSize: 18, color: colors.danger, textAlign: 'center' },
});
