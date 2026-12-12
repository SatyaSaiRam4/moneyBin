import React from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import type {
  Confirmation,
  GroupInvite,
  GroupType,
} from '../../api/groups/types';
import { Badge } from '../../components';
import { usePrefs } from '../../state/PrefsContext';
import { radii, type, useTheme } from '../../theme';
import { formatPaise, MASK } from '../../utils/money';

export const GROUP_TYPE_LABELS: Record<GroupType, string> = {
  trip: 'Trip',
  roommates: 'Roommates',
  event: 'Event',
  family: 'Household',
  other: 'Shared',
};

export const GROUP_TYPES: GroupType[] = [
  'trip',
  'roommates',
  'family',
  'event',
  'other',
];

/** Format with privacy masking. */
export function useMoney() {
  const { prefs } = usePrefs();
  return (p: number, decimals: 'auto' | 'never' = 'auto') =>
    prefs.privacyMode ? MASK : formatPaise(p, { decimals });
}

/** Monogram tile for a group (one or two letters, serif, champagne hairline). */
export function GroupMark({
  letter,
  size = 44,
  muted,
}: {
  letter: string;
  size?: number;
  muted?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessible={false}
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: size * 0.32,
          borderColor: muted ? colors.border : colors.hairlineGold,
          backgroundColor: muted ? colors.surface2 : colors.goldMuted,
        },
      ]}
    >
      <Text
        style={[
          styles.markText,
          {
            color: muted ? colors.textMuted : colors.goldLight,
            fontSize: size * (letter.length > 1 ? 0.36 : 0.44),
          },
        ]}
      >
        {letter}
      </Text>
    </View>
  );
}

/** "you're owed ₹X" / "you owe ₹X" / "settled" — text, never colour alone. */
export function BalanceBadge({ paise }: { paise: number }) {
  const money = useMoney();
  if (paise > 0) {
    return (
      <Badge
        tone="in"
        label={`↓ you're owed ${money(paise, 'never')}`}
        accessibilityLabel={`You are owed ${money(paise)}`}
      />
    );
  }
  if (paise < 0) {
    return (
      <Badge
        tone="out"
        label={`↑ you owe ${money(-paise, 'never')}`}
        accessibilityLabel={`You owe ${money(-paise)}`}
      />
    );
  }
  return <Badge tone="neutral" label="✓ settled" />;
}

export function ConfirmationBadge({ status }: { status: Confirmation }) {
  if (status === 'disputed') {
    return <Badge tone="out" label="Disputed" />;
  }
  if (status === 'pending') {
    return <Badge tone="warning" label="Awaiting confirmation" />;
  }
  return null;
}

/** Share an invite through the system share sheet (WhatsApp, SMS, …). */
export async function shareInvite(
  invite: GroupInvite,
  groupName: string,
): Promise<boolean> {
  const who = invite.member_name ? `Hi ${invite.member_name}! ` : '';
  const res = await Share.share({
    title: `Join ${groupName} on MoneyTrack`,
    message:
      `${who}Join "${groupName}" on MoneyTrack to split expenses with me.\n\n` +
      `Open in the app: ${invite.url}\n` +
      `No app yet? ${invite.web_url}\n\n` +
      'The link expires in 14 days.',
  });
  return res.action !== Share.dismissedAction;
}

const styles = StyleSheet.create({
  mark: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
  },
  markText: { fontFamily: type.serif, fontWeight: '500' },
});
