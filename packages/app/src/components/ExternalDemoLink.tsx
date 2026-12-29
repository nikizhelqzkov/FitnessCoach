import { localize, youtubeUrl } from '@fc/contracts';
import { externalDemoFor } from '@fc/content';
import React, { useState } from 'react';
import { Linking } from 'react-native';
import { useI18n } from '../i18n';
import { Banner, Body, Button, Card } from './ui';

export function ExternalDemoLink({ exerciseId }: Readonly<{ exerciseId: string }>) {
  const { t, locale } = useI18n();
  const [failed, setFailed] = useState(false);
  const link = externalDemoFor(exerciseId);
  if (!link) return null;
  const note = localize(link.note, locale);
  const open = () => {
    setFailed(false);
    Linking.openURL(youtubeUrl(link.youtubeId)).catch(() => setFailed(true));
  };
  return (
    <Card>
      <Button label={t('media.external.watch')} onPress={open} variant="secondary" />
      <Body muted>{t('media.external.source', { channel: link.channel, title: link.title })}</Body>
      <Body muted>{link.match === 'variant' ? t('media.external.variant', { note }) : note}</Body>
      <Body muted>{t('media.external.offline')}</Body>
      {link.status !== 'reviewed' && <Body muted>{t('media.draft')}</Body>}
      {failed && <Banner>{t('media.external.openFailed')}</Banner>}
    </Card>
  );
}
