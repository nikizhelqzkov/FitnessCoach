import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useDocumentPorts } from '../documentPorts';
import { useI18n } from '../i18n';
import type { MusicKey } from '../ports';
import { colors, spacing, touch, type } from '../theme';
import { Banner, Button } from './ui';

const KEYS: readonly { key: MusicKey; text: string; label: string }[] = [
  { key: 'previous', text: 'music.previous', label: 'music.previousLabel' },
  { key: 'play_pause', text: 'music.playPause', label: 'music.playPauseLabel' },
  { key: 'next', text: 'music.next', label: 'music.nextLabel' },
];

/** Remote for the person's own music app; hidden where the platform cannot control one. */
export function MusicBar() {
  const { t } = useI18n();
  const { music } = useDocumentPorts();
  const [noPlayer, setNoPlayer] = useState(false);
  if (!music) return null;
  const open = () => void music.openPlayer().then((ok) => setNoPlayer(!ok), () => setNoPlayer(true));
  return (
    <View style={styles.bar}>
      <Text style={styles.title}>{t('music.title')}</Text>
      <View style={styles.keys}>
        {KEYS.map((k) => (
          <Pressable
            key={k.key}
            accessibilityRole="button"
            accessibilityLabel={t(k.label)}
            onPress={() => music.press(k.key)}
            style={({ pressed }) => [styles.key, pressed && styles.pressed]}>
            <Text style={styles.keyText}>{t(k.text)}</Text>
          </Pressable>
        ))}
      </View>
      <Button variant="secondary" label={t('music.open')} onPress={open} />
      <Text style={styles.hint}>{t('music.hint')}</Text>
      {noPlayer && <Banner>{t('music.noPlayer')}</Banner>}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing.s, padding: spacing.m, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  title: { fontSize: type.body, fontWeight: '700', color: colors.text },
  keys: { flexDirection: 'row', gap: spacing.s },
  key: {
    flex: 1,
    minHeight: touch.minHeight,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyText: { fontSize: type.heading, color: colors.onPrimary },
  pressed: { opacity: 0.6 },
  hint: { fontSize: type.small, color: colors.textMuted },
});
