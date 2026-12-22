import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Transaction } from '../api/types';
import { spacing, type, useTheme } from '../theme';
import type { ToneName } from '../theme';
import type { StringKey } from '../i18n';
import { formatTime } from '../utils/date';
import { useT } from '../state/PrefsContext';
import { APP_LABELS, txnTitle } from '../utils/labels';
import { AmountText } from './AmountText';
import { Avatar } from './Avatar';
import { Badge } from './Badges';
import { sourceTone, Tag } from './Tag';

/** Which tag says where a payment came from (null for payments you typed in yourself). */
export function txnSourceTag(
  t: Pick<Transaction, 'app_source' | 'source'>,
  tr: (k: StringKey) => string,
): { label: string; tone: ToneName } | null {
  const app = t.app_source;
  if (app === 'phonepe' || app === 'gpay' || app === 'paytm') {
    return { label: APP_LABELS[app], tone: sourceTone(app) };
  }
  if (t.source === 'email') {
    return { label: tr('d6.src.email'), tone: sourceTone('email') };
  }
  if (t.source === 'receipt') {
    return { label: tr('d6.src.receipt'), tone: sourceTone('receipt') };
  }
  if (app === 'bank' || t.source === 'sms') {
    return {
      label: t.source === 'sms' && app !== 'bank' ? tr('d6.src.sms') : tr('d6.src.bank'),
      tone: sourceTone(app === 'bank' ? 'bank' : 'sms'),
    };
  }
  if (app === 'cash') {
    return { label: tr('d6.src.cash'), tone: sourceTone('cash') };
  }
  return null;
}

/**
 * One payment: avatar · NAME (one line) · what it was for (small grey line) · tags: TIME (blue tag)
 * and SOURCE (own colour) · amount with Got / Paid beneath. The purpose never carries the time.
 */
export function TxnRow({
  t,
  onPress,
  showDate,
  onPressName,
  showSource = true,
}: {
  t: Transaction;
  onPress?: () => void;
  showDate?: string;
  /** Tapping the name or the avatar opens that person's page. */
  onPressName?: () => void;
  /** Show the source tag (Bank / PhonePe / Email …). Default true. */
  showSource?: boolean;
}) {
  const { colors } = useTheme();
  const tr = useT();
  const title = txnTitle(t);
  const unnamed = !t.person_name && !t.counterparty_raw;
  const purpose = t.purpose || t.note || t.category_name || '';
  const a11yPurpose = purpose || tr(`ui.kind.${t.kind}`);
  const source = showSource ? txnSourceTag(t, tr) : null;
  const counts = t.status === 'success';
  const avatar = (
    <Avatar name={title} size={40} muted={!t.person_id} unknown={unnamed} />
  );
  const a11y = tr(
    t.direction === 'in' ? 'ui.txnA11yIn' : 'ui.txnA11yOut',
    { name: title, purpose: a11yPurpose, status: tr(`ui.status.${t.status}`) },
  );
  const statusBadge = t.pending_sync ? (
    <Badge
      label="Pending sync"
      tone="warning"
      accessibilityLabel="Saved offline, waiting to sync"
    />
  ) : t.status !== 'success' ? (
    <Badge
      label={tr(`ui.status.${t.status}`)}
      tone={t.status === 'pending' ? 'warning' : 'neutral'}
    />
  ) : t.needs_review ? (
    <Badge label={tr('ui.review')} tone="gold" />
  ) : null;
  const body = (
    <>
      {onPressName ? (
        <Pressable
          onPress={onPressName}
          accessibilityRole="button"
          accessibilityLabel={title}
          hitSlop={6}
        >
          {avatar}
        </Pressable>
      ) : (
        avatar
      )}
      <View style={styles.mid}>
        <View style={styles.topLine} testID="txn-top-line">
          <Text
            style={[styles.title, { color: colors.text }]}
            numberOfLines={1}
            onPress={onPressName}
            suppressHighlighting
          >
            {title}
          </Text>
          <AmountText
            paise={t.amount_paise}
            direction={t.direction}
            size="md"
            muted={!counts}
            strike={t.status === 'failed'}
          />
        </View>
        <View style={styles.subLine} testID="txn-sub-line">
          {purpose ? (
            <Text
              style={[styles.purpose, { color: colors.textMuted }]}
              numberOfLines={1}
            >
              {purpose}
            </Text>
          ) : null}
          <Tag
            label={showDate ?? formatTime(t.occurred_at)}
            tone="info"
            testID="txn-time-tag"
          />
          {source ? (
            <Tag label={source.label} tone={source.tone} testID="txn-source-tag" />
          ) : null}
          {statusBadge}
        </View>
      </View>
    </>
  );
  const rowStyle = [styles.row, { borderBottomColor: colors.border }];
  if (!onPress) {
    return (
      <View style={rowStyle} accessible accessibilityLabel={a11y}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [rowStyle, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 68,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.7 },
  mid: { flex: 1, minWidth: 0, gap: 3 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { ...type.bodyStrong, flex: 1 },
  subLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  purpose: { ...type.caption, flexShrink: 1, maxWidth: '55%' },
});
