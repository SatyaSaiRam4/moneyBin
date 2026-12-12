import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH, spacing, type, useTheme } from '../theme';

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
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, style]}>
      <View style={styles.titleWrap}>
        <View style={[styles.rule, { backgroundColor: colors.gold }]} />
        <Text
          style={[type.bodyStrong, styles.title, { color: colors.text }]}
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
          <Text style={[type.bodyStrong, { color: colors.gold }]}>
            {actionLabel} ›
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
    marginTop: spacing.xxl,
    marginBottom: spacing.sm,
    minHeight: MIN_TOUCH - 8,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  title: { fontSize: 18, flexShrink: 1 },
  rule: { width: 14, height: 1, marginRight: spacing.sm },
  action: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingLeft: spacing.md,
  },
});
