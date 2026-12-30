import { localize, type ExerciseCard } from '@fc/contracts';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { exerciseGuide } from '../domain/session';
import { useI18n } from '../i18n';
import { useSpeak } from '../state';
import { colors, spacing, type } from '../theme';
import { Banner, Button } from './ui';

/** Description, both technique cues and common mistakes, with a button that reads them aloud. */
export function ExerciseGuide({ card, mistakes = true }: Readonly<{ card: ExerciseCard; mistakes?: boolean }>) {
  const { t, locale } = useI18n();
  const speak = useSpeak();
  return (
    <View style={styles.guide}>
      <Text style={styles.heading} accessibilityRole="header">
        {t('session.guide')}
      </Text>
      <Text style={styles.body}>{localize(card.description, locale)}</Text>
      {card.cues.map((c) => (
        <Text key={c.bg} style={styles.cue}>
          ✓ {localize(c, locale)}
        </Text>
      ))}
      {mistakes &&
        card.mistakes.map((m) => (
          <Text key={m.bg} style={styles.mistake}>
            ✗ {localize(m, locale)}
          </Text>
        ))}
      {card.limitationNote && <Banner>{localize(card.limitationNote, locale)}</Banner>}
      {speak && <Button variant="secondary" label={t('session.readAloud')} onPress={() => speak(exerciseGuide(card, locale))} />}
    </View>
  );
}

const styles = StyleSheet.create({
  guide: { gap: spacing.s, alignSelf: 'stretch' },
  heading: { fontSize: type.body, fontWeight: '700', color: colors.text },
  body: { fontSize: type.body, color: colors.text, lineHeight: type.body * 1.4 },
  cue: { fontSize: type.body, color: colors.primary, lineHeight: type.body * 1.35, fontWeight: '600' },
  mistake: { fontSize: type.small, color: colors.danger, lineHeight: type.small * 1.4 },
});
