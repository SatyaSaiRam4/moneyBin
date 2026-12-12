import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useT } from '../../state/PrefsContext';
import { radii, spacing, type } from '../../theme';

const IVORY = '#FBF8F2';
const INK = '#1F1F1F';

/** The multicolour Google "G", drawn from Views (no image assets). */
export function GoogleG({
  size = 20,
  bg = IVORY,
}: {
  size?: number;
  bg?: string;
}) {
  const stroke = Math.max(2, Math.round(size * 0.2));
  const half = size / 2;
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden>
      <View
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: half,
            borderWidth: stroke,
          },
        ]}
      />
      {/* opening of the G (upper right) */}
      <View
        style={[
          styles.abs,
          {
            left: half,
            top: size * 0.16,
            width: half + 1,
            height: half - size * 0.16 - stroke / 2,
            backgroundColor: bg,
          },
        ]}
      />
      {/* crossbar */}
      <View
        style={[
          styles.abs,
          styles.bar,
          { left: half, top: half - stroke / 2, width: half, height: stroke },
        ]}
      />
    </View>
  );
}

export function GoogleButton({
  onPress,
  loading,
  disabled,
  label: labelProp,
  style,
}: {
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  label?: string;
  style?: ViewStyle;
}) {
  const t = useT();
  const label = labelProp ?? t('google.continue');
  const inactive = disabled || loading;
  return (
    <Pressable
      testID="google-sign-in"
      onPress={inactive ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        pressed && !inactive && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={INK} />
      ) : (
        <View style={styles.row}>
          <GoogleG />
          <Text style={styles.label}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ring: {
    borderTopColor: '#EA4335',
    borderLeftColor: '#FBBC05',
    borderBottomColor: '#34A853',
    borderRightColor: '#4285F4',
  },
  abs: { position: 'absolute' },
  bar: { backgroundColor: '#4285F4' },
  base: {
    minHeight: 52,
    borderRadius: radii.pill,
    backgroundColor: IVORY,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.12)',
    paddingHorizontal: spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  label: {
    ...type.bodyStrong,
    color: INK,
    letterSpacing: 0.3,
    marginLeft: spacing.md,
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  disabled: { opacity: 0.45 },
});
