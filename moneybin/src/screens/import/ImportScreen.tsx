import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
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
  Sheet,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import {
  documentPicker,
  isPdf,
  type PickedDocument,
} from '../../native/documentPicker';
import { useData } from '../../state/DataContext';
import { usePrefs } from '../../state/PrefsContext';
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

/** True when the server says the PDF needs a password (A04). */
export function needsPdfPassword(e: unknown): boolean {
  if (!(e instanceof ApiError)) {
    return false;
  }
  if (e.code === 'pdf_password_required') {
    return true;
  }
  const detail = JSON.stringify(e.details ?? '');
  return (
    (e.code === 'bad_request' || e.code === 'validation_error') &&
    /password|encrypted/i.test(`${e.message} ${detail}`)
  );
}

export function ImportScreen() {
  const api = useApi();
  const { t } = usePrefs();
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
  const [file, setFile] = useState<PickedDocument | null>(null);
  const [picking2, setPicking2] = useState(false);
  const [pwSheet, setPwSheet] = useState(false);
  const [password, setPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);

  const table = useMemo(() => (csv.trim() ? parseCsv(csv) : []), [csv]);
  const headers = table[0] ?? [];
  const sampleRow = table[1] ?? [];

  const goMap = () => {
    setMapping(guessMapping(headers));
    setStep('map');
  };

  const mappingValid =
    !!mapping.date && (!!mapping.amount || !!mapping.debit || !!mapping.credit);

  const showPreview = (j: ImportJob) => {
    setJob(j);
    setSkip(
      new Set(
        j.rows.filter(r => r.error || r.duplicate_of_id).map(r => r.row_number),
      ),
    );
    setStep('preview');
  };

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
      showPreview(j);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  /** Upload a picked PDF; asks for the statement password when the server needs one. */
  const uploadPdf = async (doc: PickedDocument, pw?: string) => {
    if (!api.createImportFile) {
      setError(new Error(t('import.pdfDemo')));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const j = await api.createImportFile(
        { uri: doc.uri, name: doc.name, mimeType: doc.mimeType },
        pw ? { password: pw } : undefined,
      );
      setPwSheet(false);
      setPassword('');
      showPreview(j);
    } catch (e) {
      if (needsPdfPassword(e)) {
        setPwError(pw ? t('import.pdfWrongPassword') : null);
        setPwSheet(true);
      } else {
        setError(e);
      }
    } finally {
      setBusy(false);
    }
  };

  const chooseFile = async () => {
    setError(null);
    setPicking2(true);
    try {
      const doc = await documentPicker.pick();
      if (!doc) {
        return;
      }
      setFile(doc);
      if (isPdf(doc)) {
        await uploadPdf(doc);
        return;
      }
      const text = doc.text ?? '';
      const rows = text.trim() ? parseCsv(text) : [];
      if (rows.length < 2) {
        setError(new Error(t('import.fileEmpty')));
        return;
      }
      setCsv(text);
      setMapping(guessMapping(rows[0]));
      setStep('map');
    } catch (e) {
      setError(e);
    } finally {
      setPicking2(false);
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
      title={t('import.title')}
      eyebrow={t('import.step', { n: stepNo, total: 4 })}
    >
      {step === 'paste' ? (
        <>
          <Card variant="gold">
            <Text style={[type.bodyStrong, { color: colors.text }]}>
              {t('import.fileTitle')}
            </Text>
            <Text
              style={[type.small, styles.mtSm, { color: colors.textMuted }]}
            >
              {t('import.fileBody')}
            </Text>
            <Button
              label={t('import.chooseFile')}
              onPress={chooseFile}
              loading={picking2 || busy}
              style={styles.mtL}
              testID="import-choose-file"
            />
            {file ? (
              <Text
                style={[type.caption, styles.mtSm, { color: colors.textMuted }]}
                numberOfLines={1}
              >
                {t('import.chosen', {
                  name: file.name,
                  kb: Math.max(1, Math.round(file.size / 1024)),
                })}
              </Text>
            ) : null}
          </Card>
          {error ? <ErrorState error={error} compact /> : null}
          <SectionHeader title={t('import.orPaste')} />
          <Card>
            <Text style={[type.bodyStrong, { color: colors.text }]}>
              {t('import.howTitle')}
            </Text>
            {[t('import.how1'), t('import.how2'), t('import.how3')].map(
              (s, i) => (
                <Text
                  key={s}
                  style={[type.small, styles.mtSm, { color: colors.textMuted }]}
                >
                  {i + 1}. {s}
                </Text>
              ),
            )}
          </Card>
          <TextField
            label={t('import.csvText')}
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
              {t('import.found', {
                cols: headers.length,
                rows: table.length - 1,
              })}
            </Text>
          ) : null}
          <Button
            label={t('common.continue')}
            onPress={goMap}
            disabled={table.length < 2}
          />
          <Button
            label={t('import.sample')}
            variant="ghost"
            onPress={() => setCsv(SAMPLE)}
            style={styles.mtSm}
          />
        </>
      ) : null}

      {step === 'map' ? (
        <>
          <Text style={[type.small, styles.mb, { color: colors.textMuted }]}>
            {t('import.mapIntro')}
          </Text>
          <Card padded={false} style={styles.listCard}>
            {MAPPING_FIELDS.map((f, i) => {
              const col = mapping[f.key];
              const idx = col ? headers.indexOf(col) : -1;
              return (
                <ListRow
                  key={f.key}
                  title={t(`import.field.${f.key}`)}
                  subtitle={
                    col
                      ? t('import.colExample', {
                          col,
                          ex: sampleRow[idx] || '—',
                        })
                      : t(`import.fieldHint.${f.key}`)
                  }
                  right={
                    col ? (
                      <Badge label={t('import.mapped')} tone="in" />
                    ) : (
                      <Badge label={t('import.notSet')} />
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
            <InfoNote tone="warning" text={t('import.mapInvalid')} />
          ) : null}
          {error ? <ErrorState error={error} onRetry={upload} compact /> : null}
          <Button
            label={t('import.preview')}
            onPress={upload}
            loading={busy}
            disabled={!mappingValid}
            style={styles.mtL}
          />
          <OptionSheet
            visible={picking !== null}
            title={
              picking
                ? t('import.columnFor', { field: t(`import.field.${picking}`) })
                : ''
            }
            options={headers.map(h => ({
              value: h,
              label: h,
              sub: t('import.eg', { ex: sampleRow[headers.indexOf(h)] ?? '' }),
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
            <Stat label={t('import.rows')} value={job.row_count} />
            <Stat
              label={t('import.errors')}
              value={job.error_count}
              tone={job.error_count ? 'out' : undefined}
            />
            <Stat
              label={t('import.duplicates')}
              value={job.duplicate_count}
              tone={job.duplicate_count ? 'warning' : undefined}
            />
          </View>
          <Text style={[type.caption, styles.mb, { color: colors.textMuted }]}>
            {t('import.previewNote')}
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
                accessibilityLabel={`${t('import.rowN', {
                  n: r.row_number,
                })}. ${
                  r.error
                    ? `${t('import.errors')}: ${r.error}`
                    : r.duplicate_of_id
                    ? t('import.possibleDup')
                    : t('import.ready')
                }. ${skipped ? t('import.skipped') : t('import.willImport')}`}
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
                    {t('import.rowN', { n: r.row_number })}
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
                      ! {t('import.dupNote')}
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
            label={t('import.importN', {
              n: job.rows.filter(r => !r.error && !skip.has(r.row_number))
                .length,
            })}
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
            {t('import.complete')}
          </Text>
          <Text
            style={[
              type.body,
              styles.mtSm,
              { color: colors.textMuted, textAlign: 'center' },
            ]}
          >
            {t('import.result', {
              added: result.created,
              skipped: result.skipped,
            })}
          </Text>
          <Text
            style={[
              type.small,
              styles.mtSm,
              { color: colors.textMuted, textAlign: 'center' },
            ]}
          >
            {t('import.doneNote')}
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
            label={t('import.reviewImported')}
            onPress={() =>
              nav.pushInTab('transactions', 'Review', { tab: 'missing' })
            }
            style={styles.mtL}
          />
          <Button
            label={t('common.done')}
            variant="ghost"
            onPress={nav.pop}
            style={styles.mtSm}
          />
        </Card>
      ) : null}
      <SectionHeader title={t('import.privacy')} />
      <Text style={[type.caption, { color: colors.textFaint }]}>
        {t('import.privacyBody')}
      </Text>
      <Sheet
        visible={pwSheet}
        onClose={() => {
          setPwSheet(false);
          setPassword('');
        }}
        title={t('import.pdfPasswordTitle')}
        subtitle={file?.name}
      >
        <Text style={[type.small, styles.mb, { color: colors.textMuted }]}>
          {t('import.pdfPasswordBody')}
        </Text>
        <TextField
          label={t('import.pdfPassword')}
          value={password}
          onChangeText={v => {
            setPassword(v);
            setPwError(null);
          }}
          secureTextEntry
          autoCapitalize="none"
          error={pwError}
        />
        <Button
          label={t('import.unlock')}
          disabled={!password || !file}
          loading={busy}
          onPress={() => file && uploadPdf(file, password)}
        />
      </Sheet>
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
