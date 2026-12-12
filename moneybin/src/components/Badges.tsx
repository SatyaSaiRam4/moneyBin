import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TxnStatus } from '../api/types';
import { radii, spacing, type, useTheme } from '../theme';
import { useT } from '../state/PrefsContext';

type Tone = 'neutral' | 'gold' | 'in' | 'out' | 'warning';

export function Badge({
  label,
  tone = 'neutral',
  accessibilityLabel,
}: {
  label: string;
  tone?: Tone;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const map: Record<Tone, [string, string]> = {
    neutral: [colors.surface3, colors.textMuted],
    gold: [colors.goldMuted, colors.goldLight],
    in: [colors.moneyInBg, colors.moneyIn],
    out: [colors.moneyOutBg, colors.moneyOut],
    warning: [colors.warningBg, colors.warning],
  };
  const [bg, fg] = map[tone];
  return (
    <View
      style={[styles.badge, { backgroundColor: bg }]}
      accessible
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <Text style={[styles.text, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Transaction status, with explicit text (never colour alone). */
export function StatusBadge({
  status,
  estimated,
}: {
  status: TxnStatus;
  estimated?: boolean;
}) {
  const t = useT();
  if (estimated) {
    return (
      <Badge
        label={t('ui.estimated')}
        tone="warning"
        accessibilityLabel={t('ui.estimatedA11y')}
      />
    );
  }
  const tone: Tone =
    status === 'success'
      ? 'in'
      : status === 'pending'
      ? 'warning'
      : status === 'failed'
      ? 'out'
      : 'neutral';
  const glyph =
    status === 'success'
      ? '✓ '
      : status === 'pending'
      ? '◷ '
      : status === 'failed'
      ? '✕ '
      : '';
  return (
    <Badge
      label={`${glyph}${t(`ui.status.${status}`)}`}
      tone={tone}
      accessibilityLabel={t('ui.statusA11y', {
        status: t(`ui.status.${status}`),
      })}
    />
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  text: { ...type.caption, fontWeight: '600', letterSpacing: 0.3 },
});
