import type { FoodEntry } from '@fc/contracts';
import { addDays, toIsoUtc } from '@fc/planner';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Chips, NumberField, TextField, Toggle } from '../components/forms';
import { Body, Button, Card, Heading, Row, Screen, Title } from '../components/ui';
import {
  checkFoodDraft,
  dayTotals,
  draftFromEntry,
  emptyFoodDraft,
  entriesOn,
  entryKcal,
  FOOD_STATES,
  localTimeOf,
  type FoodDraft,
  type FoodField,
} from '../domain/food';
import { newId } from '../domain/ids';
import { parseDecimal } from '../domain/inputs';
import { useI18n } from '../i18n';
import { useAppState } from '../state';

type T = ReturnType<typeof useI18n>['t'];

function kcalText(kcal: number | undefined, t: T): string {
  return kcal === undefined ? t('food.unknownKcal') : t('food.kcal', { value: kcal });
}

function TotalsLines({ entries }: Readonly<{ entries: FoodEntry[] }>) {
  const { t } = useI18n();
  const totals = dayTotals(entries);
  return (
    <>
      <Heading>{totals.complete ? t('food.total', { kcal: totals.kcal }) : t('food.totalIncomplete', { kcal: totals.kcal, count: totals.unknown })}</Heading>
      {totals.waterMl > 0 && <Body>{t('food.water', { ml: totals.waterMl })}</Body>}
      {totals.habits > 0 && <Body>{t('food.habits', { count: totals.habits })}</Body>}
    </>
  );
}

/** Progress tab: today's totals and the way into the journal. */
export function FoodTodayCard({ onOpen }: Readonly<{ onOpen: () => void }>) {
  const { t } = useI18n();
  const { food, today } = useAppState();
  const entries = entriesOn(food, today());
  return (
    <Card>
      <Heading>{t('screens.progress.foodToday')}</Heading>
      {entries.length === 0 ? <Body muted>{t('food.empty')}</Body> : <TotalsLines entries={entries} />}
      <Button variant="secondary" label={t('food.title')} onPress={onOpen} />
    </Card>
  );
}

function FoodForm({
  initial,
  editing,
  onSave,
  onCancel,
}: Readonly<{ initial: FoodDraft; editing: boolean; onSave: (d: FoodDraft) => Promise<FoodField[]>; onCancel: () => void }>) {
  const { t } = useI18n();
  const [d, setD] = useState(initial);
  const [invalid, setInvalid] = useState<FoodField[]>([]);
  const set = (patch: Partial<FoodDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const errorFor = (f: FoodField) => (invalid.includes(f) ? { error: t(`food.invalid.${f}`) } : {});
  const grams = parseDecimal(d.grams);
  const per100 = parseDecimal(d.kcalPer100g);
  const preview = entryKcal({ ...(grams === undefined ? {} : { portionGrams: grams }), ...(per100 === undefined ? {} : { kcalPer100g: per100 }) });
  return (
    <Card>
      <TextField label={t('food.time')} value={d.time} onChangeText={(time) => set({ time })} keyboardType="numbers-and-punctuation" {...errorFor('time')} />
      <TextField label={t('food.description')} value={d.description} onChangeText={(description) => set({ description })} {...errorFor('description')} />
      <NumberField label={t('food.grams')} value={d.grams} onChangeText={(v) => set({ grams: v })} {...errorFor('grams')} />
      <NumberField label={t('food.kcalPer100g')} value={d.kcalPer100g} onChangeText={(v) => set({ kcalPer100g: v })} {...errorFor('kcalPer100g')} />
      <Body>{`= ${kcalText(preview, t)}`}</Body>
      <Body>{t('food.state')}</Body>
      <Chips options={FOOD_STATES.map((s) => ({ value: s, label: t(`food.states.${s}`) }))} value={d.state} onChange={(state) => set({ state })} />
      <NumberField label={t('food.waterMl')} value={d.waterMl} onChangeText={(v) => set({ waterMl: v })} {...errorFor('waterMl')} />
      <Toggle label={t('food.habit')} value={d.habitDone} onChange={(habitDone) => set({ habitDone })} />
      <Body muted>{t('food.habitHint')}</Body>
      <Row>
        <Button label={t(editing ? 'food.saveEdit' : 'food.save')} onPress={() => void onSave(d).then(setInvalid)} />
        <Button variant="secondary" label={t('common.cancel')} onPress={onCancel} />
      </Row>
    </Card>
  );
}

function EntryCard({ e, onEdit }: Readonly<{ e: FoodEntry; onEdit: () => void }>) {
  const { t } = useI18n();
  const { deleteFood } = useAppState();
  const state = t(`food.states.${e.state}`);
  const detail = e.portionGrams === undefined ? t('food.detailNoPortion', { state }) : t('food.detail', { grams: String(e.portionGrams).replace('.', ','), state });
  const confirmDelete = () =>
    Alert.alert(t('food.delete'), t('food.deleteConfirm', { name: e.description }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('food.delete'), style: 'destructive', onPress: () => void deleteFood(e.id) },
    ]);
  return (
    <Card>
      <Heading>{`${e.time} · ${e.description}`}</Heading>
      <Body>{`${detail} · ${kcalText(entryKcal(e), t)}`}</Body>
      {e.waterMl !== undefined && e.waterMl > 0 && <Body>{t('food.water', { ml: e.waterMl })}</Body>}
      {e.habitDone === true && <Body>{t('food.habit')}</Body>}
      <Row>
        <Button variant="secondary" label={t('food.edit')} onPress={onEdit} />
        <Button variant="danger" label={t('food.delete')} onPress={confirmDelete} />
      </Row>
    </Card>
  );
}

type FormState = { entry?: FoodEntry; draft: FoodDraft } | undefined;

export function FoodJournalScreen() {
  const { t } = useI18n();
  const { profile, food, today, clock, saveFood } = useAppState();
  const [date, setDate] = useState(() => today());
  const [form, setForm] = useState<FormState>();
  const entries = entriesOn(food, date);

  const save = async (d: FoodDraft): Promise<FoodField[]> => {
    const check = checkFoodDraft(d);
    if (!check.ok) return check.invalid;
    if (!profile) return [];
    const base = form?.entry;
    await saveFood({
      schemaVersion: 2,
      id: base?.id ?? newId(),
      profileId: profile.id,
      localDate: base?.localDate ?? date,
      ...check.value,
      updatedAtUtc: toIsoUtc(clock.nowUtcMs()),
    });
    setForm(undefined);
    return [];
  };

  return (
    <Screen underHeader>
      <Title>{date}</Title>
      <Body muted>{t('food.intro')}</Body>
      <Row>
        <Button variant="secondary" label={t('food.previousDay')} onPress={() => setDate((d) => addDays(d, -1))} />
        {date < today() && <Button variant="secondary" label={t('food.nextDay')} onPress={() => setDate((d) => addDays(d, 1))} />}
      </Row>
      <Card>
        {entries.length === 0 ? <Body muted>{t('food.empty')}</Body> : <TotalsLines entries={entries} />}
      </Card>
      {form ? (
        <FoodForm key={form.entry?.id ?? 'new'} initial={form.draft} editing={!!form.entry} onSave={save} onCancel={() => setForm(undefined)} />
      ) : (
        <Button label={t('food.add')} onPress={() => setForm({ draft: emptyFoodDraft(localTimeOf(clock.nowUtcMs(), clock.timezone())) })} />
      )}
      {entries.map((e) => (
        <EntryCard key={e.id} e={e} onEdit={() => setForm({ entry: e, draft: draftFromEntry(e) })} />
      ))}
    </Screen>
  );
}
