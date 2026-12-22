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
import { ListRow } from './ListRow';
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
  const dirTone = t.direction === 'in' ? colors.moneyIn : colors.moneyOut;
  const avatar = (
    <Avatar name={title} size={44} muted={!t.person_id} unknown={unnamed} />
  );
  return (
    <ListRow
      onPress={onPress}
      left={
        onPressName ? (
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
        )
      }
      title={title}
      titleLines={1}
      onPressTitle={onPressName}
      subtitle={purpose || null}
      subtitleLines={1}
      meta={
        <>
          <Tag
            label={showDate ?? formatTime(t.occurred_at)}
            tone="info"
            testID="txn-time-tag"
          />
          {source ? (
            <Tag label={source.label} tone={source.tone} testID="txn-source-tag" />
          ) : null}
        </>
      }
      accessibilityLabel={tr(
        t.direction === 'in' ? 'ui.txnA11yIn' : 'ui.txnA11yOut',
        { name: title, purpose: a11yPurpose, status: tr(`ui.status.${t.status}`) },
      )}
      right={
        <View style={styles.right}>
          <AmountText
            paise={t.amount_paise}
            direction={t.direction}
            size="md"
            muted={!counts}
            strike={t.status === 'failed'}
          />
          <Text style={[type.caption, styles.dirWord, { color: dirTone }]}>
            {t.direction === 'in' ? tr('h3.got') : tr('h3.paid')}
          </Text>
          {t.pending_sync ? (
            <View style={styles.badge}>
              <Badge
                label="Pending sync"
                tone="warning"
                accessibilityLabel="Saved offline, waiting to sync"
              />
            </View>
          ) : t.status !== 'success' ? (
            <View style={styles.badge}>
              <Badge
                label={tr(`ui.status.${t.status}`)}
                tone={t.status === 'pending' ? 'warning' : 'neutral'}
              />
            </View>
          ) : t.needs_review ? (
            <View style={styles.badge}>
              <Badge label={tr('ui.review')} tone="gold" />
            </View>
          ) : null}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  right: { alignItems: 'flex-end' },
  dirWord: { fontWeight: '600', marginTop: 1 },
  badge: { marginTop: spacing.xxs },
});
