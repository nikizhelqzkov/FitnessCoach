import type { Tracking } from '@fc/contracts';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { ChoiceList, Toggle } from '../components/forms';
import { Banner, Body, Button, Card, Heading } from '../components/ui';
import { useI18n } from '../i18n';
import { useAppState } from '../state';

/** Tracking modules can be switched later without repeating the questionnaire. */
export function TrackingSection() {
  const { t } = useI18n();
  const { profile, updateTracking } = useAppState();
  if (!profile) return null;
  const tracking = profile.tracking;
  const keys = Object.keys(tracking) as (keyof Tracking)[];
  return (
    <Card>
      <Heading>{t('tracking.title')}</Heading>
      <Body muted>{t('tracking.hint')}</Body>
      <ChoiceList
        multi
        options={keys.map((k) => ({ value: k, label: t(`trackingOptions.${k}`) }))}
        selected={keys.filter((k) => tracking[k])}
        onToggle={(k) => void updateTracking({ ...tracking, [k]: !tracking[k] })}
      />
    </Card>
  );
}

function useHealthActions() {
  const { t } = useI18n();
  const { health, importHealthWeights } = useAppState();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);
  const busyWhile = (op: () => Promise<string | undefined>) => {
    setBusy(true);
    op()
      .then(setNotice, () => setNotice(t('health.failed')))
      .finally(() => setBusy(false));
  };
  const enable = () =>
    busyWhile(async () => {
      await health?.enable();
      return undefined;
    });
  const disable = () =>
    Alert.alert(t('health.sync'), t('health.disableConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.confirm'),
        onPress: () =>
          busyWhile(async () => {
            await health?.disable();
            return undefined;
          }),
      },
    ]);
  const importWeights = () =>
    busyWhile(() =>
      importHealthWeights().then(
        (count) => (count > 0 ? t('health.imported', { count }) : t('health.importNone')),
        () => t('health.importFailed'),
      ),
    );
  return { notice, busy, enable, disable, importWeights };
}

const STATUS_TEXT: Partial<Record<string, string>> = { checking: 'health.checking', unavailable: 'health.unavailable', update_required: 'health.updateRequired' };

function statusText(status: string, t: ReturnType<typeof useI18n>['t']): string | undefined {
  const key = STATUS_TEXT[status];
  return key ? t(key) : undefined;
}

/** Shown only where a HealthStore exists (Android). Permissions are asked when the switch is turned on. */
export function HealthSection() {
  const { t } = useI18n();
  const { health, profile } = useAppState();
  const actions = useHealthActions();
  const [asked, setAsked] = useState(false);
  if (!health) return null;
  const unavailable = statusText(health.status, t);
  const on = health.access.length > 0;
  return (
    <Card>
      <Heading>{t('health.title')}</Heading>
      {unavailable ? (
        <Body>{unavailable}</Body>
      ) : (
        <>
          <Toggle
            label={t('health.sync')}
            value={on}
            onChange={(v) => {
              setAsked(v);
              if (v) actions.enable();
              else actions.disable();
            }}
          />
          <Body muted>{t('health.syncHint')}</Body>
          {on && <Body>{t('health.on', { types: health.access.map((a) => t(`health.access.${a}`)).join(', ') })}</Body>}
          {asked && !on && !actions.busy && <Banner>{t('health.denied')}</Banner>}
          {health.failed && <Banner>{t('health.failed')}</Banner>}
          {health.access.includes('read_weight') && profile?.tracking.weight && (
            <Button variant="secondary" label={t('health.import')} disabled={actions.busy} onPress={actions.importWeights} />
          )}
          {actions.notice && <Body>{actions.notice}</Body>}
        </>
      )}
      <Body muted>{t('health.privacy')}</Body>
    </Card>
  );
}
