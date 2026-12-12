import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import type { ImportJob, ImportMapping } from '../../api/types';
import {
  AmountText,
  Badge,
  BigActionButton,
  Button,
  Card,
  Chip,
  ErrorState,
  Icon,
  InfoNote,
  ListRow,
  MoreOptions,
  Screen,
  SectionHeader,
  Sheet,
  StepButtons,
  StepHeader,
  SuccessPanel,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import {
  DocumentPickerError,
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

type Step = 'pick' | 'map' | 'check' | 'done';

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

const TOTAL = 3;

export function ImportScreen() {
  const api = useApi();
  const { t } = usePrefs();
  const nav = useNav();
  const { invalidate } = useData();
  const { colors } = useTheme();
  const [step, setStep] = useState<Step>('pick');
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
  const [fromPdf, setFromPdf] = useState(false);
  const [picking2, setPicking2] = useState(false);
  const [pwSheet, setPwSheet] = useState(false);
  const [password, setPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);

  const table = useMemo(() => (csv.trim() ? parseCsv(csv) : []), [csv]);
  const headers = table[0] ?? [];
  const sampleRow = table[1] ?? [];

  const goMap = () => {
    setError(null);
    setFromPdf(false);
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
    setStep('check');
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
        setError(new Error(j.error_message || t('import.readFailed')));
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
      setFromPdf(true);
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
      setFromPdf(false);
      setMapping(guessMapping(rows[0]));
      setStep('map');
    } catch (e) {
      setError(
        e instanceof DocumentPickerError && e.code === 'UNSUPPORTED'
          ? new Error(t('import.pickUnsupported'))
          : e,
      );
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

  const goBack = () => {
    setError(null);
    if (step === 'check') {
      setStep(fromPdf ? 'pick' : 'map');
    } else {
      setStep('pick');
    }
  };

  const toSave = job
    ? job.rows.filter(r => !r.error && !skip.has(r.row_number)).length
    : 0;

  return (
    <Screen
      back={step === 'pick' || step === 'done' ? true : goBack}
      title={t('import.title')}
      subtitle={t('import.sub')}
      guide={{
        key: 'import',
        autoOpen: true,
        steps: [
          { glyph: '🏦', text: t('import.guide.1') },
          { glyph: '📄', text: t('import.guide.2') },
          { glyph: '✅', text: t('import.guide.3') },
        ],
      }}
    >
      {step === 'pick' ? (
        <>
          <StepHeader
            step={1}
            total={TOTAL}
            title={t('import.pickTitle')}
            subtitle={t('import.pickHint')}
          />
          <BigActionButton
            glyph="📄"
            label={t('import.chooseFile')}
            hint={t('import.chooseFileHint')}
            onPress={chooseFile}
            loading={picking2 || busy}
            testID="import-choose-file"
          />
          {file ? (
            <Text
              style={[type.body, styles.mtSm, { color: colors.textMuted }]}
              numberOfLines={2}
            >
              {t('import.chosen', {
                name: file.name,
                kb: Math.max(1, Math.round(file.size / 1024)),
              })}
            </Text>
          ) : null}
          {error ? <ErrorState error={error} compact /> : null}
          <MoreOptions
            label={`📋 ${t('import.orPaste')}`}
            initiallyOpen={!!csv.trim()}
            testID="import-paste-more"
          >
            <Card>
              <Text style={[type.bodyStrong, { color: colors.text }]}>
                {t('import.howTitle')}
              </Text>
              {[t('import.how1'), t('import.how2'), t('import.how3')].map(
                (s, i) => (
                  <Text
                    key={s}
                    style={[type.body, styles.mtSm, { color: colors.textMuted }]}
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
              testID="import-paste-input"
            />
            {table.length ? (
              <Text style={[type.body, styles.mb, { color: colors.textMuted }]}>
                {t('import.found', {
                  cols: headers.length,
                  rows: table.length - 1,
                })}
              </Text>
            ) : null}
            <BigActionButton
              glyph="➡️"
              label={t('import.pasteNext')}
              variant="secondary"
              onPress={goMap}
              disabled={table.length < 2}
              testID="import-paste-next"
            />
            <Button
              label={t('import.sample')}
              variant="ghost"
              onPress={() => setCsv(SAMPLE)}
              style={styles.mtSm}
              testID="import-sample"
            />
          </MoreOptions>
        </>
      ) : null}

      {step === 'map' ? (
        <>
          <StepHeader
            step={2}
            total={TOTAL}
            title={t('import.mapTitle')}
            subtitle={t('import.mapIntro')}
          />
          <Card padded={false} style={styles.listCard}>
            {MAPPING_FIELDS.map((f, i) => {
              const col = mapping[f.key];
              const idx = col ? headers.indexOf(col) : -1;
              const field = t(`import.field.${f.key}`);
              return (
                <ListRow
                  key={f.key}
                  title={field}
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
                  accessibilityLabel={t('import.fieldA11y', {
                    field,
                    state: col
                      ? t('import.colExample', {
                          col,
                          ex: sampleRow[idx] || '—',
                        })
                      : t('import.notSet'),
                  })}
                  divider={i < MAPPING_FIELDS.length - 1}
                />
              );
            })}
          </Card>
          {!mappingValid ? (
            <InfoNote tone="warning" text={`⚠ ${t('import.mapInvalid')}`} />
          ) : null}
          {accounts.data?.length ? (
            <MoreOptions
              label={`🏦 ${t('import.accountTitle')}`}
              initiallyOpen={accountId !== null}
              testID="import-account-more"
            >
              <View style={styles.chips}>
                {accounts.data.map(a => (
                  <Chip
                    key={a.id}
                    label={a.label}
                    selected={accountId === a.id}
                    onPress={() =>
                      setAccountId(accountId === a.id ? null : a.id)
                    }
                    accessibilityLabel={t('import.accountA11y', {
                      name: a.label,
                    })}
                  />
                ))}
              </View>
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {t('import.accountHint')}
              </Text>
            </MoreOptions>
          ) : null}
          {error ? <ErrorState error={error} onRetry={upload} compact /> : null}
          <StepButtons
            onBack={goBack}
            onNext={upload}
            nextLabel={t('import.preview')}
            nextDisabled={!mappingValid}
            nextLoading={busy}
            nextTestID="import-check"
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
        </>
      ) : null}

      {step === 'check' && job ? (
        <>
          <StepHeader
            step={3}
            total={TOTAL}
            title={t('import.checkTitle')}
            subtitle={t('import.checkHint')}
          />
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
          <Text style={[type.body, styles.mb, { color: colors.textMuted }]}>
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
                testID={`import-row-${r.row_number}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !skipped, disabled: !!r.error }}
                accessibilityLabel={`${t('import.rowN', {
                  n: r.row_number,
                })}. ${r.data.counterparty_raw ?? ''}. ${
                  r.error
                    ? t('import.cantRead', { why: r.error })
                    : r.duplicate_of_id
                    ? t('import.possibleDup')
                    : t('import.ready')
                }. ${skipped ? t('import.skipped') : t('import.willImport')}`}
                style={[
                  styles.previewRow,
                  {
                    borderColor: tone,
                    opacity: skipped && !r.error ? 0.7 : 1,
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
                    <Icon name="check" size={14} color={colors.onGold} />
                  ) : null}
                </View>
                <View style={styles.flex}>
                  <Text
                    style={[type.body, { color: colors.text }]}
                    numberOfLines={2}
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
                  <Text style={[type.caption, { color: colors.textMuted }]}>
                    {r.error
                      ? ''
                      : skipped
                      ? t('import.skipped')
                      : `✓ ${t('import.willImport')}`}
                  </Text>
                  {r.error ? (
                    <Text style={[type.caption, { color: colors.moneyOut }]}>
                      ✕ {t('import.cantRead', { why: r.error })}
                    </Text>
                  ) : null}
                  {r.duplicate_of_id ? (
                    <Text style={[type.caption, { color: colors.warning }]}>
                      ⚠ {t('import.dupNote')}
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
          <StepButtons
            onBack={goBack}
            onNext={confirm}
            nextGlyph="✓"
            nextLabel={t('import.importN', { n: toSave })}
            nextDisabled={toSave === 0}
            nextLoading={busy}
            nextTestID="import-save"
          />
        </>
      ) : null}

      {step === 'done' && result ? (
        <SuccessPanel
          title={t('import.complete')}
          sentence={t('import.result', {
            added: result.created,
            skipped: result.skipped,
          })}
        >
          <Text
            style={[
              type.body,
              styles.mb,
              styles.center,
              { color: colors.textMuted },
            ]}
          >
            {t('import.doneNote')}
          </Text>
          <BigActionButton
            glyph="✍️"
            label={t('import.reviewImported')}
            onPress={() =>
              nav.pushInTab('transactions', 'Review', { tab: 'missing' })
            }
            testID="import-done-review"
          />
          {job ? (
            <BigActionButton
              glyph="🔍"
              variant="secondary"
              label={t('import.compare')}
              accessibilityHint={t('import.compareHint')}
              onPress={() => nav.push('StatementRecon', { importId: job.id })}
              style={styles.mtSm}
              testID="import-done-compare"
            />
          ) : null}
          <BigActionButton
            glyph="✓"
            variant="secondary"
            label={t('common.done')}
            onPress={nav.pop}
            style={styles.mtSm}
            testID="import-done-close"
          />
        </SuccessPanel>
      ) : null}
      <SectionHeader title={t('import.privacy')} />
      <Text style={[type.caption, { color: colors.textMuted }]}>
        {t('import.privacyBody')}
      </Text>
      <Sheet
        visible={pwSheet}
        onClose={() => {
          setPwSheet(false);
          setPassword('');
        }}
        title={`🔒 ${t('import.pdfPasswordTitle')}`}
        subtitle={file?.name}
      >
        <Text style={[type.body, styles.mb, { color: colors.textMuted }]}>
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
          testID="import-pw-input"
        />
        <BigActionButton
          glyph="🔓"
          label={t('import.unlock')}
          disabled={!password || !file}
          loading={busy}
          onPress={() => file && uploadPdf(file, password)}
          testID="import-unlock"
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
  const { t } = usePrefs();
  const c =
    tone === 'out'
      ? colors.moneyOut
      : tone === 'warning'
      ? colors.warning
      : colors.text;
  return (
    <Card
      style={styles.stat}
      padded={false}
      accessibilityLabel={t('import.statA11y', { n: value, label })}
    >
      <Text style={[type.amountLarge, { color: c }]}>{value}</Text>
      <Text
        style={[type.caption, styles.center, { color: colors.textMuted }]}
      >
        {label}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  flex: { flex: 1 },
  mb: { marginBottom: spacing.md },
  mtSm: { marginTop: spacing.sm },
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
    width: 26,
    height: 26,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  center: { textAlign: 'center' },
});
