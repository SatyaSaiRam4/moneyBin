import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TransferSuggestion } from '../../api/accuracyTypes';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ListRow,
  QueryView,
  TxnRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDate, formatDayKey } from '../../utils/date';

const RULE_LABEL: Record<TransferSuggestion['rule'], string> = {
  pair: 'Between your accounts',
  own_account: 'To your own account',
  wallet_topup: 'Wallet top-up',
  card_bill: 'Credit card bill',
};

/** A17 — "Possible self-transfer" tab: suggestions the user confirms or dismisses. */
export function TransfersTab() {
  const q = useQuery(api => api.listTransferSuggestions(), []);
  const muted = useMuted();
  return (
    <QueryView query={q}>
      {list =>
        list.length ? (
          <>
            <Text style={[type.small, styles.intro, muted]}>
              Moving money between your own accounts, topping up a wallet or
              paying a card bill isn’t spending or income. Nothing changes until
              you confirm.
            </Text>
            {list.map(s => (
              <SuggestionCard key={s.id} s={s} />
            ))}
          </>
        ) : (
          <EmptyState
            icon="check"
            title="All clear"
            body="No possible self-transfers right now."
          />
        )
      }
    </QueryView>
  );
}

function useMuted() {
  const { colors } = useTheme();
  return { color: colors.textMuted };
}

function SuggestionCard({ s }: { s: TransferSuggestion }) {
  const nav = useNav();
  const mutate = useMutate();
  const { colors } = useTheme();
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const ids = s.transactions.map(t => t.id);
  const label =
    s.suggested_kind === 'card_payment' ? 'card payment' : 'self-transfer';
  return (
    <Card style={styles.mb}>
      <View style={styles.rowBetween}>
        <Badge label={RULE_LABEL[s.rule]} tone="gold" />
        <Badge
          label={s.confidence === 'high' ? 'Likely' : 'Possible'}
          tone={s.confidence === 'high' ? 'in' : 'neutral'}
        />
      </View>
      <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
        {s.reason}
      </Text>
      <View style={styles.mtSm}>
        {s.transactions.map(t => (
          <TxnRow
            key={t.id}
            t={t}
            showDate={formatDate(t.occurred_at)}
            onPress={() => nav.push('TransactionDetail', { id: t.id })}
          />
        ))}
      </View>
      <View style={[styles.row, styles.mt]}>
        <Button
          label={`Yes, ${label}`}
          size="sm"
          style={styles.flex}
          loading={busy === 'yes'}
          accessibilityHint={`Marks ${
            ids.length === 1 ? 'this payment' : 'both payments'
          } as a ${label}`}
          onPress={async () => {
            setBusy('yes');
            await mutate(api => api.confirmTransfer(ids, s.suggested_kind), {
              success: `Marked as ${label}`,
            });
            setBusy(null);
          }}
        />
        <View style={styles.gap} />
        <Button
          label="Not a transfer"
          size="sm"
          variant="outline"
          style={styles.flex}
          loading={busy === 'no'}
          onPress={async () => {
            setBusy('no');
            await mutate(api => api.dismissTransfer(ids), {
              success: 'Won’t suggest again',
            });
            setBusy(null);
          }}
        />
      </View>
    </Card>
  );
}

/** A09 — "Statement gaps": recent imports with their reconciliation result. */
export function StatementsTab() {
  const nav = useNav();
  const q = useQuery(api => api.listStatementReconciliations(), []);
  return (
    <QueryView query={q}>
      {list =>
        list.length ? (
          <Card padded={false} style={styles.list}>
            {list.map((r, i) => (
              <ListRow
                key={r.import_id}
                title={r.filename}
                subtitle={
                  r.period
                    ? `${formatDayKey(r.period.from)} – ${formatDayKey(
                        r.period.to,
                      )} · ${r.summary.statement_rows} rows · ${
                        r.summary.matched
                      } matched`
                    : 'No valid rows'
                }
                chevron
                divider={i < list.length - 1}
                accessibilityLabel={`${r.filename}: ${
                  r.gap_count
                    ? `${r.gap_count} differences`
                    : 'matches your records'
                }`}
                onPress={() =>
                  nav.push('StatementRecon', { importId: r.import_id })
                }
                right={
                  <Badge
                    label={r.gap_count ? `${r.gap_count} gaps` : '✓ Matches'}
                    tone={r.gap_count ? 'warning' : 'in'}
                  />
                }
              />
            ))}
          </Card>
        ) : (
          <EmptyState
            icon="inbox"
            title="No statements yet"
            body="Import a bank statement to check it against your records."
            actionLabel="Import statement"
            onAction={() => nav.push('Import')}
          />
        )
      }
    </QueryView>
  );
}

const styles = StyleSheet.create({
  intro: { marginBottom: spacing.md },
  mb: { marginBottom: spacing.md },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  flex: { flex: 1 },
  gap: { width: spacing.sm },
  list: { paddingHorizontal: spacing.lg },
});
