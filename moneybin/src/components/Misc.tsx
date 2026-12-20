import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  radii,
  ROW_HEIGHT,
  spacing,
  TAB_BAR_HEIGHT,
  type,
  useStyles,
  useTheme,
} from '../theme';
import type { Palette } from '../theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '../state/PrefsContext';
import { Icon, type IconName } from './Icon';
import { IconTile } from './Premium';

export function SwitchRow({
  title,
  subtitle,
  value,
  onValueChange,
  disabled,
  icon,
  glyph,
  divider,
  testID,
}: {
  title: string;
  /** @deprecated v4 rows have no second line; the switch state says it all. */
  subtitle?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
  icon?: IconName;
  glyph?: IconName;
  divider?: boolean;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={[styles.switchRow, divider && styles.divider]}>
      {icon || glyph ? (
        <View style={styles.tileWrap}>
          <IconTile icon={icon} glyph={glyph} />
        </View>
      ) : null}
      <View style={styles.flex}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
      </View>
      <Switch
        testID={testID}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        accessibilityLabel={title}
        trackColor={{ false: colors.borderStrong, true: colors.accent }}
        thumbColor={value ? colors.onAccent : colors.surface}
        ios_backgroundColor={colors.borderStrong}
      />
    </View>
  );
}
(SwitchRow as unknown as { isPremiumRow: boolean }).isPremiumRow = true;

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
 * Floating "＋ words" action button, bottom-right, just above the tab bar (safe-area aware).
 * One per screen, for the main action. Pass `fabSpace` to <Screen> so the last row scrolls clear.
 * Pass `bare` when the screen has no tab bar under it (pushed screens): it then sits lower.
 */
export function Fab({
  onPress,
  label,
  bare,
}: {
  onPress: () => void;
  label?: string;
  bare?: boolean;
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
        {
          bottom:
            (bare ? 0 : TAB_BAR_HEIGHT) + insets.bottom + spacing.lg,
        },
        pressed && styles.pressed,
      ]}
      testID="fab"
    >
      <Icon name="plus" size={20} color={colors.onAccent} />
      <Text style={styles.fabText} numberOfLines={2}>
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
        backgroundColor: colors.border,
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
      minHeight: ROW_HEIGHT,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.lg,
    },
    divider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    tileWrap: { marginRight: spacing.md },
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
      minHeight: 60,
      paddingHorizontal: spacing.xl,
      borderRadius: 30,
      backgroundColor: c.accent,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: c.shadow,
      shadowOpacity: 0.22,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 6,
    },
    pressed: { transform: [{ scale: 0.96 }] },
    fabText: { ...type.button, color: c.onAccent, marginLeft: spacing.sm },
  });
