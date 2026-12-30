import { CATALOG_VERSION, EXERCISES, HAS_DRAFT_CONTENT, VIDEOS } from '@fc/content';
import { daysBetween, isoWeekday, RULES_VERSION } from '@fc/planner';
import React from 'react';
import { Alert } from 'react-native';
import { ChoiceList } from '../components/forms';
import { Banner, Body, Button, Card, Heading, Screen, Title } from '../components/ui';
import { useEnergy } from '../energy';
import { useI18n } from '../i18n';
import { useAppState, useDemoMedia, useVoiceGuide } from '../state';
import { BackupSection } from './BackupSection';
import { FoodTodayCard } from './FoodScreen';
import { LoadStepsSection } from './LoadStepsSection';
import { MeasurementCard } from './MeasurementScreens';
import { HealthSection, TrackingSection } from './TrackingSection';
import { MEASUREMENT_TYPES, type MeasurementType } from '../domain/measurements';

export function WelcomeScreen({
  appVersion,
  onStart,
  onBrowse,
  onRestored,
}: Readonly<{ appVersion: string; onStart: () => void; onBrowse: () => void; onRestored: () => void }>) {
  const { t } = useI18n();
  return (
    <Screen>
      <Title>{t('screens.today.greeting')}</Title>
      <Body>{t('screens.today.intro')}</Body>
      <Button label={t('screens.today.startSurvey')} onPress={onStart} />
      <Button variant="secondary" label={t('screens.today.browse')} onPress={onBrowse} />
      <BackupSection appVersion={appVersion} onRestored={onRestored} />
      <Card>
        <Body muted>{t('safety.emergency')}</Body>
      </Card>
    </Screen>
  );
}

export function ProgressScreen({
  onOpen,
  onMeasurement,
  onFood,
}: Readonly<{ onOpen: (sessionId: string) => void; onMeasurement: (type: MeasurementType) => void; onFood: () => void }>) {
  const { t } = useI18n();
  const { sessions, plan, profile, today } = useAppState();
  const energy = useEnergy();
  const finished = [...sessions]
    .filter((s) => s.state === 'completed' || s.state === 'stopped')
    .sort((a, b) => b.localDate.localeCompare(a.localDate));
  const planned = plan?.days.filter((d) => d.kind === 'training').length ?? 0;
  const completed = finished.filter((s) => s.state === 'completed').length;
  const tracked = MEASUREMENT_TYPES.filter((type) => profile?.tracking[type]);
  const thisWeek = finished.filter((s) => daysBetween(s.localDate, today()) < isoWeekday(today()));
  const week = {
    sessions: thisWeek.length,
    minutes: Math.round(thisWeek.reduce((sum, s) => sum + s.activeMs, 0) / 60_000),
    kcal: energy ? thisWeek.reduce((sum, s) => sum + energy.session(s), 0) : 0,
  };
  return (
    <Screen>
      <Title>{t('tabs.progress')}</Title>
      {tracked.map((type) => (
        <MeasurementCard key={type} type={type} onOpen={() => onMeasurement(type)} />
      ))}
      {profile?.tracking.journal && <FoodTodayCard onOpen={onFood} />}
      {tracked.length > 0 || profile?.tracking.journal ? <Heading>{t('screens.progress.workouts')}</Heading> : null}
      {finished.length === 0 ? (
        <Body muted>{t('screens.progress.empty')}</Body>
      ) : (
        <>
          <Card>
            <Heading>{t('screens.progress.summary', { done: completed, planned })}</Heading>
            <Body>{t(energy ? 'energy.week' : 'energy.weekNoWeight', week)}</Body>
          </Card>
          {finished.map((s) => {
            const templateLabel = s.template ? t(`templates.${s.template}`) : '';
            return (
              <Card key={s.sessionId}>
                <Heading>{`${s.localDate} · ${templateLabel}`}</Heading>
                <Body>
                  {t('screens.progress.line', {
                    minutes: Math.round(s.activeMs / 60000),
                    effort: s.feedback?.effort ?? '–',
                  })}
                </Body>
                {energy && <Body muted>{t('energy.session', { kcal: energy.session(s) })}</Body>}
                {s.state === 'stopped' && <Body muted>{t('screens.progress.stopped')}</Body>}
                <Button variant="secondary" label={t('screens.progress.open')} onPress={() => onOpen(s.sessionId)} />
              </Card>
            );
          })}
        </>
      )}
    </Screen>
  );
}

export function ProfileScreen({ appVersion, onEdit, onDeleted }: Readonly<{ appVersion: string; onEdit: () => void; onDeleted: () => void }>) {
  const { t } = useI18n();
  const { resetAll, updatePreferences } = useAppState();
  const demoMedia = useDemoMedia();
  const voiceGuide = useVoiceGuide();
  const confirmDelete = () =>
    Alert.alert(t('screens.profile.deleteAll'), t('screens.profile.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.confirm'), style: 'destructive', onPress: () => void resetAll().then(onDeleted) },
    ]);
  return (
    <Screen>
      <Title>{t('tabs.profile')}</Title>
      <Button variant="secondary" label={t('screens.profile.edit')} onPress={onEdit} />
      <Card>
        <Heading>{t('app.name')}</Heading>
        <Body>
          {t('screens.profile.version')}: {appVersion}
        </Body>
        <Body muted>
          {t('screens.profile.rules')}: {RULES_VERSION}
        </Body>
        <Body muted>
          {t('screens.profile.catalog')}: {CATALOG_VERSION}
        </Body>
      </Card>
      <Card>
        <Heading>{t('screens.profile.demoMedia')}</Heading>
        <ChoiceList
          options={[
            { value: 'video' as const, label: t('screens.profile.demoVideo'), description: t('screens.profile.demoVideoHint') },
            { value: 'illustration' as const, label: t('screens.profile.demoIllustration'), description: t('screens.profile.demoIllustrationHint') },
          ]}
          selected={[demoMedia]}
          onToggle={(v) => void updatePreferences({ demoMedia: v })}
        />
        {demoMedia === 'video' && (
          <Body muted>{t('screens.profile.demoVideoCoverage', { count: VIDEOS.filter((v) => v.status !== 'rejected').length, total: EXERCISES.length })}</Body>
        )}
      </Card>
      <Card>
        <Heading>{t('screens.profile.voiceGuide')}</Heading>
        <ChoiceList
          options={[
            { value: 'full' as const, label: t('screens.profile.voiceFull'), description: t('screens.profile.voiceFullHint') },
            { value: 'names' as const, label: t('screens.profile.voiceNames'), description: t('screens.profile.voiceNamesHint') },
          ]}
          selected={[voiceGuide]}
          onToggle={(v) => void updatePreferences({ voiceGuide: v })}
        />
        <Body muted>{t('screens.profile.voiceNeedsBulgarian')}</Body>
      </Card>
      {HAS_DRAFT_CONTENT && <Banner>{t('app.demoContent')}</Banner>}
      <TrackingSection />
      <HealthSection />
      <LoadStepsSection />
      <BackupSection appVersion={appVersion} />
      <Body>{t('screens.profile.privacy')}</Body>
      <Button variant="danger" label={t('screens.profile.deleteAll')} onPress={confirmDelete} />
    </Screen>
  );
}
