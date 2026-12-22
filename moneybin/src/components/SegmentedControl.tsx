import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radii, spacing, toneColors, type, useStyles, useTheme } from '../theme';
import type { Palette, ToneName } from '../theme';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** A second small line inside the segment, e.g. an amount "₹1,200". */
  sub?: string;
  /** Colour of the label / sub (and the selected border): in = green, out = red… */
  tone?: ToneName;
  /** Spoken label (defaults to "label, sub"). */
  accessibilityLabel?: string;
}

interface Props<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  accessibilityLabel?: string;
  /** Each tab gets testID `${testIDPrefix}-${value}`. */
  testIDPrefix?: string;
  testID?: string;
}

/**
 * ONE segmented control for 2–4 choices (tabs or filters). The selected segment is a white pill
 * with a 1 px tone border; segments may carry a tone-coloured amount ("To get ₹1,200").
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  testIDPrefix,
  testID,
}: Props<T>) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View
      style={styles.wrap}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {options.map(o => {
        const sel = o.value === value;
        const pal = o.tone ? toneColors(colors, o.tone) : null;
        const fg = pal ? pal.fg : sel ? colors.accent : colors.textMuted;
        return (
          <Pressable
            key={o.value}
            testID={testIDPrefix ? `${testIDPrefix}-${o.value}` : undefined}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityLabel={
              o.accessibilityLabel ?? (o.sub ? `${o.label}, ${o.sub}` : o.label)
            }
            accessibilityState={{ selected: sel }}
            style={[
              styles.item,
              sel && styles.itemSel,
              sel && { borderColor: pal ? pal.fg : colors.accent },
            ]}
          >
            <Text
              style={[styles.text, { color: sel || !o.sub ? fg : colors.textMuted }, sel && styles.bold]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
              {o.label}
            </Text>
            {o.sub ? (
              <Text
                style={[styles.sub, { color: fg }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                maxFontSizeMultiplier={1.3}
              >
                {o.sub}
              </Text>
            ) : null}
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
      borderRadius: radii.lg,
      padding: 3,
      borderWidth: 1,
      borderColor: c.border,
    },
    item: {
      flex: 1,
      minHeight: 44,
      borderRadius: radii.md,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
      paddingVertical: 4,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    itemSel: { backgroundColor: c.surface },
    text: { ...type.label, textAlign: 'center' },
    bold: { fontWeight: '700' },
    sub: {
      ...type.caption,
      fontWeight: '700',
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
  });

/** v4 name: 2–4 tabs that split a big screen. */
export const SegmentedTabs = SegmentedControl;
