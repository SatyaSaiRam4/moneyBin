import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { StatementReconciliation } from '../../api/accuracyTypes';
import type { ImportRowData } from '../../api/types';
import {
  AmountText,
  Badge,
  BigActionButton,
  Button,
  Card,
  InfoNote,
  ListRow,
  MoreOptions,
  PlainEmptyState,
  QueryView,
  Screen,
  SectionHeader,
  TxnRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import type { ScreenProps } from '../../navigation/routes';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDate, formatDayKey } from '../../utils/date';

/** A09 — statement rows vs the app's ledger for the same period / account. */
export function StatementReconScreen({
  params,
}: ScreenProps<'StatementRecon'>) {
  const t = useT();
  const report = useQuery(
    api => api.getStatementReconciliation(params.importId),
    [params.importId],
  );
  return (
    <Screen
      back
      title={t('recon.title')}
      subtitle={t('recon.sub')}
      guide={{
        key: 'recon',
        autoOpen: false,
        steps: [
          { glyph: 'search', text: t('recon.guide.1') },
          { glyph: 'plus', text: t('recon.guide.2') },
          { glyph: 'edit', text: t('recon.guide.3') },
        ],
      }}
      refreshing={report.refreshing}
      onRefresh={report.refetch}
    >
      <QueryView query={report}>{r => <Body r={r} />}</QueryView>
    </Screen>
  );
}

function Body({ r }: { r: StatementReconciliation }) {
  const { colors } = useTheme();
  const t = useT();
  const nav = useNav();
  const mutate = useMutate();
  const [adding, setAdding] = useState<number | 'all' | null>(null);
  const [flagging, setFlagging] = useState(false);
  const s = r.summary;
  const gaps = s.missing_in_app + s.missing_in_statement + s.amount_mismatches;

  if (r.status !== 'confirmed') {
    return (
      <PlainEmptyState
        glyph="clock"
        title={t('recon.notConfirmed')}
        body={t('recon.notConfirmedBody')}
      />
    );
  }
  if (!r.period) {
    return (
      <PlainEmptyState
        glyph="inbox"
        title={t('recon.nothing')}
        body={t('recon.nothingBody')}
      />
    );
  }

  const add = async (rows: number[], key: number | 'all') => {
    setAdding(key);
    const res = await mutate(
      a => a.addMissingStatementRows(r.import_id, rows),
      { success: t('recon.added', { n: rows.length || s.missing_in_app }) },
    );
    setAdding(null);
    return res;
  };

  return (
    <>
      <Card variant="gold">
        <Text style={[type.caption, { color: colors.gold }]}>
          📄 {r.filename}
        </Text>
        <Text style={[type.heading, styles.mtXs, { color: colors.text }]}>
          {gaps === 0 ? t('recon.agree') : t('recon.diffs', { n: gaps })}
        </Text>
        <Text style={[type.body, { color: colors.textMuted }]}>
          {t('recon.period', {
            from: formatDayKey(r.period.from, true),
            to: formatDayKey(r.period.to, true),
            rows: s.statement_rows,
            matched: s.matched,
          })}
        </Text>
        <View style={styles.totals}>
          <Totals
            label={t('recon.statement')}
            inP={s.statement_in_paise}
            outP={s.statement_out_paise}
          />
          <Totals
            label={t('recon.inApp')}
            inP={s.app_in_paise}
            outP={s.app_out_paise}
          />
        </View>
      </Card>

      {r.missing_in_app.length > 1 ? (
        <BigActionButton
          glyph="plus"
          label={t('recon.addAll', { n: r.missing_in_app.length })}
          hint={t('recon.addAllHint')}
          loading={adding === 'all'}
          disabled={adding !== null}
          onPress={() => add([], 'all')}
          style={styles.mtL}
          testID="recon-add-all"
        />
      ) : null}
      <SectionHeader
        title={t('recon.missing', { n: r.missing_in_app.length })}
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
                  label={t('recon.add')}
                  size="sm"
                  variant="outline"
                  loading={adding === m.row_number || adding === 'all'}
                  onPress={() => add([m.row_number], m.row_number)}
                  accessibilityHint={t('recon.addHint')}
                />
              }
            />
          ))}
        </Card>
      ) : (
        <InfoNote text={t('recon.allIn')} />
      )}

      <SectionHeader
        title={t('recon.amountDiff', { n: r.amount_mismatches.length })}
      />
      {r.amount_mismatches.length ? (
        <Card padded={false} style={styles.list}>
          {r.amount_mismatches.map((m, i) => (
            <ListRow
              key={m.row_number}
              title={
                m.data.counterparty_raw || t('recon.row', { n: m.row_number })
              }
              subtitle={t('recon.rowSub', {
                n: m.row_number,
                date: m.data.occurred_at
                  ? formatDate(m.data.occurred_at)
                  : t('recon.noDate'),
              })}
              divider={i < r.amount_mismatches.length - 1}
              chevron
              onPress={() =>
                nav.push('TransactionDetail', { id: m.transaction.id })
              }
              accessibilityLabel={t('recon.rowA11y', { n: m.row_number })}
              right={
                <View style={styles.right}>
                  <AmountText
                    paise={m.data.amount_paise ?? 0}
                    direction={m.data.direction}
                    size="sm"
                  />
                  <Text style={[type.caption, { color: colors.textMuted }]}>
                    {t('recon.appAmount')}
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
        <InfoNote text={t('recon.noAmountDiff')} />
      )}

      <SectionHeader
        title={t('recon.notInStatement', { n: r.missing_in_statement.length })}
        actionLabel={
          r.missing_in_statement.length ? t('recon.flagAll') : undefined
        }
        onAction={
          r.missing_in_statement.length && !flagging
            ? async () => {
                setFlagging(true);
                await mutate(
                  a =>
                    a.flagTransactions(r.missing_in_statement.map(t => t.id)),
                  { success: t('recon.flagged') },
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
            text={t('recon.notInWarn')}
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
        <InfoNote text={t('recon.allOnStatement')} />
      )}
      <MoreOptions label={t('recon.how')} testID="recon-how">
        <Text style={[type.body, { color: colors.textMuted }]}>
          {t('recon.howBody')}
        </Text>
      </MoreOptions>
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
  const t = useT();
  return (
    <View style={styles.flex}>
      <Text style={[type.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[type.caption, { color: colors.textMuted }]}>
        {t('ui.received')}
      </Text>
      <AmountText paise={inP} direction="in" size="sm" />
      <Text style={[type.caption, { color: colors.textMuted }]}>
        {t('ui.sent')}
      </Text>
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
  const t = useT();
  return (
    <ListRow
      title={data.counterparty_raw || t('recon.row', { n: rowNumber })}
      subtitle={t('recon.rowLine', {
        n: rowNumber,
        date: data.occurred_at
          ? formatDate(data.occurred_at)
          : t('recon.noDate'),
      })}
      divider={divider}
      left={
        <Badge
          label={
            data.direction === 'in'
              ? `↓ ${t('ui.received')}`
              : `↑ ${t('ui.sent')}`
          }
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
