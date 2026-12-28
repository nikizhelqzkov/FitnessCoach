import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, spacing, touch, type } from '../theme';

export interface Option<T extends string | number> {
  value: T;
  label: string;
  description?: string;
}

export function ChoiceList<T extends string | number>({
  options,
  selected,
  onToggle,
  multi = false,
}: Readonly<{
  options: readonly Option<T>[];
  selected: readonly T[];
  onToggle: (value: T) => void;
  multi?: boolean;
}>) {
  return (
    <View style={styles.list} accessibilityRole={multi ? undefined : 'radiogroup'}>
      {options.map((o) => {
        const checked = selected.includes(o.value);
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole={multi ? 'checkbox' : 'radio'}
            accessibilityState={{ checked }}
            onPress={() => onToggle(o.value)}
            style={({ pressed }) => [styles.option, checked && styles.optionChecked, pressed && styles.pressed]}>
            <View style={[styles.mark, multi ? styles.square : styles.round, checked && styles.markChecked]} />
            <View style={styles.optionText}>
              <Text style={[styles.label, checked && styles.labelChecked]}>{o.label}</Text>
              {o.description ? <Text style={styles.description}>{o.description}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chips<V extends string | number>({
  options,
  value,
  onChange,
}: Readonly<{
  options: readonly { value: V; label: string }[];
  value?: V;
  onChange: (v: V) => void;
}>) {
  return (
    <View style={styles.chips} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle({ label, value, onChange }: Readonly<{ label: string; value: boolean; onChange: (v: boolean) => void }>) {
  return <ChoiceList multi options={[{ value: 'on', label }]} selected={value ? ['on'] : []} onToggle={() => onChange(!value)} />;
}

export function NumberField({
  label,
  value,
  onChangeText,
  error,
}: Readonly<{
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  error?: string;
}>) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        keyboardType="decimal-pad"
        style={[styles.input, error ? styles.inputError : null]}
      />
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Hidden input without autocorrect, autofill or suggestions – the value must never leave the screen. */
export function SecretField({
  label,
  value,
  onChangeText,
  hint,
}: Readonly<{
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  hint?: string;
}>) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        importantForAutofill="no"
        spellCheck={false}
        style={[styles.input, styles.secret]}
      />
      {hint ? <Text style={styles.description}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  chip: {
    minWidth: touch.minHeight,
    minHeight: touch.minHeight,
    paddingHorizontal: spacing.m,
    borderRadius: touch.minHeight / 2,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipText: { fontSize: type.body, color: colors.text },
  chipTextOn: { color: colors.onPrimary, fontWeight: '700' },
  list: { gap: spacing.s },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    minHeight: touch.minHeight,
    padding: spacing.m,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionChecked: { borderColor: colors.primary, backgroundColor: '#EAF2EE' },
  pressed: { opacity: 0.7 },
  mark: { width: 22, height: 22, borderWidth: 2, borderColor: colors.textMuted },
  round: { borderRadius: 11 },
  square: { borderRadius: 4 },
  markChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  optionText: { flex: 1, gap: 2 },
  label: { fontSize: type.body, color: colors.text },
  labelChecked: { fontWeight: '700' },
  description: { fontSize: type.small, color: colors.textMuted },
  field: { gap: spacing.xs },
  fieldLabel: { fontSize: type.body, color: colors.text, fontWeight: '600' },
  input: {
    minHeight: touch.minHeight,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: spacing.m,
    fontSize: type.heading,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  inputError: { borderColor: colors.danger },
  secret: { fontSize: type.body },
  error: { color: colors.danger, fontSize: type.small },
});
