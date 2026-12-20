import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useT } from '../state/PrefsContext';
import { MIN_TOUCH, radii, spacing, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { BigActionButton } from './BigActionButton';
import { Icon, type IconName } from './Icon';

/** Old empty-state emoji → the drawn icon that replaces them (no emoji is ever drawn). */
const EMPTY_ICON: Record<string, IconName> = {
  '🧾': 'receipt',
  '✅': 'check',
  '💸': 'arrowOut',
  '📨': 'share',
  '📤': 'arrowOut',
  '📥': 'arrowIn',
  '🤝': 'people',
  '👥': 'people',
  '🏠': 'people',
  '📅': 'calendar',
  '🕘': 'calendar',
  '🔎': 'search',
  '🔔': 'bell',
  '🏦': 'bank',
};

/**
 * Empty state that says what to do next, with a big button.
 * "No payments yet. Tap below to add your first one." [＋ Add a payment]
 */
export function PlainEmptyState({
  glyph = '📭',
  title,
  body,
  actionLabel,
  actionGlyph,
  onAction,
  secondaryLabel,
  secondaryGlyph,
  onSecondary,
  testID,
}: {
  glyph?: string;
  title: string;
  body?: string;
  actionLabel?: string;
  actionGlyph?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  secondaryGlyph?: string;
  onSecondary?: () => void;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.empty} testID={testID}>
      <View
        accessible
        accessibilityLabel={body ? `${title}. ${body}` : title}
        style={styles.center}
      >
        <View style={styles.bigIcon}>
          <Icon name={EMPTY_ICON[glyph] ?? 'inbox'} size={30} color={colors.accent} />
        </View>
        <Text style={styles.title}>{title}</Text>
        {body ? <Text style={styles.body}>{body}</Text> : null}
      </View>
      {actionLabel && onAction ? (
        <BigActionButton
          label={actionLabel}
          glyph={actionGlyph}
          onPress={onAction}
          style={styles.mtL}
        />
      ) : null}
      {secondaryLabel && onSecondary ? (
        <BigActionButton
          label={secondaryLabel}
          glyph={secondaryGlyph}
          variant="secondary"
          onPress={onSecondary}
          style={styles.mtS}
        />
      ) : null}
    </View>
  );
}

/**
 * "More options ▾" — tucks rarely used controls away without removing them (one tap to open).
 * Opens by itself when `initiallyOpen` (e.g. an item already uses an advanced value).
 */
export function MoreOptions({
  label,
  openLabel,
  children,
  initiallyOpen = false,
  testID,
}: {
  label?: string;
  openLabel?: string;
  children: React.ReactNode;
  initiallyOpen?: boolean;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  const [open, setOpen] = useState(initiallyOpen);
  const text = open
    ? openLabel ?? t('simple.fewerOptions')
    : label ?? t('simple.moreOptions');
  return (
    <View style={styles.more}>
      <Pressable
        onPress={() => setOpen(o => !o)}
        accessibilityRole="button"
        accessibilityLabel={text}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.moreBtn, pressed && styles.pressed]}
        testID={testID}
      >
        <Text style={styles.moreText}>{text}</Text>
        <Icon
          name="chevronDown"
          size={16}
          color={colors.gold}
          style={open ? styles.flip : undefined}
        />
      </Pressable>
      {open ? <View style={styles.moreBody}>{children}</View> : null}
    </View>
  );
}

/** Big friendly confirmation: "✓ Saved" + one plain sentence + buttons. */
export function SuccessPanel({
  title,
  sentence,
  children,
}: {
  title: string;
  sentence: string;
  children?: React.ReactNode;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.success}>
      <View
        accessible
        accessibilityRole="alert"
        accessibilityLabel={`${title}. ${sentence}`}
        style={styles.center}
      >
        <View style={styles.tick}>
          <Text style={styles.tickText} allowFontScaling={false}>
            ✓
          </Text>
        </View>
        <Text style={styles.successTitle}>{title}</Text>
        <Text style={styles.sentence}>{sentence}</Text>
      </View>
      <View style={styles.mtL}>{children}</View>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    empty: { paddingVertical: spacing.xxl },
    center: { alignItems: 'center' },
    bigIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: c.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.md,
    },
    title: { ...type.heading, color: c.text, textAlign: 'center' },
    body: {
      ...type.lead,
      color: c.textMuted,
      textAlign: 'center',
      marginTop: spacing.sm,
    },
    mtL: { marginTop: spacing.xl, alignSelf: 'stretch' },
    mtS: { marginTop: spacing.sm },
    more: { marginTop: spacing.md },
    moreBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.hairlineGold,
      backgroundColor: c.surface,
    },
    pressed: { opacity: 0.75 },
    moreText: { ...type.bodyStrong, color: c.gold, flex: 1 },
    flip: { transform: [{ rotate: '180deg' }] },
    moreBody: { paddingTop: spacing.md },
    success: { flex: 1, justifyContent: 'center', paddingVertical: spacing.xxl },
    tick: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: c.moneyInBg,
      borderWidth: 2,
      borderColor: c.moneyIn,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.lg,
    },
    tickText: { fontSize: 44, lineHeight: 52, color: c.moneyIn, fontWeight: '700' },
    successTitle: { ...type.title, color: c.text, textAlign: 'center' },
    sentence: {
      ...type.lead,
      color: c.text,
      textAlign: 'center',
      marginTop: spacing.sm,
    },
  });
