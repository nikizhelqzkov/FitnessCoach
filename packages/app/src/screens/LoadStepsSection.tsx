import React, { useState } from 'react';
import { TextField } from '../components/forms';
import { Banner, Body, Button, Card, Heading } from '../components/ui';
import { formatLoadSteps, groupValues, loadStepGroupsFor, parseLoadSteps, presentEquipment, withGroupValues } from '../domain/loadSteps';
import { useI18n } from '../i18n';
import { useAppState } from '../state';

/** "Стъпки на тежестите": the weights the person really owns, used only for confirmed load proposals. */
export function LoadStepsSection() {
  const { t } = useI18n();
  const { profile, updateLoadSteps } = useAppState();
  const groups = profile ? loadStepGroupsFor(profile) : [];
  const present = presentEquipment({ locations: profile?.locations ?? [] });
  const [inputs, setInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(groups.map((g) => [g.id, formatLoadSteps(profile ? groupValues(profile.loadSteps, g, present) : undefined)])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  if (!profile) return null;

  const save = () => {
    let next = profile.loadSteps;
    const found: Record<string, string> = {};
    for (const g of groups) {
      const check = parseLoadSteps(inputs[g.id] ?? '', g.kind);
      if (check.status === 'invalid') found[g.id] = t(check.errorKey);
      else next = withGroupValues(next, g, present, check.status === 'ok' ? check.values : undefined);
    }
    setErrors(found);
    if (Object.keys(found).length === 0) void updateLoadSteps(next).then(() => setSaved(true));
  };

  return (
    <Card>
      <Heading>{t('loadSteps.title')}</Heading>
      <Body muted>{t('loadSteps.intro')}</Body>
      {groups.length === 0 && <Body muted>{t('loadSteps.none')}</Body>}
      {groups.map((g) => (
        <TextField
          key={g.id}
          label={t(`loadSteps.groups.${g.id}`)}
          value={inputs[g.id] ?? ''}
          onChangeText={(s) => {
            setInputs((prev) => ({ ...prev, [g.id]: s }));
            setSaved(false);
          }}
          hint={t(g.kind === 'list' ? 'loadSteps.listHint' : 'loadSteps.incrementHint')}
          error={errors[g.id]}
          keyboardType="numbers-and-punctuation"
        />
      ))}
      {groups.length > 0 && <Button label={t('loadSteps.save')} onPress={save} />}
      {saved && <Banner>{t('loadSteps.saved')}</Banner>}
    </Card>
  );
}
