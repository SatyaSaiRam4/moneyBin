import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radii, spacing, type, useStyles } from '../theme';
import type { Palette } from '../theme';

interface Props<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  accessibilityLabel?: string;
  /** Each tab gets testID `${testIDPrefix}-${value}`. */
  testIDPrefix?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  testIDPrefix,
}: Props<T>) {
  const styles = useStyles(makeStyles);
  return (
    <View
      style={styles.wrap}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map(o => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={testIDPrefix ? `${testIDPrefix}-${o.value}` : undefined}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: sel }}
            style={[styles.item, sel && styles.itemSel]}
          >
            <Text
              style={[styles.text, sel && styles.textSel]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: {
      flexDirection: 'row',
      backgroundColor: c.surface2,
      borderRadius: radii.pill,
      padding: 3,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    item: {
      flex: 1,
      minHeight: 44,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
    },
    itemSel: {
      backgroundColor: c.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borderStrong,
    },
    text: { ...type.label, color: c.textMuted },
    textSel: { color: c.accent },
  });

/** v4 name: 2–4 tabs that split a big screen. */
export const SegmentedTabs = SegmentedControl;
