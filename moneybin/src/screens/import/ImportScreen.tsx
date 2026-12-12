import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ImportJob, ImportMapping } from '../../api/types';
import {
  AmountText,
  Badge,
  Button,
  Card,
  Chip,
  ErrorState,
  Icon,
  InfoNote,
  ListRow,
  Screen,
  SectionHeader,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useData } from '../../state/DataContext';
import { useApi } from '../../state/SessionContext';
import { MIN_TOUCH, radii, spacing, type, useTheme } from '../../theme';
import { parseCsv } from '../../utils/csv';
import { formatDate } from '../../utils/date';
import { guessMapping, MAPPING_FIELDS } from '../../utils/importParse';
import { OptionSheet } from '../transactions/TransactionsScreen';
import { useAccounts } from '../shared/hooks';

type Step = 'paste' | 'map' | 'preview' | 'done';

const SAMPLE = `Date,Narration,Ref No,Debit,Credit
02/12/2025,UPI/SWIGGY/Order 8812,UTR301122,412.00,
03/12/2025,NEFT-ACME TECHNOLOGIES SALARY,NEFT77812,,85000.00
04/12/2025,UPI/RAVI ROOMIE/Rent,UTR301990,9000.00,
05/12/2025,ATM WDL MG ROAD,ATM5521,2000.00,
06/12/2025,UPI/BIGBASKET,UTR302441,1268.50,
31/02/2025,BAD ROW EXAMPLE,X1,100,
`;

export function ImportScreen() {
  const api = useApi();
  const nav = useNav();
  const { invalidate } = useData();
  const { colors } = useTheme();
  const [step, setStep] = useState<Step>('paste');
  const [csv, setCsv] = useState('');
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [picking, setPicking] = useState<keyof ImportMapping | null>(null);
  const [job, setJob] = useState<ImportJob | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const accounts = useAccounts();
  const [accountId, setAccountId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<{
    created: number;
    skipped: number;
  } | null>(null);

  const table = useMemo(() => (csv.trim() ? parseCsv(csv) : []), [csv]);
  const headers = table[0] ?? [];
  const sampleRow = table[1] ?? [];

  const goMap = () => {
    setMapping(guessMapping(headers));
    setStep('map');
  };

  const mappingValid =
    !!mapping.date && (!!mapping.amount || !!mapping.debit || !!mapping.credit);

  const upload = async () => {
    setBusy(true);
    setError(null);
    try {
      const j = await api.createImport(
        csv,
        mapping,
        accountId ? { account_id: accountId } : undefined,
      );
      if (j.status === 'failed') {
        // unparseable file: the server keeps a failed import record with the reason
        setError(
          new Error(j.error_message || 'This statement could not be read.'),
        );
        return;
      }
      setJob(j);
      setSkip(
        new Set(
          j.rows
            .filter(r => r.error || r.duplicate_of_id)
            .map(r => r.row_number),
        ),
      );
      setStep('preview');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!job) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.confirmImport(job.id, [...skip]);
      const importable = job.rows.filter(r => !r.error);
      const created = importable.filter(r => !skip.has(r.row_number)).length;
      setResult({ created, skipped: job.rows.length - created });
      invalidate();
      setStep('done');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const stepNo = { paste: 1, map: 2, preview: 3, done: 4 }[step];

  return (
    <Screen
      back={
        step === 'paste' || step === 'done'
          ? true
          : () => setStep(step === 'preview' ? 'map' : 'paste')
      }
      title="Import bank CSV"
      eyebrow={`Step ${stepNo} of 4`}
    >
      {step === 'paste' ? (
        <>
          <Card>
            <Text style={[type.bodyStrong, { color: colors.text }]}>
              How to import
            </Text>
            {[
              'Download a statement as CSV from net banking (Accounts → Statement → Download → CSV/Excel).',
              'Open it, select all, copy, and paste below. The first row must be the column headers.',
              'You will match columns, preview every row, and nothing is saved until you confirm.',
            ].map((s, i) => (
              <Text
                key={s}
                style={[type.small, styles.mtSm, { color: colors.textMuted }]}
              >
                {i + 1}. {s}
              </Text>
            ))}
          </Card>
          <InfoNote text="Choosing a file directly from your phone is coming in a later update. For now, paste the CSV text." />
          <TextField
            label="CSV text"
            value={csv}
            onChangeText={setCsv}
            multiline
            placeholder="Date,Narration,Debit,Credit…"
            autoCapitalize="none"
          />
          {table.length ? (
            <Text
              style={[type.caption, styles.mb, { color: colors.textMuted }]}
            >
              Found {headers.length} columns and {table.length - 1} rows.
            </Text>
          ) : null}
          <Button
            label="Continue"
            onPress={goMap}
            disabled={table.length < 2}
          />
          <Button
            label="Paste a sample statement"
            variant="ghost"
            onPress={() => setCsv(SAMPLE)}
            style={styles.mtSm}
          />
        </>
      ) : null}

      {step === 'map' ? (
        <>
          <Text style={[type.small, styles.mb, { color: colors.textMuted }]}>
            Tell us which column holds what. We guessed — check each one. Use
            either Amount (signed) or Debit/Credit.
          </Text>
          <Card padded={false} style={styles.listCard}>
            {MAPPING_FIELDS.map((f, i) => {
              const col = mapping[f.key];
              const idx = col ? headers.indexOf(col) : -1;
              return (
                <ListRow
                  key={f.key}
                  title={f.label}
                  subtitle={
                    col ? `"${col}" · e.g. ${sampleRow[idx] || '—'}` : f.hint
                  }
                  right={
                    col ? (
                      <Badge label="Mapped" tone="in" />
                    ) : (
                      <Badge label="Not set" />
                    )
                  }
                  chevron
                  onPress={() => setPicking(f.key)}
                  divider={i < MAPPING_FIELDS.length - 1}
                />
              );
            })}
          </Card>
          {!mappingValid ? (
            <InfoNote
              tone="warning"
              text="Map a Date column and either Amount or Debit/Credit to continue."
            />
          ) : null}
          {error ? <ErrorState error={error} onRetry={upload} compact /> : null}
          <Button
            label="Preview import"
            onPress={upload}
            loading={busy}
            disabled={!mappingValid}
            style={styles.mtL}
          />
          <OptionSheet
            visible={picking !== null}
            title={`Column for ${
              MAPPING_FIELDS.find(f => f.key === picking)?.label ?? ''
            }`}
            options={headers.map(h => ({
              value: h,
              label: h,
              sub: `e.g. ${sampleRow[headers.indexOf(h)] ?? ''}`,
            }))}
            value={picking ? mapping[picking] : undefined}
            onClose={() => setPicking(null)}
            onPick={v => {
              if (picking) {
                setMapping(m => {
                  const n = { ...m, [picking]: v };
                  if (!v) {
                    delete n[picking];
                  }
                  return n;
                });
              }
              setPicking(null);
            }}
          />
          {accounts.data?.length ? (
            <>
              <SectionHeader title="Statement account (optional)" />
              <View style={styles.chips}>
                {accounts.data.map(a => (
                  <Chip
                    key={a.id}
                    label={a.label}
                    selected={accountId === a.id}
                    onPress={() =>
                      setAccountId(accountId === a.id ? null : a.id)
                    }
                    accessibilityLabel={`Statement is for ${a.label}`}
                  />
                ))}
              </View>
              <Text style={[type.caption, { color: colors.textFaint }]}>
                Lets reconciliation compare only this account’s payments.
              </Text>
            </>
          ) : null}
        </>
      ) : null}

      {step === 'preview' && job ? (
        <>
          <View style={styles.statRow}>
            <Stat label="Rows" value={job.row_count} />
            <Stat
              label="Errors"
              value={job.error_count}
              tone={job.error_count ? 'out' : undefined}
            />
            <Stat
              label="Duplicates"
              value={job.duplicate_count}
              tone={job.duplicate_count ? 'warning' : undefined}
            />
          </View>
          <Text style={[type.caption, styles.mb, { color: colors.textMuted }]}>
            Rows with errors can't be imported. Likely duplicates are skipped by
            default — tap to include them.
          </Text>
          {job.rows.map(r => {
            const skipped = skip.has(r.row_number);
            const tone = r.error
              ? colors.moneyOut
              : r.duplicate_of_id
              ? colors.warning
              : colors.border;
            return (
              <Pressable
                key={r.row_number}
                disabled={!!r.error}
                onPress={() =>
                  setSkip(s => {
                    const n = new Set(s);
                    if (n.has(r.row_number)) {
                      n.delete(r.row_number);
                    } else {
                      n.add(r.row_number);
                    }
                    return n;
                  })
                }
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !skipped, disabled: !!r.error }}
                accessibilityLabel={`Row ${r.row_number}. ${
                  r.error
                    ? `Error: ${r.error}`
                    : r.duplicate_of_id
                    ? 'Possible duplicate'
                    : 'Ready'
                }. ${skipped ? 'Skipped' : 'Will import'}`}
                style={[
                  styles.previewRow,
                  {
                    borderColor: tone,
                    opacity: skipped && !r.error ? 0.55 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.box,
                    {
                      borderColor: skipped ? colors.borderStrong : colors.gold,
                      backgroundColor: skipped ? 'transparent' : colors.gold,
                    },
                  ]}
                >
                  {!skipped ? (
                    <Icon name="check" size={11} color={colors.onGold} />
                  ) : null}
                </View>
                <View style={styles.flex}>
                  <Text
                    style={[type.small, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {r.data.counterparty_raw ?? '—'}
                  </Text>
                  <Text style={[type.caption, { color: colors.textMuted }]}>
                    Row {r.row_number}
                    {r.data.occurred_at
                      ? ` · ${formatDate(r.data.occurred_at, true)}`
                      : ''}
                    {r.data.reference ? ` · ${r.data.reference}` : ''}
                  </Text>
                  {r.error ? (
                    <Text style={[type.caption, { color: colors.moneyOut }]}>
                      ✕ {r.error}
                    </Text>
                  ) : null}
                  {r.duplicate_of_id ? (
                    <Text style={[type.caption, { color: colors.warning }]}>
                      ! Looks like a payment you already have
                    </Text>
                  ) : null}
                </View>
                {r.data.amount_paise ? (
                  <AmountText
                    paise={r.data.amount_paise}
                    direction={r.data.direction}
                    size="sm"
                  />
                ) : null}
              </Pressable>
            );
          })}
          {error ? (
            <ErrorState error={error} onRetry={confirm} compact />
          ) : null}
          <Button
            label={`Import ${
              job.rows.filter(r => !r.error && !skip.has(r.row_number)).length
            } payments`}
            onPress={confirm}
            loading={busy}
            disabled={
              job.rows.filter(r => !r.error && !skip.has(r.row_number))
                .length === 0
            }
            style={styles.mtL}
          />
        </>
      ) : null}

      {step === 'done' && result ? (
        <Card variant="gold" style={styles.done}>
          <View style={[styles.medal, { borderColor: colors.gold }]}>
            <Icon name="check" size={24} color={colors.gold} />
          </View>
          <Text
            style={[type.title, { color: colors.text, textAlign: 'center' }]}
          >
            Import complete
          </Text>
          <Text
            style={[
              type.body,
              styles.mtSm,
              { color: colors.textMuted, textAlign: 'center' },
            ]}
          >
            {result.created} payment{result.created === 1 ? '' : 's'} added ·{' '}
            {result.skipped} skipped
          </Text>
          <Text
            style={[
              type.small,
              styles.mtSm,
              { color: colors.textMuted, textAlign: 'center' },
            ]}
          >
            Imported payments have no purpose yet. Add one in the review inbox
            so people and budgets stay accurate.
          </Text>
          {job ? (
            <Button
              label="Reconcile with your records"
              variant="outline"
              onPress={() => nav.push('StatementRecon', { importId: job.id })}
              style={styles.mtL}
              accessibilityHint="Shows statement rows missing in the app, extra payments and amount differences"
            />
          ) : null}
          <Button
            label="Review imported payments"
            onPress={() =>
              nav.pushInTab('transactions', 'Review', { tab: 'missing' })
            }
            style={styles.mtL}
          />
          <Button
            label="Done"
            variant="ghost"
            onPress={nav.pop}
            style={styles.mtSm}
          />
        </Card>
      ) : null}
      <SectionHeader title="Privacy" />
      <Text style={[type.caption, { color: colors.textFaint }]}>
        Only dates, amounts, descriptions and references are read. Account
        numbers in the file are not stored.
      </Text>
    </Screen>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: 'out' | 'warning';
}) {
  const { colors } = useTheme();
  const c =
    tone === 'out'
      ? colors.moneyOut
      : tone === 'warning'
      ? colors.warning
      : colors.text;
  return (
    <Card style={styles.stat} padded={false}>
      <Text style={[type.amountLarge, { color: c }]}>{value}</Text>
      <Text style={[type.label, { color: colors.textMuted }]}>{label}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  flex: { flex: 1 },
  mb: { marginBottom: spacing.md },
  mtSm: { marginTop: spacing.sm },
  mtL: { marginTop: spacing.xl },
  listCard: { paddingHorizontal: spacing.lg },
  statRow: { flexDirection: 'row', marginBottom: spacing.md, gap: spacing.sm },
  stat: { flex: 1, alignItems: 'center', paddingVertical: spacing.lg },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    minHeight: MIN_TOUCH + 12,
  },
  box: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  done: { alignItems: 'center', paddingVertical: spacing.xxxl },
  medal: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
});
