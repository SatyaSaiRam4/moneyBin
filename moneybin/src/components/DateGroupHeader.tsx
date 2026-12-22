import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, type, useStyles } from '../theme';
import type { Palette } from '../theme';
import { useT } from '../state/PrefsContext';
import { addDaysToKey, dayHeading, istDayKey } from '../utils/date';

/** Small letter-spaced day label above a card of rows: "Today", "Yesterday", "12 Dec". */
export function DateGroupHeader({
  dayKey,
  label,
}: {
  /** IST day key `YYYY-MM-DD` (turned into Today / Yesterday / date). */
  dayKey?: string;
  label?: string;
}) {
  const styles = useStyles(makeStyles);
  const t = useT();
  const today = istDayKey(new Date());
  const text =
    label ??
    (!dayKey
      ? ''
      : dayKey === today
      ? t('add.today')
      : dayKey === addDaysToKey(today, -1)
      ? t('add.yesterday')
      : dayHeading(dayKey));
  return (
    <View style={styles.row}>
      <Text style={styles.text} accessibilityRole="header">
        {text}
      </Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: spacing.lg,
      marginBottom: spacing.sm,
      paddingHorizontal: spacing.xs,
    },
    text: { ...type.section, color: c.textMuted },
  });
