/**
 * Phase 1A — "Where this payment came from": shown when one payment was joined from more
 * than one record (bank SMS + PhonePe alert + statement line). Each record has a
 * "These are different" button that makes it its own payment again (after a plain confirm).
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Transaction, TxnSourceInfo } from '../../api/types';
import { Button, Card, SectionHeader } from '../../components';
import { useT } from '../../state/PrefsContext';
import { useMutate } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import { ConfirmSheet } from '../shared/Pickers';
import { useAppLabel } from './TransactionsScreen';

export function SourcesSection({ t }: { t: Transaction }) {
  const tr = useT();
  const { colors } = useTheme();
  const appLabel = useAppLabel();
  const mutate = useMutate();
  const [splitting, setSplitting] = useState<TxnSourceInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const sources = t.sources ?? [];
  if (sources.length < 2) {
    return null;
  }
  const label = (s: TxnSourceInfo) => {
    if (s.source === 'sms') {
      return s.sender_header
        ? `${tr('src.sms')} · ${tr('src.from', { who: s.sender_header })}`
        : tr('src.sms');
    }
    if (s.source === 'notification' && s.app_source) {
      return appLabel(s.app_source);
    }
    return tr(`ui.source.${s.source}`);
  };
  return (
    <View testID="detail-sources">
      <SectionHeader title={tr('src.title')} />
      <Text style={[type.body, { color: colors.textMuted }]}>
        {tr('src.sub')}
      </Text>
      {sources.map(s => (
        <Card key={s.id} style={styles.card}>
          <Text style={[type.bodyStrong, { color: colors.text }]}>
            {label(s)}
          </Text>
          {s.reference ? (
            <Text style={[type.body, { color: colors.textMuted }]}>
              {tr('src.ref', { ref: s.reference })}
            </Text>
          ) : null}
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {formatDateTime(s.created_at)}
          </Text>
          <Button
            icon="swap" label={tr('src.different')}
            variant="outline"
            onPress={() => setSplitting(s)}
            accessibilityHint={tr('src.differentHint')}
            testID={`source-split-${s.id}`}
          />
        </Card>
      ))}
      <ConfirmSheet
        visible={!!splitting}
        onClose={() => setSplitting(null)}
        title={tr('src.confirmTitle')}
        body={tr('src.confirmBody')}
        confirmLabel={tr('src.confirmYes')}
        loading={busy}
        onConfirm={async () => {
          if (!splitting) {
            return;
          }
          setBusy(true);
          try {
            await mutate(a => a.splitTransactionSource(t.id, splitting.id), {
              success: tr('src.done'),
            });
          } finally {
            setBusy(false);
            setSplitting(null);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: spacing.sm },
});
