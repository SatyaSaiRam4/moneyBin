import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, type, useStyles } from '../theme';
import type { Palette } from '../theme';
import { localDayHeading } from '../i18n/format';
import { usePrefs } from '../state/PrefsContext';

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
  const { t, prefs } = usePrefs();
  const text =
    label ?? (!dayKey ? '' : localDayHeading(t, prefs.language, dayKey));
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
