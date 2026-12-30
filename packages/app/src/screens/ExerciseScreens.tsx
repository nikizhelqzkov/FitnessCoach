import { localize, type ExerciseCard } from '@fc/contracts';
import { EXERCISES, getExercise, HAS_DRAFT_CONTENT } from '@fc/content';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ExerciseDemo } from '../components/ExerciseDemo';
import { ExerciseFigure } from '../components/ExerciseFigure';
import { ExternalDemoLink } from '../components/ExternalDemoLink';
import { Banner, Body, Button, Card, Heading, Screen, Title } from '../components/ui';
import { exerciseGuide } from '../domain/session';
import { useI18n } from '../i18n';
import { useSpeak } from '../state';
import { colors, spacing, type } from '../theme';

const CATEGORY_ORDER = ['bodyweight', 'bar_bands', 'free_weights', 'machines', 'cardio', 'warmup', 'cooldown'] as const;

export function ExerciseLibraryScreen({ onOpen }: Readonly<{ onOpen: (id: string) => void }>) {
  const { t, locale } = useI18n();
  return (
    <Screen underHeader>
      <Body muted>{t('screens.library.count', { count: EXERCISES.length })}</Body>
      {HAS_DRAFT_CONTENT && <Banner>{t('app.demoContent')}</Banner>}
      {CATEGORY_ORDER.map((cat) => (
        <View key={cat} style={styles.section}>
          <Heading>{t(`categories.${cat}`)}</Heading>
          {EXERCISES.filter((e) => e.category === cat).map((e) => (
            <Pressable
              key={e.id}
              accessibilityRole="button"
              onPress={() => onOpen(e.id)}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
              <ExerciseFigure media={e.media} size={56} animated={false} label={localize(e.name, locale)} />
              <View style={styles.itemText}>
                <Text style={styles.itemTitle}>{localize(e.name, locale)}</Text>
                <Text style={styles.itemMeta}>
                  {t(`patterns.${e.pattern}`)} · {t('screens.exercise.level', { n: e.level })}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ))}
    </Screen>
  );
}

function equipmentText(card: ExerciseCard, t: (k: string) => string): string {
  if (card.equipment.length === 0) return t('screens.exercise.noEquipment');
  return card.equipment.map((group) => group.map((e) => t(`equipment.${e}`)).join(' / ')).join(' + ');
}

export function ExerciseDetailScreen({ id, onOpen }: Readonly<{ id: string; onOpen: (id: string) => void }>) {
  const { t, locale } = useI18n();
  const speak = useSpeak();
  const card = getExercise(id);
  if (!card) return null;
  const easier = card.easierId ? getExercise(card.easierId) : undefined;
  const harder = card.harderId ? getExercise(card.harderId) : undefined;
  const name = localize(card.name, locale);
  return (
    <Screen underHeader>
      <Title>{name}</Title>
      {card.reviewStatus === 'draft' && <Banner>{t('app.demoContent')}</Banner>}
      <Card style={styles.figureCard}>
        <ExerciseDemo card={card} size={260} />
      </Card>
      <ExternalDemoLink exerciseId={card.id} />
      <Body>{localize(card.description, locale)}</Body>
      {speak && <Button variant="secondary" label={t('session.readAloud')} onPress={() => speak(`${name}. ${exerciseGuide(card, locale)}`)} />}
      <Body muted>
        {t('screens.exercise.equipment')}: {equipmentText(card, t)}
      </Body>
      {card.limitationNote && <Banner>{localize(card.limitationNote, locale)}</Banner>}
      <Card>
        <Heading>{t('screens.exercise.cues')}</Heading>
        {card.cues.map((c) => (
          <Body key={c.bg}>• {localize(c, locale)}</Body>
        ))}
      </Card>
      <Card>
        <Heading>{t('screens.exercise.mistakes')}</Heading>
        {card.mistakes.map((m) => (
          <Body key={m.bg}>• {localize(m, locale)}</Body>
        ))}
      </Card>
      {easier && (
        <Pressable accessibilityRole="link" onPress={() => onOpen(easier.id)}>
          <Body>
            {t('screens.exercise.easier')}: <Text style={styles.link}>{localize(easier.name, locale)}</Text>
          </Body>
        </Pressable>
      )}
      {harder && (
        <Pressable accessibilityRole="link" onPress={() => onOpen(harder.id)}>
          <Body>
            {t('screens.exercise.harder')}: <Text style={styles.link}>{localize(harder.name, locale)}</Text>
          </Body>
        </Pressable>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.s },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.s,
    minHeight: 64,
  },
  pressed: { opacity: 0.6 },
  itemText: { flex: 1 },
  itemTitle: { fontSize: type.body, color: colors.text, fontWeight: '600' },
  itemMeta: { fontSize: type.small, color: colors.textMuted },
  figureCard: { alignItems: 'center' },
  link: { color: colors.primary, fontWeight: '700', textDecorationLine: 'underline' },
});
