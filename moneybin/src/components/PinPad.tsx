import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radii, spacing, type, useStyles, useTheme, type Palette } from '../theme';
import { Icon } from './Icon';

export type PinKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'del'
  | 'bio';

/** Row of PIN dots: filled for entered digits, outlined for the rest. */
export function PinDots({
  length,
  filled,
  error,
}: {
  length: number;
  filled: number;
  error?: boolean;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View
      style={styles.dots}
      accessible
      accessibilityLabel={`${filled} of ${length}`}
    >
      {Array.from({ length }, (_, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            i < filled && styles.dotOn,
            error && styles.dotError,
          ]}
        />
      ))}
    </View>
  );
}

/** Serif numeric keypad, same feel as the add-payment amount pad. */
export function PinPad({
  onKey,
  showBiometric,
  biometricLabel,
  deleteLabel,
  disabled,
}: {
  onKey: (k: PinKey) => void;
  showBiometric?: boolean;
  biometricLabel: string;
  deleteLabel: string;
  disabled?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const keys: (PinKey | null)[] = [
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    showBiometric ? 'bio' : null,
    '0',
    'del',
  ];
  return (
    <View style={styles.pad}>
      {keys.map((k, i) =>
        k === null ? (
          <View key={`empty-${i}`} style={styles.key} />
        ) : (
          <Pressable
            key={k}
            disabled={disabled}
            onPress={() => onKey(k)}
            accessibilityRole="button"
            accessibilityLabel={
              k === 'del' ? deleteLabel : k === 'bio' ? biometricLabel : k
            }
            testID={`pin-${k}`}
            style={({ pressed }) => [styles.key, pressed && styles.keyPressed]}
          >
            {k === 'bio' ? (
              <FingerprintGlyph />
            ) : k === 'del' ? (
              <Icon name="backspace" size={28} color={colors.textMuted} />
            ) : (
              <Text style={styles.keyText} maxFontSizeMultiplier={1.4}>
                {k}
              </Text>
            )}
          </Pressable>
        ),
      )}
    </View>
  );
}

/** Concentric arcs suggesting a fingerprint, drawn with plain Views. */
function FingerprintGlyph() {
  return <FingerprintMark size={26} />;
}

/**
 * The fingerprint mark at any size (lock screen hero button, Maya card). Gold by default; arcs open at
 * the bottom like a finger's ridges.
 */
export function FingerprintMark({
  size = 26,
  color,
}: {
  size?: number;
  color?: string;
}) {
  const { colors } = useTheme();
  const c = color ?? colors.gold;
  const ratios = size > 40 ? [1, 0.78, 0.56, 0.34] : [1, 0.69, 0.38];
  const bw = Math.max(1.5, Math.round(size / 18));
  return (
    <View style={[fpStyles.box, { width: size, height: size }]}>
      {ratios.map(r => {
        const d = size * r;
        return (
          <View
            key={r}
            style={[
              fpStyles.ring,
              {
                width: d,
                height: d,
                borderRadius: d / 2,
                top: size / 2 - d / 2,
                borderWidth: bw,
                borderColor: c,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const fpStyles = StyleSheet.create({
  box: { alignItems: 'center' },
  ring: { position: 'absolute', borderBottomColor: 'transparent' },
});

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    dots: {
      flexDirection: 'row',
      justifyContent: 'center',
      marginVertical: spacing.xl,
    },
    dot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 1.5,
      borderColor: c.gold,
      marginHorizontal: spacing.sm,
    },
    dotOn: { backgroundColor: c.gold },
    dotError: { borderColor: c.moneyOut, backgroundColor: c.moneyOutBg },
    pad: { flexDirection: 'row', flexWrap: 'wrap', width: '100%' },
    key: {
      width: '33.33%',
      minHeight: 64,
      paddingVertical: spacing.sm,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radii.md,
    },
    keyPressed: { backgroundColor: c.surface2 },
    keyText: { fontFamily: type.serif, fontSize: 28, color: c.text },
    delText: { fontSize: 24, color: c.textMuted },
  });
