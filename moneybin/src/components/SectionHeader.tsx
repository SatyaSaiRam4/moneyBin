import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { spacing, type, useTheme } from '../theme';

export function SectionHeader({
  title,
  actionLabel,
  onAction,
  style,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: object;
  /** @deprecated ignored (the ⓘ is gone). */
  tipKeys?: readonly string[];
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, style]}>
      <View style={styles.titleWrap}>
        <Text
          style={[type.section, styles.title, { color: colors.textMuted }]}
          accessibilityRole="header"
        >
          {title}
        </Text>
      </View>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={styles.action}
          hitSlop={6}
        >
          <Text style={[type.label, { color: colors.accent }]}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    minHeight: 28,
    paddingHorizontal: spacing.xs,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  title: { flexShrink: 1 },
  action: {
    minHeight: 36,
    justifyContent: 'center',
    paddingLeft: spacing.md,
  },
});
