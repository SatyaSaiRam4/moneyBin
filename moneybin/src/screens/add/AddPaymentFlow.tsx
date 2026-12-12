import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import type { Account, Direction, TxnKind, TxnStatus } from '../../api/types';
import {
  AmountText,
  Avatar,
  Button,
  Card,
  Chip,
  Icon,
  InfoNote,
  KeyValue,
  ListRow,
  SegmentedControl,
  TextField,
} from '../../components';
import type { AddPaymentPrefill } from '../../navigation/routes';
import { usePrefs } from '../../state/PrefsContext';
import { useMutate } from '../../state/useQuery';
import {
  MIN_TOUCH,
  radii,
  spacing,
  type,
  useStyles,
  useTheme,
} from '../../theme';
import type { Palette } from '../../theme';
import {
  addDaysToKey,
  formatDayKey,
  istDayKey,
  istToUtcISO,
  toIST,
} from '../../utils/date';
import { formatPaise } from '../../utils/money';
import { useAccounts, useCategories } from '../shared/hooks';
import { PersonPickerSheet, type PersonChoice } from '../shared/Pickers';
import type { ParsedReceipt } from '../../api/attachmentTypes';
import { mediaCapture, formatDuration } from '../../native/mediaCapture';
import { submitAttachment } from '../../services/pendingAttachments';
import { readReceipt } from '../../services/receiptMedia';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import {
  AddReceiptSheet,
  ReceiptThumb,
} from '../attachments/AttachmentWidgets';
import { VoiceRecorderSheet } from '../attachments/VoiceRecorderSheet';

/** A receipt / voice note picked while adding a payment; uploaded after the payment is saved. */
type DraftAttachment =
  | {
      key: string;
      kind: 'receipt';
      uri: string;
      size: number;
      ocr: ParsedReceipt | null;
    }
  | {
      key: string;
      kind: 'voice';
      uri: string;
      size: number;
      durationMs: number;
      transcript: string | null;
    };

type Step =
  | 'amount'
  | 'direction'
  | 'account'
  | 'person'
  | 'purpose'
  | 'status'
  | 'confirm';
const ALL_STEPS: Step[] = [
  'amount',
  'direction',
  'account',
  'person',
  'purpose',
  'status',
  'confirm',
];

export const PURPOSES = [
  'Food',
  'Petrol',
  'Rent',
  'Loan',
  'Repayment',
  'Gift',
  'Shopping',
  'Other',
] as const;
export type Purpose = (typeof PURPOSES)[number];

export function purposeToKind(
  p: Purpose,
  d: Direction,
): { kind: TxnKind; category: string | null } {
  switch (p) {
    case 'Food':
      return { kind: 'expense', category: 'Food & Dining' };
    case 'Petrol':
      return { kind: 'expense', category: 'Fuel' };
    case 'Rent':
      return { kind: 'expense', category: 'Rent' };
    case 'Loan':
      return {
        kind: d === 'out' ? 'loan_given' : 'loan_taken',
        category: null,
      };
    case 'Repayment':
      return {
        kind: d === 'out' ? 'repayment_made' : 'repayment_received',
        category: null,
      };
    case 'Gift':
      return {
        kind: d === 'out' ? 'gift_given' : 'gift_received',
        category: 'Gifts',
      };
    case 'Shopping':
      return { kind: 'purchase', category: 'Shopping' };
    default:
      return { kind: d === 'out' ? 'expense' : 'income', category: 'Other' };
  }
}

function kindToPurpose(k?: TxnKind): Purpose | null {
  if (!k) {
    return null;
  }
  if (k === 'loan_given' || k === 'loan_taken') {
    return 'Loan';
  }
  if (k === 'repayment_made' || k === 'repayment_received') {
    return 'Repayment';
  }
  if (k === 'gift_given' || k === 'gift_received') {
    return 'Gift';
  }
  return null;
}

export function AddPaymentFlow({
  prefill,
  onClose,
}: {
  prefill: AddPaymentPrefill | null;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={!!prefill}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <SafeAreaProvider>
        {prefill ? <Flow prefill={prefill} onClose={onClose} /> : null}
      </SafeAreaProvider>
    </Modal>
  );
}

function Flow({
  prefill,
  onClose,
}: {
  prefill: AddPaymentPrefill;
  onClose: () => void;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, prefs } = usePrefs();
  const insets = useSafeAreaInsets();
  const mutate = useMutate();
  const accounts = useAccounts();
  const categories = useCategories();

  const steps = useMemo(
    () =>
      ALL_STEPS.filter(
        s =>
          !(s === 'direction' && prefill.direction) &&
          !(s === 'person' && (prefill.person_id || prefill.person_name)),
      ),
    [prefill],
  );
  const [stepIdx, setStepIdx] = useState(0);
  const step = steps[stepIdx];

  const [digits, setDigits] = useState('');
  const [direction, setDirection] = useState<Direction>(
    prefill.direction ?? 'out',
  );
  const [account, setAccount] = useState<Account | null>(null);
  const [person, setPerson] = useState<PersonChoice | null>(
    prefill.person_name
      ? ({
          id: prefill.person_id ?? null,
          display_name: prefill.person_name,
        } as PersonChoice)
      : null,
  );
  const [purpose, setPurpose] = useState<Purpose | null>(
    kindToPurpose(prefill.kind),
  );
  const [note, setNote] = useState(prefill.purpose ?? '');
  const [status, setStatus] = useState<TxnStatus>('success');
  const [dayOffset, setDayOffset] = useState(0);
  const [personSheet, setPersonSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const api = useApi();
  const { show } = useToast();
  const [drafts, setDrafts] = useState<DraftAttachment[]>([]);
  const [mediaSheet, setMediaSheet] = useState<null | 'receipt' | 'voice'>(
    null,
  );
  const [reading, setReading] = useState(false);
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const savedRef = useRef(false);
  // files picked but never saved with a payment are removed from the cache
  useEffect(
    () => () => {
      if (!savedRef.current) {
        draftsRef.current.forEach(d => mediaCapture.deleteTemp(d.uri));
      }
    },
    [],
  );
  const removeDraft = (key: string) =>
    setDrafts(ds => {
      const d = ds.find(x => x.key === key);
      if (d) {
        mediaCapture.deleteTemp(d.uri);
      }
      return ds.filter(x => x.key !== key);
    });

  const paise = useMemo(() => {
    if (!digits) {
      return 0;
    }
    const [i, f = ''] = digits.split('.');
    return parseInt(i || '0', 10) * 100 + parseInt((f + '00').slice(0, 2), 10);
  }, [digits]);

  const next = () => setStepIdx(i => Math.min(steps.length - 1, i + 1));
  const back = () => (stepIdx === 0 ? onClose() : setStepIdx(i => i - 1));

  const press = (k: string) => {
    setDigits(d => {
      if (k === '⌫') {
        return d.slice(0, -1);
      }
      if (k === '.') {
        return d.includes('.') ? d : (d || '0') + '.';
      }
      const [i, f] = d.split('.');
      if (f !== undefined && f.length >= 2) {
        return d;
      }
      if (f === undefined && (i ?? '').length >= 9) {
        return d;
      }
      if (d === '0') {
        return k;
      }
      return d + k;
    });
  };

  const mapping = purpose
    ? purposeToKind(purpose, direction)
    : {
        kind: (direction === 'out' ? 'expense' : 'income') as TxnKind,
        category: null,
      };
  const categoryId = mapping.category
    ? categories.data?.find(c => c.name === mapping.category)?.id ?? null
    : null;
  const today = istDayKey(new Date());
  const dayKey = addDaysToKey(today, -dayOffset);

  const occurredAt = () => {
    const nowIst = toIST(new Date());
    const [y, m, d] = dayKey.split('-').map(Number);
    return dayOffset === 0
      ? new Date().toISOString()
      : istToUtcISO(y, m, d, nowIst.getUTCHours(), nowIst.getUTCMinutes());
  };

  const save = async () => {
    setSaving(true);
    const r = await mutate(
      a =>
        a.createTransaction({
          amount_paise: paise,
          direction,
          kind: mapping.kind,
          status,
          occurred_at: occurredAt(),
          account_id: account?.id ?? null,
          person_id: person?.id ?? null,
          person_name: person && !person.id ? person.display_name : null,
          note: note.trim() || null,
          category_id: categoryId,
          app_source: account?.type === 'cash' ? 'cash' : null,
        }),
      {
        success: t(direction === 'out' ? 'add.savedOut' : 'add.savedIn', {
          amount: formatPaise(paise),
        }),
      },
    );
    setSaving(false);
    if (r) {
      savedRef.current = true;
      onClose();
      if (drafts.length) {
        uploadDrafts(r.id);
      }
    }
  };

  /** Upload queued files once the payment exists (offline → kept as "Pending upload"). */
  const uploadDrafts = async (txId: string) => {
    let pending = 0;
    let failed: string | null = null;
    for (const d of drafts) {
      const o = await submitAttachment(
        api,
        d.kind === 'receipt'
          ? {
              kind: 'receipt',
              uri: d.uri,
              mime_type: d.uri.startsWith('data:image/png')
                ? 'image/png'
                : 'image/jpeg',
              size_bytes: d.size,
              ocr_json: d.ocr,
              transaction_ref: txId,
            }
          : {
              kind: 'voice',
              uri: d.uri,
              mime_type: 'audio/mp4',
              size_bytes: d.size,
              duration_ms: d.durationMs,
              transcript: d.transcript,
              transaction_ref: txId,
            },
      );
      if (o.state === 'pending') {
        pending += 1;
      } else if (o.state === 'failed') {
        failed = o.message;
      }
    }
    if (failed) {
      show({ message: failed, tone: 'error' });
    } else if (pending) {
      show({ message: t('media.pendingToast') });
    }
  };

  const titles: Record<Step, string> = {
    amount: t('add.title.amount'),
    direction: t('add.title.direction'),
    account: t('add.title.account'),
    person: t(
      direction === 'out' ? 'add.title.personOut' : 'add.title.personIn',
    ),
    purpose: t('add.title.purpose'),
    status: t('add.title.status'),
    confirm: t('add.title.confirm'),
  };

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top + spacing.sm,
          paddingBottom: insets.bottom + spacing.md,
        },
      ]}
    >
      <View style={styles.top}>
        <Pressable
          onPress={back}
          accessibilityRole="button"
          accessibilityLabel={
            stepIdx === 0 ? t('common.close') : t('common.back')
          }
          style={styles.iconBtn}
        >
          <Icon
            name={stepIdx === 0 ? 'close' : 'chevronLeft'}
            size={18}
            color={colors.text}
          />
        </Pressable>
        <View
          style={styles.dots}
          accessibilityLabel={t('onb.step', {
            n: stepIdx + 1,
            total: steps.length,
          })}
        >
          {steps.map((s, i) => (
            <View
              key={s}
              style={[
                styles.dot,
                i <= stepIdx && { backgroundColor: colors.gold },
                i === stepIdx && styles.dotActive,
              ]}
            />
          ))}
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
          style={styles.iconBtn}
        >
          <Text style={[type.small, { color: colors.textMuted }]}>
            {t('common.cancel')}
          </Text>
        </Pressable>
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {titles[step]}
      </Text>

      {step === 'amount' ? (
        <View style={styles.flex}>
          <View style={styles.amountBox}>
            <Text
              style={styles.amountBig}
              accessibilityLabel={t('add.amountA11y', {
                amount: formatPaise(paise),
              })}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              ₹
              {digits
                ? formatPaise(paise, {
                    symbol: false,
                    decimals: digits.includes('.') ? 'always' : 'never',
                  })
                : '0'}
            </Text>
            {prefill.person_name ? (
              <Text style={[type.small, { color: colors.textMuted }]}>
                {t(prefill.direction === 'in' ? 'add.fromName' : 'add.toName', {
                  name: prefill.person_name,
                })}
              </Text>
            ) : null}
          </View>
          <View style={styles.keypad}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map(
              k => (
                <Pressable
                  key={k}
                  onPress={() => press(k)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    k === '⌫'
                      ? t('common.delete')
                      : k === '.'
                      ? t('add.decimal')
                      : k
                  }
                  style={({ pressed }) => [
                    styles.key,
                    pressed && styles.keyPressed,
                  ]}
                >
                  <Text style={styles.keyText}>{k}</Text>
                </Pressable>
              ),
            )}
          </View>
          <Button
            label={t('common.continue')}
            onPress={next}
            disabled={paise <= 0}
            testID="amount-continue"
          />
        </View>
      ) : null}

      {step === 'direction' ? (
        <View style={styles.flex}>
          {(['out', 'in'] as Direction[]).map(d => (
            <Card
              key={d}
              variant={direction === d ? 'gold' : 'default'}
              style={styles.dirCard}
              onPress={() => {
                setDirection(d);
                next();
              }}
              accessibilityLabel={
                d === 'out' ? t('add.sentA11y') : t('add.receivedA11y')
              }
            >
              <View
                style={[
                  styles.dirIcon,
                  {
                    backgroundColor:
                      d === 'out' ? colors.moneyOutBg : colors.moneyInBg,
                  },
                ]}
              >
                <Icon
                  name={d === 'out' ? 'arrowUp' : 'arrowDown'}
                  size={22}
                  color={d === 'out' ? colors.moneyOut : colors.moneyIn}
                />
              </View>
              <View style={styles.flex}>
                <Text style={[type.heading, { color: colors.text }]}>
                  {d === 'out' ? t('add.sent') : t('add.received')}
                </Text>
                <Text style={[type.small, { color: colors.textMuted }]}>
                  {d === 'out' ? t('add.sentSub') : t('add.receivedSub')}
                </Text>
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      {step === 'account' ? (
        <ScrollView style={styles.flex}>
          {(accounts.data ?? []).map(a => (
            <ListRow
              key={a.id}
              title={a.label}
              subtitle={[t(`add.acct.${a.type}`), a.masked_number]
                .filter(Boolean)
                .join(' · ')}
              right={
                account?.id === a.id ? (
                  <Icon name="check" size={16} color={colors.gold} />
                ) : undefined
              }
              onPress={() => {
                setAccount(a);
                next();
              }}
            />
          ))}
          {accounts.error ? (
            <InfoNote tone="warning" text={t('add.accountsError')} />
          ) : null}
          <Button
            label={t('add.skipNotSure')}
            variant="ghost"
            onPress={() => {
              setAccount(null);
              next();
            }}
            style={styles.mt}
          />
        </ScrollView>
      ) : null}

      {step === 'person' ? (
        <View style={styles.flex}>
          {person ? (
            <Card variant="gold" style={styles.personCard}>
              <Avatar name={person.display_name} size={52} />
              <View style={[styles.flex, styles.ml]}>
                <Text style={[type.heading, { color: colors.text }]}>
                  {person.display_name}
                </Text>
                <Text style={[type.small, { color: colors.textMuted }]}>
                  {person.id ? t('add.existingPerson') : t('add.newPerson')}
                </Text>
              </View>
            </Card>
          ) : null}
          <Button
            label={person ? t('add.chooseElse') : t('add.searchPerson')}
            variant="outline"
            icon="search"
            onPress={() => setPersonSheet(true)}
          />
          <Button
            label={t('add.noPerson')}
            variant="ghost"
            onPress={() => {
              setPerson(null);
              next();
            }}
            style={styles.mt}
          />
          <View style={styles.flex} />
          <Button
            label={t('common.continue')}
            onPress={next}
            disabled={!person}
          />
          <PersonPickerSheet
            visible={personSheet}
            onClose={() => setPersonSheet(false)}
            onPick={p => {
              setPerson(p);
              setPersonSheet(false);
            }}
          />
        </View>
      ) : null}

      {step === 'purpose' ? (
        <ScrollView style={styles.flex} keyboardShouldPersistTaps="handled">
          <View style={styles.chipWrap}>
            {PURPOSES.map(p => (
              <Chip
                key={p}
                label={t(`add.purpose.${p}`)}
                selected={purpose === p}
                onPress={() => setPurpose(purpose === p ? null : p)}
              />
            ))}
          </View>
          {purpose ? (
            <InfoNote
              tone={
                purpose === 'Loan' || purpose === 'Repayment' ? 'gold' : 'muted'
              }
              text={
                purpose === 'Loan'
                  ? direction === 'out'
                    ? t(
                        person
                          ? 'add.loanGivenNote'
                          : 'add.loanGivenNoteNoName',
                        {
                          kind: t('add.kind.loan_given'),
                          name: person?.display_name ?? '',
                        },
                      )
                    : t(
                        person
                          ? 'add.loanTakenNote'
                          : 'add.loanTakenNoteNoName',
                        {
                          kind: t('add.kind.loan_taken'),
                          name: person?.display_name ?? '',
                        },
                      )
                  : purpose === 'Repayment'
                  ? t('add.repaymentNote')
                  : purpose === 'Gift'
                  ? t('add.giftNote')
                  : t('add.recordedAs', {
                      kind: `${t(`add.kind.${mapping.kind}`)}${
                        mapping.category ? ` · ${mapping.category}` : ''
                      }`,
                    })
              }
            />
          ) : null}
          <TextField
            label={t('add.noteLabel')}
            value={note}
            onChangeText={setNote}
            placeholder={t('add.notePh')}
            multiline
          />
          <View style={styles.mediaRow}>
            <Button
              label={t('media.receipt.add')}
              variant="outline"
              size="sm"
              icon="plus"
              disabled={reading}
              loading={reading}
              onPress={() => setMediaSheet('receipt')}
              style={styles.flex}
              testID="add-flow-receipt"
            />
            <View style={styles.mediaGap} />
            <Button
              label={t('media.voice.add')}
              variant="outline"
              size="sm"
              onPress={() => setMediaSheet('voice')}
              style={styles.flex}
              testID="add-flow-voice"
            />
          </View>
          {drafts.length ? (
            <View style={styles.draftWrap}>
              {drafts.map(d =>
                d.kind === 'receipt' ? (
                  <View key={d.key} style={styles.draftItem}>
                    <ReceiptThumb
                      localUri={d.uri}
                      label={t('media.receipt.pendingA11y')}
                    />
                    <Button
                      label={t('media.remove')}
                      variant="ghost"
                      size="sm"
                      onPress={() => removeDraft(d.key)}
                    />
                  </View>
                ) : (
                  <View key={d.key} style={styles.draftItem}>
                    <Chip
                      label={`▶ ${formatDuration(d.durationMs)}`}
                      accessibilityLabel={t('media.voice.draftA11y', {
                        time: formatDuration(d.durationMs),
                      })}
                    />
                    <Button
                      label={t('media.remove')}
                      variant="ghost"
                      size="sm"
                      onPress={() => removeDraft(d.key)}
                    />
                  </View>
                ),
              )}
              <Text style={[type.caption, { color: colors.textFaint }]}>
                {t('media.uploadAfterSave')}
              </Text>
            </View>
          ) : null}
          <Button label={t('common.continue')} onPress={next} />
          <AddReceiptSheet
            visible={mediaSheet === 'receipt'}
            onClose={() => setMediaSheet(null)}
            onPicked={async img => {
              setReading(true);
              const ocr = await readReceipt(img.uri, {
                demo: api.mode === 'demo',
                lang: prefs.language,
              });
              setReading(false);
              setDrafts(ds => [
                ...ds,
                {
                  key: `r${Date.now()}`,
                  kind: 'receipt',
                  uri: img.uri,
                  size: img.size,
                  ocr,
                },
              ]);
              if (ocr?.total_paise && ocr.total_paise !== paise) {
                show({
                  message: t('media.ocr.addFlowDiffers', {
                    amount: prefs.privacyMode
                      ? '₹ ••••'
                      : formatPaise(ocr.total_paise),
                  }),
                  tone: 'error',
                });
              }
            }}
          />
          <VoiceRecorderSheet
            visible={mediaSheet === 'voice'}
            onClose={() => setMediaSheet(null)}
            noteEmpty={!note.trim()}
            onSave={d => {
              setMediaSheet(null);
              setDrafts(ds => [
                ...ds,
                {
                  key: `v${Date.now()}`,
                  kind: 'voice',
                  uri: d.uri,
                  size: d.size,
                  durationMs: d.durationMs,
                  transcript: d.transcript,
                },
              ]);
              if (d.useAsNote && d.transcript) {
                setNote(d.transcript);
              }
            }}
          />
        </ScrollView>
      ) : null}

      {step === 'status' ? (
        <View style={styles.flex}>
          <SegmentedControl
            options={[
              { value: 'success', label: `✓ ${t('add.completed')}` },
              { value: 'pending', label: `◷ ${t('add.pending')}` },
            ]}
            value={status === 'pending' ? 'pending' : 'success'}
            onChange={v => setStatus(v as TxnStatus)}
            accessibilityLabel={t('add.statusA11y')}
          />
          <Text style={[type.small, styles.help, { color: colors.textMuted }]}>
            {t('add.pendingNote')}
          </Text>
          <Text style={[type.label, styles.mtL, { color: colors.textMuted }]}>
            {t('add.when')}
          </Text>
          <View style={styles.chipWrap}>
            {[0, 1, 2, 3].map(o => (
              <Chip
                key={o}
                label={
                  o === 0
                    ? t('add.today')
                    : o === 1
                    ? t('add.yesterday')
                    : formatDayKey(addDaysToKey(today, -o))
                }
                selected={dayOffset === o}
                onPress={() => setDayOffset(o)}
              />
            ))}
          </View>
          <View style={styles.flex} />
          <Button label={t('add.review')} onPress={next} />
        </View>
      ) : null}

      {step === 'confirm' ? (
        <ScrollView style={styles.flex}>
          <Card variant="gold" style={styles.confirmHero}>
            <AmountText
              paise={paise}
              direction={direction}
              size="hero"
              alwaysVisible
            />
            <Text style={[type.small, { color: colors.textMuted }]}>
              {person
                ? t(direction === 'out' ? 'add.sentTo' : 'add.receivedFrom', {
                    name: person.display_name,
                  })
                : direction === 'out'
                ? t('add.sent')
                : t('add.received')}
            </Text>
          </Card>
          <KeyValue
            label={t('add.kv.kind')}
            value={t(`add.kind.${mapping.kind}`)}
          />
          <KeyValue
            label={t('add.kv.category')}
            value={mapping.category ?? '—'}
          />
          <KeyValue label={t('add.kv.note')} value={note.trim() || '—'} />
          <KeyValue
            label={t('add.kv.account')}
            value={account?.label ?? t('add.notSet')}
          />
          <KeyValue
            label={t('add.kv.status')}
            value={status === 'success' ? t('add.completed') : t('add.pending')}
          />
          <KeyValue
            label={t('add.kv.date')}
            value={formatDayKey(dayKey, true)}
          />
          <Button
            label={t('add.save')}
            onPress={save}
            loading={saving}
            style={styles.mtL}
            testID="save-payment"
          />
        </ScrollView>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg, paddingHorizontal: spacing.xl },
    flex: { flex: 1 },
    mediaRow: { flexDirection: 'row', marginBottom: spacing.md },
    mediaGap: { width: spacing.sm },
    draftWrap: { marginBottom: spacing.md },
    draftItem: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.xs,
    },
    top: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    iconBtn: {
      minWidth: MIN_TOUCH,
      height: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dots: { flexDirection: 'row', alignItems: 'center' },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: c.surface3,
      marginHorizontal: 3,
    },
    dotActive: { width: 18 },
    title: {
      ...type.title,
      color: c.text,
      marginTop: spacing.lg,
      marginBottom: spacing.xl,
    },
    amountBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    amountBig: {
      fontFamily: type.serif,
      fontSize: 56,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    keypad: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.lg,
    },
    key: {
      width: '33.33%',
      height: 64,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radii.md,
    },
    keyPressed: { backgroundColor: c.surface2 },
    keyText: { fontFamily: type.serif, fontSize: 28, color: c.text },
    dirCard: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.md,
      paddingVertical: spacing.xxl,
    },
    dirIcon: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.lg,
    },
    personCard: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.lg,
    },
    ml: { marginLeft: spacing.lg },
    mt: { marginTop: spacing.sm },
    mtL: { marginTop: spacing.xl },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.md,
    },
    help: { marginTop: spacing.sm },
    confirmHero: { alignItems: 'center', marginBottom: spacing.md },
  });
