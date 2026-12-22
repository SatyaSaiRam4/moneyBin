import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Transaction } from '../api/types';
import { spacing, type, useTheme } from '../theme';
import { formatTime } from '../utils/date';
import { useT } from '../state/PrefsContext';
import { APP_LABELS, txnTitle } from '../utils/labels';
import { AmountText } from './AmountText';
import { Avatar } from './Avatar';
import { Badge } from './Badges';
import { ListRow } from './ListRow';

export function TxnRow({
  t,
  onPress,
  showDate,
  onPressName,
}: {
  t: Transaction;
  onPress?: () => void;
  showDate?: string;
  /** Tapping the name or the avatar opens that person's page. */
  onPressName?: () => void;
}) {
  const { colors } = useTheme();
  const tr = useT();
  const title = txnTitle(t);
  const unnamed = !t.person_name && !t.counterparty_raw;
  const purpose = t.purpose || t.note || t.category_name || tr(`ui.kind.${t.kind}`);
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
      left={
        onPressName ? (
          <Pressable
            onPress={onPressName}
            accessibilityRole="button"
            accessibilityLabel={title}
            hitSlop={6}
          >
            <Avatar name={title} size={42} muted={!t.person_id} unknown={unnamed} />
          </Pressable>
        ) : (
          <Avatar name={title} size={42} muted={!t.person_id} unknown={unnamed} />
        )
      }
      title={title}
      onPressTitle={onPressName}
      subtitle={`${purpose} · ${meta}`}
      accessibilityLabel={tr(
        t.direction === 'in' ? 'ui.txnA11yIn' : 'ui.txnA11yOut',
        { name: title, purpose, status: tr(`ui.status.${t.status}`) },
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
          <Text style={[type.caption, { color: colors.textFaint }]}>
            {t.direction === 'in' ? tr('ui.received') : tr('ui.sent')}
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
  badge: { marginTop: spacing.xxs },
});
