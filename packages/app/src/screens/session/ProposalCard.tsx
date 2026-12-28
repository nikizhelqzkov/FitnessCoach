import { localize } from '@fc/contracts';
import { getExercise } from '@fc/content';
import React from 'react';
import { Body, Button, Card, Heading, Row } from '../../components/ui';
import type { Proposal } from '../../domain/adaptation';
import { useI18n } from '../../i18n';

/** One adaptation decision; changes that need confirmation get accept/decline buttons. */
export function ProposalCard({
  proposal: p,
  applied,
  onAccept,
  onDecline,
}: Readonly<{ proposal: Proposal; applied: boolean; onAccept: () => void; onDecline: () => void }>) {
  const { t, locale } = useI18n();
  const patternLabel = p.change?.kind === 'level' ? t(`patterns.${p.change.pattern}`) : '';
  return (
    <Card>
      <Heading>{t('feedback.proposal')}</Heading>
      <Body>{t(`reasons.${p.reasonCode}`)}</Body>
      {p.change?.kind === 'work_rest' && <Body>{`${p.change.fromWorkSec}/${60 - p.change.fromWorkSec} → ${p.change.toWorkSec}/${60 - p.change.toWorkSec}`}</Body>}
      {p.change?.kind === 'level' && <Body>{`${patternLabel}: ${p.change.fromLevel} → ${p.change.toLevel}`}</Body>}
      {p.change?.kind === 'load' && (
        <Body>{`${localize(getExercise(p.change.exerciseId)?.name ?? { bg: p.change.exerciseId }, locale)}: ${p.change.fromKg} → ${p.change.toKg} kg`}</Body>
      )}
      {p.requiresConfirmation && !applied && (
        <Row>
          <Button label={t('feedback.accept')} onPress={onAccept} />
          <Button variant="secondary" label={t('feedback.decline')} onPress={onDecline} />
        </Row>
      )}
    </Card>
  );
}
