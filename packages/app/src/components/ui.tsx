import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, touch, type } from '../theme';

/** `underHeader`: the native stack header already covers the top inset. */
export function Screen({
  children,
  scroll = true,
  underHeader = false,
}: Readonly<{
  children: React.ReactNode;
  scroll?: boolean;
  underHeader?: boolean;
}>) {
  // The last button must clear the gesture bar and stay reachable with a thumb.
  const bottom = { paddingBottom: useSafeAreaInsets().bottom + spacing.xl * 2 };
  return (
    <SafeAreaView style={styles.screen} edges={underHeader ? ['left', 'right'] : ['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView contentContainerStyle={[styles.content, bottom]}>{children}</ScrollView>
      ) : (
        <View style={[styles.content, bottom]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Title({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Text style={styles.title} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Heading({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Text style={styles.heading} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Body({ children, muted = false }: Readonly<{ children: React.ReactNode; muted?: boolean }>) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}

export function Card({ children, style }: Readonly<{ children: React.ReactNode; style?: ViewStyle }>) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Banner({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Text style={styles.bannerText}>{children}</Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
}: Readonly<{
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}>) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'danger' && styles.buttonDanger,
        (pressed || disabled) && styles.pressed,
      ]}>
      <Text style={[styles.buttonText, variant === 'secondary' && styles.buttonTextSecondary]}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children }: Readonly<{ children: React.ReactNode }>) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.m, gap: spacing.m },
  title: { fontSize: type.title, fontWeight: '700', color: colors.text },
  heading: { fontSize: type.heading, fontWeight: '700', color: colors.text },
  body: { fontSize: type.body, color: colors.text, lineHeight: type.body * 1.4 },
  muted: { color: colors.textMuted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.m,
    gap: spacing.s,
  },
  banner: { backgroundColor: colors.warningBg, borderRadius: 8, padding: spacing.s, borderWidth: 1, borderColor: colors.accent },
  bannerText: { fontSize: type.small, color: colors.text, fontWeight: '600' },
  button: {
    minHeight: touch.minHeight,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.m,
  },
  buttonSecondary: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.primary },
  buttonDanger: { backgroundColor: colors.danger },
  pressed: { opacity: 0.6 },
  buttonText: { color: colors.onPrimary, fontSize: type.body, fontWeight: '700' },
  buttonTextSecondary: { color: colors.primary },
  row: { flexDirection: 'row', gap: spacing.s, alignItems: 'center', flexWrap: 'wrap' },
});
