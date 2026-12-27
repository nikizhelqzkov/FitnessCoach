import { CATALOG_VERSION } from '@fc/content';
import { RULES_VERSION } from '@fc/planner';
import React from 'react';
import { Alert } from 'react-native';
import { Banner, Body, Button, Card, Heading, Screen, Title } from '../components/ui';
import { useI18n } from '../i18n';
import { useAppState } from '../state';

export function WelcomeScreen({ onStart, onBrowse }: { onStart: () => void; onBrowse: () => void }) {
  const { t } = useI18n();
  return (
    <Screen>
      <Title>{t('screens.today.greeting')}</Title>
      <Body>{t('screens.today.intro')}</Body>
      <Button label={t('screens.today.startSurvey')} onPress={onStart} />
      <Button variant="secondary" label={t('screens.today.browse')} onPress={onBrowse} />
      <Card>
        <Body muted>{t('safety.emergency')}</Body>
      </Card>
    </Screen>
  );
}

export function ProgressScreen() {
  const { t } = useI18n();
  const { sessions, plan } = useAppState();
  const finished = [...sessions]
    .filter((s) => s.state === 'completed' || s.state === 'stopped')
    .sort((a, b) => b.localDate.localeCompare(a.localDate));
  const planned = plan?.days.filter((d) => d.kind === 'training').length ?? 0;
  const completed = finished.filter((s) => s.state === 'completed').length;
  return (
    <Screen>
      <Title>{t('tabs.progress')}</Title>
      {finished.length === 0 ? (
        <Body muted>{t('screens.progress.empty')}</Body>
      ) : (
        <>
          <Card>
            <Heading>{t('screens.progress.summary', { done: completed, planned })}</Heading>
          </Card>
          {finished.map((s) => (
            <Card key={s.sessionId}>
              <Heading>{`${s.localDate} · ${s.template ? t(`templates.${s.template}`) : ''}`}</Heading>
              <Body>
                {t('screens.progress.line', {
                  minutes: Math.round(s.activeMs / 60000),
                  effort: s.feedback?.effort ?? '–',
                })}
              </Body>
              {s.state === 'stopped' && <Body muted>{t('screens.progress.stopped')}</Body>}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}

export function ProfileScreen({ appVersion, onEdit, onDeleted }: { appVersion: string; onEdit: () => void; onDeleted: () => void }) {
  const { t } = useI18n();
  const { resetAll } = useAppState();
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
      <Banner>{t('app.demoContent')}</Banner>
      <Body>{t('screens.profile.privacy')}</Body>
      <Button variant="danger" label={t('screens.profile.deleteAll')} onPress={confirmDelete} />
    </Screen>
  );
}
