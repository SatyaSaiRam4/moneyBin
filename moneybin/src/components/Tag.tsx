import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SOURCE_TONES, radii, toneColors, useTheme } from '../theme';
import type { ToneName } from '../theme';
import { Icon, type IconName } from './Icon';

/**
 * A small rounded chip: the time of a payment ("3:20 PM"), where it came from ("PhonePe", "Bank",
 * "Email"), a status. One word or a time, never a sentence. Tones: see theme/tones.ts.
 */
export function Tag({
  label,
  tone = 'neutral',
  icon,
  testID,
}: {
  label: string;
  tone?: ToneName;
  icon?: IconName;
  testID?: string;
}) {
  const { colors } = useTheme();
  const pal = toneColors(colors, tone);
  return (
    <View
      style={[styles.tag, { backgroundColor: pal.bg, borderColor: pal.line }]}
      testID={testID}
    >
      {icon ? <Icon name={icon} size={11} color={pal.fg} /> : null}
      <Text
        style={[styles.text, { color: pal.fg }]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
      >
        {label}
      </Text>
    </View>
  );
}

/** The tone a payment source uses (bank = slate, PhonePe = violet, Paytm = blue, GPay = amber …). */
export function sourceTone(key: string | null | undefined): ToneName {
  return (key && SOURCE_TONES[key]) || 'neutral';
}

const styles = StyleSheet.create({
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  text: { fontSize: 12, lineHeight: 17, fontWeight: '600' },
});
