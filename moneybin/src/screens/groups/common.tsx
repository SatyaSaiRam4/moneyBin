import React from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import type {
  Confirmation,
  GroupInvite,
  GroupType,
} from '../../api/groups/types';
import { Badge } from '../../components';
import type { StringKey } from '../../i18n';
import { usePrefs, useT } from '../../state/PrefsContext';
import { radii, type, useTheme } from '../../theme';
import { formatPaise, MASK } from '../../utils/money';

/** English group-kind names (kept for older callers; screens use `useGroupWords`). */
export const GROUP_TYPE_LABELS: Record<GroupType, string> = {
  trip: 'Trip',
  roommates: 'Flatmates',
  event: 'Event',
  family: 'Family / home',
  other: 'Other',
};

const TYPE_KEYS: Record<GroupType, StringKey> = {
  trip: 'grp.type.trip',
  roommates: 'grp.type.roommates',
  event: 'grp.type.event',
  family: 'grp.type.family',
  other: 'grp.type.other',
};

/** Plain, translated words used all over the Groups screens. */
export function useGroupWords() {
  const t = useT();
  return {
    t,
    typeLabel: (g: GroupType) => t(TYPE_KEYS[g]),
    people: (n: number) =>
      t(n === 1 ? 'grp.people.one' : 'grp.people.other', { n }),
    /** "You" for me, otherwise the name. */
    who: (name: string, isMe: boolean) => (isMe ? t('grp.you') : name),
  };
}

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

/** "You get back ₹X" / "You need to pay ₹X" / "All even" — words, never colour alone. */
export function BalanceBadge({ paise }: { paise: number }) {
  const money = useMoney();
  const t = useT();
  if (paise > 0) {
    return (
      <Badge
        tone="in"
        label={t('grp.badge.getBack', { amount: money(paise, 'never') })}
        accessibilityLabel={t('grp.badge.getBackA11y', {
          amount: money(paise),
        })}
      />
    );
  }
  if (paise < 0) {
    return (
      <Badge
        tone="out"
        label={t('grp.badge.youPay', { amount: money(-paise, 'never') })}
        accessibilityLabel={t('grp.badge.youPayA11y', {
          amount: money(-paise),
        })}
      />
    );
  }
  return <Badge tone="neutral" label={t('grp.badge.even')} />;
}

export function ConfirmationBadge({ status }: { status: Confirmation }) {
  const t = useT();
  if (status === 'disputed') {
    return <Badge tone="out" label={t('grp.status.disputed')} />;
  }
  if (status === 'pending') {
    return <Badge tone="warning" label={t('grp.status.pending')} />;
  }
  return null;
}

/** Share an invite through the system share sheet (WhatsApp, SMS, …). */
export async function shareInvite(
  invite: GroupInvite,
  groupName: string,
  t: (k: StringKey, v?: Record<string, string | number>) => string,
): Promise<boolean> {
  const who = invite.member_name
    ? t('grp.share.hi', { name: invite.member_name })
    : '';
  const res = await Share.share({
    title: t('grp.share.title', { group: groupName }),
    message:
      who +
      t('grp.share.body', {
        group: groupName,
        url: invite.url,
        web: invite.web_url,
      }),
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
