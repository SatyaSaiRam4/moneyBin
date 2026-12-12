import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Transaction } from '../api/types';
import { spacing, type, useTheme } from '../theme';
import { formatTime } from '../utils/date';
import { APP_LABELS, KIND_LABELS, txnTitle } from '../utils/labels';
import { AmountText } from './AmountText';
import { Avatar } from './Avatar';
import { Badge } from './Badges';
import { ListRow } from './ListRow';

export function TxnRow({
  t,
  onPress,
  showDate,
}: {
  t: Transaction;
  onPress?: () => void;
  showDate?: string;
}) {
  const { colors } = useTheme();
  const title = txnTitle(t);
  const purpose = t.note || t.category_name || KIND_LABELS[t.kind];
  const meta = [
    showDate ?? formatTime(t.occurred_at),
    t.app_source ? APP_LABELS[t.app_source] : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const counts = t.status === 'success';
  return (
    <ListRow
      onPress={onPress}
      left={<Avatar name={title} size={42} muted={!t.person_id} />}
      title={title}
      subtitle={`${purpose} · ${meta}`}
      accessibilityLabel={`${
        t.direction === 'in' ? 'Received from' : 'Sent to'
      } ${title}, ${purpose}, status ${t.status}`}
      right={
        <View style={styles.right}>
          <AmountText
            paise={t.amount_paise}
            direction={t.direction}
            size="md"
            muted={!counts}
            strike={t.status === 'failed'}
          />
          <Text style={[type.caption, { color: colors.textFaint }]}>
            {t.direction === 'in' ? 'Received' : 'Sent'}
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
                label={t.status === 'pending' ? 'Pending' : t.status}
                tone={t.status === 'pending' ? 'warning' : 'neutral'}
              />
            </View>
          ) : t.needs_review ? (
            <View style={styles.badge}>
              <Badge label="Review" tone="gold" />
            </View>
          ) : null}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  right: { alignItems: 'flex-end' },
  badge: { marginTop: spacing.xxs },
});
