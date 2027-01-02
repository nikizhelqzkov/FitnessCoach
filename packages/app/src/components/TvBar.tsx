import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useDocumentPorts } from '../documentPorts';
import { useI18n } from '../i18n';
import { tvMode, useTvConnected, useTvMode } from '../tv';
import { colors, type } from '../theme';
import { Chips } from './forms';
import { Banner, Button, Card } from './ui';

/** Connects a TV through the system casting settings and picks what it shows; hidden where the platform has no displays. */
export function TvBar() {
  const { t } = useI18n();
  const { display } = useDocumentPorts();
  const connected = useTvConnected(display);
  const mode = useTvMode();
  const [noSettings, setNoSettings] = useState(false);
  if (!display) return null;
  const open = () =>
    void display.openCastSettings().then(
      (ok) => setNoSettings(!ok),
      () => setNoSettings(true),
    );
  return (
    <Card>
      <Text style={styles.title}>{t('tv.title')}</Text>
      {connected ? (
        <>
          <Text style={styles.connected}>{t('tv.connected')}</Text>
          <Chips
            options={[
              { value: 'mirror' as const, label: t('tv.modeMirror') },
              { value: 'big' as const, label: t('tv.modeBig') },
            ]}
            value={mode}
            onChange={tvMode.set}
          />
          <Text style={styles.hint}>{t('tv.modeHint')}</Text>
        </>
      ) : (
        <>
          <Button variant="secondary" label={t('tv.connect')} onPress={open} />
          <Text style={styles.hint}>{t('tv.hint')}</Text>
          {noSettings && <Banner>{t('tv.noSettings')}</Banner>}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: type.body, fontWeight: '700', color: colors.text },
  connected: { fontSize: type.body, fontWeight: '700', color: colors.primary },
  hint: { fontSize: type.small, color: colors.textMuted },
});
