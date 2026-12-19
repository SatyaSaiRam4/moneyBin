import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { StringKey } from '../i18n';
import { MIN_TOUCH, spacing, type, useTheme } from '../theme';
import { InfoTip } from './InfoTip';

export function SectionHeader({
  title,
  actionLabel,
  onAction,
  style,
  tipKeys,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: object;
  /** Small ⓘ after the title (translation keys of 1–2 short lines). */
  tipKeys?: StringKey[];
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, style]}>
      <View style={styles.titleWrap}>
        <Text
          style={[type.bodyStrong, styles.title, { color: colors.text }]}
          accessibilityRole="header"
        >
          {title}
        </Text>
        {tipKeys ? <InfoTip tipKeys={tipKeys} about={title} /> : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={styles.action}
          hitSlop={6}
        >
          <Text style={[type.bodyStrong, { color: colors.accent }]}>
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
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    minHeight: MIN_TOUCH - 8,
  },
  titleWrap: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  title: { fontSize: 18, flexShrink: 1 },
  action: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingLeft: spacing.md,
  },
});
