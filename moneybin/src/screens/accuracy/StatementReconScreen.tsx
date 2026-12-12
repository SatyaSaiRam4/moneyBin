import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { StatementReconciliation } from '../../api/accuracyTypes';
import type { ImportRowData } from '../../api/types';
import {
  AmountText,
  Badge,
  Button,
  Card,
  EmptyState,
  InfoNote,
  ListRow,
  QueryView,
  Screen,
  SectionHeader,
  TxnRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDate, formatDayKey } from '../../utils/date';

/** A09 — statement rows vs the app's ledger for the same period / account. */
export function StatementReconScreen({
  params,
}: ScreenProps<'StatementRecon'>) {
  const report = useQuery(
    api => api.getStatementReconciliation(params.importId),
    [params.importId],
  );
  return (
    <Screen
      back
      title="Reconcile statement"
      eyebrow="Statement vs your records"
      refreshing={report.refreshing}
      onRefresh={report.refetch}
    >
      <QueryView query={report}>{r => <Body r={r} />}</QueryView>
    </Screen>
  );
}

function Body({ r }: { r: StatementReconciliation }) {
  const { colors } = useTheme();
  const nav = useNav();
  const mutate = useMutate();
  const [adding, setAdding] = useState<number | 'all' | null>(null);
  const [flagging, setFlagging] = useState(false);
  const s = r.summary;
  const gaps = s.missing_in_app + s.missing_in_statement + s.amount_mismatches;

  if (r.status !== 'confirmed') {
    return (
      <EmptyState
        icon="alert"
        title="Import not confirmed yet"
        body="Confirm the import first, then compare it with your records."
      />
    );
  }
  if (!r.period) {
    return (
      <EmptyState
        icon="inbox"
        title="Nothing to compare"
        body="This statement has no valid rows."
      />
    );
  }

  const add = async (rows: number[], key: number | 'all') => {
    setAdding(key);
    const res = await mutate(
      a => a.addMissingStatementRows(r.import_id, rows),
      {
        success: `${rows.length || s.missing_in_app} payment${
          (rows.length || s.missing_in_app) === 1 ? '' : 's'
        } added`,
      },
    );
    setAdding(null);
    return res;
  };

  return (
    <>
      <Card variant="gold">
        <Text style={[type.label, { color: colors.gold }]}>
          {r.filename.toUpperCase()}
        </Text>
        <Text style={[type.heading, styles.mtXs, { color: colors.text }]}>
          {gaps === 0
            ? 'Statement and app agree'
            : `${gaps} difference${gaps === 1 ? '' : 's'} found`}
        </Text>
        <Text style={[type.small, { color: colors.textMuted }]}>
          {formatDayKey(r.period.from, true)} –{' '}
          {formatDayKey(r.period.to, true)} · {s.statement_rows} statement rows
          · {s.matched} matched
        </Text>
        <View style={styles.totals}>
          <Totals
            label="Statement"
            inP={s.statement_in_paise}
            outP={s.statement_out_paise}
          />
          <Totals
            label="In the app"
            inP={s.app_in_paise}
            outP={s.app_out_paise}
          />
        </View>
      </Card>

      <SectionHeader
        title={`Missing in app · ${r.missing_in_app.length}`}
        actionLabel={r.missing_in_app.length > 1 ? 'Add all' : undefined}
        onAction={
          r.missing_in_app.length > 1 && adding === null
            ? () => add([], 'all')
            : undefined
        }
      />
      {r.missing_in_app.length ? (
        <Card padded={false} style={styles.list}>
          {r.missing_in_app.map((m, i) => (
            <RowLine
              key={m.row_number}
              data={m.data}
              rowNumber={m.row_number}
              divider={i < r.missing_in_app.length - 1}
              right={
                <Button
                  label="Add"
                  size="sm"
                  variant="outline"
                  loading={adding === m.row_number || adding === 'all'}
                  onPress={() => add([m.row_number], m.row_number)}
                  accessibilityHint="Adds this statement row as a payment"
                />
              }
            />
          ))}
        </Card>
      ) : (
        <InfoNote text="Every statement row is in the app." />
      )}

      <SectionHeader title={`Amount differs · ${r.amount_mismatches.length}`} />
      {r.amount_mismatches.length ? (
        <Card padded={false} style={styles.list}>
          {r.amount_mismatches.map((m, i) => (
            <ListRow
              key={m.row_number}
              title={m.data.counterparty_raw || `Row ${m.row_number}`}
              subtitle={`Statement row ${m.row_number} · ${
                m.data.occurred_at ? formatDate(m.data.occurred_at) : ''
              }`}
              divider={i < r.amount_mismatches.length - 1}
              chevron
              onPress={() =>
                nav.push('TransactionDetail', { id: m.transaction.id })
              }
              accessibilityLabel={`Amount differs for statement row ${m.row_number}. Open the app's payment to fix it.`}
              right={
                <View style={styles.right}>
                  <AmountText
                    paise={m.data.amount_paise ?? 0}
                    direction={m.data.direction}
                    size="sm"
                  />
                  <Text style={[type.caption, { color: colors.textFaint }]}>
                    app:
                  </Text>
                  <AmountText
                    paise={m.transaction.amount_paise}
                    direction={m.transaction.direction}
                    size="sm"
                    muted
                  />
                </View>
              }
            />
          ))}
        </Card>
      ) : (
        <InfoNote text="No amount mismatches." />
      )}

      <SectionHeader
        title={`Not in statement · ${r.missing_in_statement.length}`}
        actionLabel={r.missing_in_statement.length ? 'Flag all' : undefined}
        onAction={
          r.missing_in_statement.length && !flagging
            ? async () => {
                setFlagging(true);
                await mutate(
                  a =>
                    a.flagTransactions(r.missing_in_statement.map(t => t.id)),
                  { success: 'Flagged for review' },
                );
                setFlagging(false);
              }
            : undefined
        }
      />
      {r.missing_in_statement.length ? (
        <>
          <InfoNote
            tone="warning"
            text="These payments are in the app for this period but not on the statement — possibly a duplicate, another account, or a failed payment."
          />
          <Card padded={false} style={[styles.list, styles.mtSm]}>
            {r.missing_in_statement.map(t => (
              <TxnRow
                key={t.id}
                t={t}
                showDate={formatDate(t.occurred_at)}
                onPress={() => nav.push('TransactionDetail', { id: t.id })}
              />
            ))}
          </Card>
        </>
      ) : (
        <InfoNote text="Everything in the app appears on the statement." />
      )}
      <Text style={[type.caption, styles.mtL, { color: colors.textFaint }]}>
        Matching uses reference numbers first, then the same amount and
        direction within a day. Only successful payments are compared.
      </Text>
    </>
  );
}

function Totals({
  label,
  inP,
  outP,
}: {
  label: string;
  inP: number;
  outP: number;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.flex}>
      <Text style={[type.caption, { color: colors.textMuted }]}>{label}</Text>
      <AmountText paise={inP} direction="in" size="sm" />
      <AmountText paise={outP} direction="out" size="sm" />
    </View>
  );
}

function RowLine({
  data,
  rowNumber,
  right,
  divider,
}: {
  data: ImportRowData;
  rowNumber: number;
  right: React.ReactNode;
  divider: boolean;
}) {
  return (
    <ListRow
      title={data.counterparty_raw || `Row ${rowNumber}`}
      subtitle={`Row ${rowNumber} · ${
        data.occurred_at ? formatDate(data.occurred_at) : 'no date'
      }`}
      divider={divider}
      left={
        <Badge
          label={data.direction === 'in' ? 'In' : 'Out'}
          tone={data.direction === 'in' ? 'in' : 'out'}
        />
      }
      right={
        <View style={styles.right}>
          <AmountText
            paise={data.amount_paise ?? 0}
            direction={data.direction}
            size="sm"
          />
          <View style={styles.mtXs}>{right}</View>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  totals: { flexDirection: 'row', marginTop: spacing.lg, gap: spacing.lg },
  flex: { flex: 1 },
  list: { paddingHorizontal: spacing.lg },
  right: { alignItems: 'flex-end' },
  mtXs: { marginTop: spacing.xs },
  mtSm: { marginTop: spacing.sm },
  mtL: { marginTop: spacing.xl },
});
