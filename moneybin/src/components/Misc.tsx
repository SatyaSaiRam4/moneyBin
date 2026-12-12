import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { MIN_TOUCH, radii, spacing, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../state/PrefsContext';
import { Icon } from './Icon';

export function SwitchRow({
  title,
  subtitle,
  value,
  onValueChange,
  disabled,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        accessibilityLabel={title}
        trackColor={{ false: colors.surface3, true: colors.goldMuted }}
        thumbColor={value ? colors.gold : colors.textMuted}
      />
    </View>
  );
}

/** Label / value pair for detail screens. */
export function KeyValue({
  label,
  value,
  children,
}: {
  label: string;
  value?: string | null;
  children?: React.ReactNode;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View
      style={styles.kv}
      accessible
      accessibilityLabel={`${label}: ${value ?? ''}`}
    >
      <Text style={styles.kvLabel}>{label}</Text>
      {children ?? <Text style={styles.kvValue}>{value ?? '—'}</Text>}
    </View>
  );
}

/**
 * Floating "+" button. Sits just above the floating tab bar (safe-area aware); screens that
 * show it should pass `fabSpace` to <Screen> so the last content can scroll clear of it.
 */
export function Fab({
  onPress,
  label,
}: {
  onPress: () => void;
  label?: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? t('ui.addPayment')}
      style={({ pressed }) => [
        styles.fab,
        { bottom: 96 + Math.max(insets.bottom, spacing.md) },
        pressed && styles.pressed,
      ]}
      testID="fab"
    >
      <Icon name="plus" size={20} color={colors.onGold} />
      <Text style={styles.fabText} numberOfLines={1}>
        {label ?? t('ui.addPayment')}
      </Text>
    </Pressable>
  );
}

export function Divider() {
  const { colors } = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: colors.border,
        marginVertical: spacing.md,
      }}
    />
  );
}

export function GoldRule() {
  const { colors } = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: colors.hairlineGold,
        marginVertical: spacing.lg,
      }}
    />
  );
}

export function InfoNote({
  text,
  tone = 'muted',
}: {
  text: string;
  tone?: 'muted' | 'warning' | 'gold';
}) {
  const { colors } = useTheme();
  const fg =
    tone === 'warning'
      ? colors.warning
      : tone === 'gold'
      ? colors.goldLight
      : colors.textMuted;
  const bg =
    tone === 'warning'
      ? colors.warningBg
      : tone === 'gold'
      ? colors.goldMuted
      : colors.surface2;
  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: bg,
        borderRadius: radii.md,
        padding: spacing.md,
        marginVertical: spacing.sm,
      }}
    >
      <Icon
        name="alert"
        size={16}
        color={fg}
        style={{ marginTop: 3, marginRight: spacing.sm }}
      />
      <Text style={[type.small, { color: fg, flex: 1 }]}>{text}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: MIN_TOUCH + 12,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    title: { ...type.body, color: c.text },
    sub: {
      ...type.caption,
      color: c.textMuted,
      marginTop: 2,
      paddingRight: spacing.md,
    },
    kv: {
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    kvLabel: { ...type.label, color: c.textMuted, marginBottom: 4 },
    kvValue: { ...type.body, color: c.text },
    fab: {
      position: 'absolute',
      right: spacing.xl,
      flexDirection: 'row',
      minHeight: 64,
      paddingHorizontal: spacing.xl,
      borderRadius: 32,
      backgroundColor: c.gold,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: c.gold,
      shadowOpacity: 0.35,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
    },
    pressed: { transform: [{ scale: 0.96 }] },
    fabText: { ...type.button, color: c.onGold, marginLeft: spacing.sm },
  });
