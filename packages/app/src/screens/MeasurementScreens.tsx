import type { Measurement } from '@fc/contracts';
import { toIsoUtc } from '@fc/planner';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { NumberField } from '../components/forms';
import { MeasurementChart } from '../components/MeasurementChart';
import { Body, Button, Card, Heading, Row, Screen, Title } from '../components/ui';
import { newId } from '../domain/ids';
import {
  chartData,
  checkMeasurement,
  formatDecimal,
  manualMeasurement,
  MEASUREMENT_LIMITS,
  previousValue,
  seriesOf,
  type MeasurementType,
} from '../domain/measurements';
import { useI18n } from '../i18n';
import { useAppState } from '../state';

const EXAMPLES: Record<MeasurementType, string> = { weight: '80,5', waist: '88' };

function ChartFor({ type, series }: Readonly<{ type: MeasurementType; series: Measurement[] }>) {
  const { t } = useI18n();
  const { today } = useAppState();
  const data = chartData(series, today());
  const last = data?.values.at(-1);
  if (!data || !last) return null;
  const unit = MEASUREMENT_LIMITS[type].unit;
  const label = t('measurements.chartLabel', { name: t(`measurements.names.${type}`), count: data.values.length, value: formatDecimal(last.value), unit });
  const average = data.average.at(-1)?.value ?? last.value;
  return (
    <>
      <MeasurementChart data={data} label={label} />
      <Body>{t('measurements.average', { value: formatDecimal(average), unit })}</Body>
    </>
  );
}

/** Progress tab: latest value and the chart; entry and history open on their own screen. */
export function MeasurementCard({ type, onOpen }: Readonly<{ type: MeasurementType; onOpen: () => void }>) {
  const { t } = useI18n();
  const { measurements } = useAppState();
  const series = seriesOf(measurements, type);
  const last = series.at(-1);
  const unit = MEASUREMENT_LIMITS[type].unit;
  const name = t(`measurements.names.${type}`);
  return (
    <Card>
      <Heading>{name}</Heading>
      {last ? <Body>{t('measurements.last', { value: formatDecimal(last.value), unit, date: last.localDate })}</Body> : <Body muted>{t('measurements.empty')}</Body>}
      <ChartFor type={type} series={series} />
      <Button variant="secondary" label={t('measurements.open', { name })} onPress={onOpen} />
    </Card>
  );
}

function useMeasurementEntry(type: MeasurementType, series: Measurement[]) {
  const { t } = useI18n();
  const { profile, saveMeasurements, clock, today } = useAppState();
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<Measurement>();
  const [error, setError] = useState<string>();
  const { unit, min, max } = MEASUREMENT_LIMITS[type];

  const commit = async (value: number) => {
    if (!profile) return;
    const nowUtc = toIsoUtc(clock.nowUtcMs());
    const m = editing
      ? { ...editing, value, updatedAtUtc: nowUtc }
      : manualMeasurement(type, value, { id: newId(), profileId: profile.id, nowUtc, localDate: today() });
    await saveMeasurements([m]);
    setText('');
    setEditing(undefined);
  };

  const submit = () => {
    const at = editing?.measuredAtUtc ?? toIsoUtc(clock.nowUtcMs());
    const check = checkMeasurement(type, text, previousValue(series, at, editing?.id));
    setError(check.status === 'invalid' ? t('measurements.invalid', { min, max, unit, example: EXAMPLES[type] }) : undefined);
    if (check.status === 'ok') void commit(check.value);
    if (check.status !== 'confirm') return;
    const diff = `${check.diff > 0 ? '+' : ''}${formatDecimal(check.diff)}`;
    Alert.alert(t('measurements.jumpTitle'), t('measurements.jumpBody', { diff, unit }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('measurements.jumpSave'), onPress: () => void commit(check.value) },
    ]);
  };

  const edit = (m: Measurement) => {
    setEditing(m);
    setText(formatDecimal(m.value));
    setError(undefined);
  };
  const cancel = () => {
    setEditing(undefined);
    setText('');
    setError(undefined);
  };
  return { text, setText, editing, error, submit, edit, cancel };
}

function EntryRow({ m, onEdit }: Readonly<{ m: Measurement; onEdit: (m: Measurement) => void }>) {
  const { t } = useI18n();
  const { deleteMeasurement } = useAppState();
  const unit = MEASUREMENT_LIMITS[m.type].unit;
  const value = formatDecimal(m.value);
  const confirmDelete = () =>
    Alert.alert(t('measurements.delete'), t('measurements.deleteConfirm', { value, unit, date: m.localDate }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('measurements.delete'), style: 'destructive', onPress: () => void deleteMeasurement(m.id) },
    ]);
  return (
    <Card>
      <Heading>{`${m.localDate} · ${t('measurements.value', { value, unit })}`}</Heading>
      {m.source !== 'manual' && <Body muted>{t('measurements.fromHealth')}</Body>}
      <Row>
        {m.source === 'manual' && <Button variant="secondary" label={t('measurements.edit')} onPress={() => onEdit(m)} />}
        <Button variant="danger" label={t('measurements.delete')} onPress={confirmDelete} />
      </Row>
    </Card>
  );
}

export function MeasurementScreen({ type }: Readonly<{ type: MeasurementType }>) {
  const { t } = useI18n();
  const { measurements } = useAppState();
  const series = seriesOf(measurements, type);
  const entry = useMeasurementEntry(type, series);
  return (
    <Screen underHeader>
      <Title>{t(`measurements.names.${type}`)}</Title>
      <Card>
        {entry.editing && <Body muted>{t('measurements.editing', { date: entry.editing.localDate })}</Body>}
        <NumberField label={t(`measurements.labels.${type}`)} value={entry.text} onChangeText={entry.setText} {...(entry.error ? { error: entry.error } : {})} />
        <Row>
          <Button label={t(entry.editing ? 'measurements.saveEdit' : 'measurements.save')} onPress={entry.submit} />
          {entry.editing && <Button variant="secondary" label={t('common.cancel')} onPress={entry.cancel} />}
        </Row>
      </Card>
      <ChartFor type={type} series={series} />
      <Body muted>{t('measurements.note')}</Body>
      {series.length === 0 && <Body muted>{t('measurements.empty')}</Body>}
      {[...series].reverse().map((m) => (
        <EntryRow key={m.id} m={m} onEdit={entry.edit} />
      ))}
    </Screen>
  );
}
