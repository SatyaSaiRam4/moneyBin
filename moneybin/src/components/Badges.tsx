import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TxnStatus } from '../api/types';
import { radii, spacing, type, useTheme } from '../theme';
import { useT } from '../state/PrefsContext';
import { Icon, type IconName } from './Icon';

type Tone = 'neutral' | 'gold' | 'in' | 'out' | 'warning';

export function Badge({
  label,
  tone = 'neutral',
  accessibilityLabel,
  icon,
}: {
  label: string;
  icon?: IconName;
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
      {icon ? <Icon name={icon} size={14} color={fg} style={styles.lead} /> : null}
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
  const icon: IconName | undefined =
    status === 'success'
      ? 'check'
      : status === 'pending'
      ? 'clock'
      : status === 'failed'
      ? 'close'
      : undefined;
  return (
    <Badge
      icon={icon}
      label={t(`ui.status.${status}`)}
      tone={tone}
      accessibilityLabel={t('ui.statusA11y', {
        status: t(`ui.status.${status}`),
      })}
    />
  );
}

const styles = StyleSheet.create({
  lead: { marginRight: 4 },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  text: { ...type.caption, fontWeight: '600', letterSpacing: 0.3 },
});
