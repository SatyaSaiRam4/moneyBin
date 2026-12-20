import type { IconName } from '../../components/Icon';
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
  BigActionButton,
  Button,
  Card,
  Chip,
  GuideTip,
  Icon,
  InfoNote,
  ListRow,
  MoreOptions,
  SegmentedControl,
  StepButtons,
  StepHeader,
  SuccessPanel,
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

/** One question per step (Simple UI rule 6). Direction / person are skipped when prefilled. */
type Step =
  | 'amount'
  | 'direction'
  | 'person'
  | 'purpose'
  | 'when'
  | 'account'
  | 'confirm';
const ALL_STEPS: Step[] = [
  'amount',
  'direction',
  'person',
  'purpose',
  'when',
  'account',
  'confirm',
];

const PURPOSE_GLYPH: Record<string, IconName> = {
  Food: 'tag',
  Petrol: 'tag',
  Rent: 'home',
  Loan: 'swap',
  Repayment: 'undo',
  Gift: 'tag',
  Shopping: 'store',
  Other: 'edit',
};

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
  // bumping the key starts a fresh, empty flow ("Add another payment")
  const [run, setRun] = useState(0);
  return (
    <Modal
      visible={!!prefill}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <SafeAreaProvider>
        {prefill ? (
          <Flow
            key={run}
            prefill={prefill}
            onClose={onClose}
            onAgain={() => setRun(r => r + 1)}
          />
        ) : null}
      </SafeAreaProvider>
    </Modal>
  );
}

function Flow({
  prefill,
  onClose,
  onAgain,
}: {
  prefill: AddPaymentPrefill;
  onClose: () => void;
  onAgain: () => void;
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
  const [saved, setSaved] = useState<{ offline: boolean } | null>(null);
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
      if (k === 'backspace') {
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
    const r = await mutate(a =>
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
    );
    setSaving(false);
    if (r) {
      savedRef.current = true;
      // plain confirmation screen instead of closing straight away
      setSaved({ offline: !!r.pending_sync });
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

  const goTo = (s: Step) => {
    const i = steps.indexOf(s);
    if (i >= 0) {
      setStepIdx(i);
    }
  };
  const personName = person?.display_name ?? null;
  const purposeLabel = (p: Purpose) =>
    p === 'Loan' || p === 'Repayment'
      ? t(`add.purpose.${p}.${direction}`)
      : t(`add.purpose.${p}`);

  const titles: Record<Step, string> = {
    amount: t('add.title.amount'),
    direction: t('add.title.direction'),
    account: t(
      direction === 'out' ? 'add.title.accountOut' : 'add.title.accountIn',
    ),
    person: t(
      direction === 'out' ? 'add.title.personOut' : 'add.title.personIn',
    ),
    purpose: t('add.title.purpose'),
    when: t('add.title.when'),
    confirm: t('add.title.confirm'),
  };
  const hints: Record<Step, string> = {
    amount: t('add.hint.amount'),
    direction: t('add.hint.direction'),
    account: t('add.hint.account'),
    person: t('add.hint.person'),
    purpose: t('add.hint.purpose'),
    when: t('add.hint.when'),
    confirm: t('add.hint.confirm'),
  };

  /** "You paid ₹250 to Ramesh" — the whole payment in one sentence. */
  const sentence = (() => {
    const amount = formatPaise(paise);
    if (direction === 'out') {
      return personName
        ? t('add.sentence.outTo', { amount, name: personName })
        : t('add.sentence.out', { amount });
    }
    return personName
      ? t('add.sentence.inFrom', { amount, name: personName })
      : t('add.sentence.in', { amount });
  })();

  // Next button for each step
  const next_: Record<
    Step,
    { label?: string; glyph?: IconName; disabled?: boolean; testID?: string }
  > = {
    amount: { disabled: paise <= 0, testID: 'amount-continue' },
    direction: {},
    person: { disabled: !person },
    purpose: {},
    when: {},
    account: {},
    confirm: {
      label: t('add.save'),
      glyph: 'check',
      testID: 'save-payment',
    },
  };

  const guide = {
    key: 'add',
    autoOpen: true,
    title: t('add.guide.title'),
    steps: [
      { glyph: 'calculator', text: t('add.guide.1') },
      { glyph: 'user', text: t('add.guide.2') },
      { glyph: 'checkCircle', text: t('add.guide.3') },
    ],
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
        <View style={styles.flex}>
          {saved ? null : (
            <GuideTip
              guide={guide}
              about={t('add.guide.title')}
              style={styles.tipLeft}
            />
          )}
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={saved ? t('common.close') : t('add.cancelA11y')}
          style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
          testID="add-close"
        >
          <Icon name="close" size={14} color={colors.text} />
          <Text style={styles.closeText}>
            {saved ? t('common.close') : t('common.cancel')}
          </Text>
        </Pressable>
      </View>

      {saved ? (
        <ScrollView contentContainerStyle={styles.grow}>
          <SuccessPanel
            title={t('add.saved.title')}
            sentence={`${sentence}${
              dayOffset === 0 ? '' : ` · ${formatDayKey(dayKey, true)}`
            }`}
          >
            {saved.offline ? (
              <InfoNote tone="warning" text={t('add.saved.offline')} />
            ) : null}
            {drafts.length ? (
              <InfoNote text={t('media.uploadAfterSave')} />
            ) : null}
            <BigActionButton
              label={t('common.done')}
              glyph="checkCircle"
              onPress={onClose}
              testID="add-done"
            />
            <BigActionButton
              label={t('add.saved.another')}
              glyph="plus"
              variant="secondary"
              onPress={onAgain}
              style={styles.mtS}
              testID="add-another"
            />
          </SuccessPanel>
        </ScrollView>
      ) : (
        <>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.grow}
            keyboardShouldPersistTaps="handled"
          >
            <StepHeader
              step={stepIdx + 1}
              total={steps.length}
              title={titles[step]}
              subtitle={hints[step]}
            />

            {step === 'amount' ? (
              <View style={styles.flex}>
                <View style={styles.amountBox}>
                  <Text
                    style={styles.amountBig}
                    accessibilityLabel={t('add.amountA11y', {
                      amount: formatPaise(paise),
                    })}
                    accessibilityLiveRegion="polite"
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
                    <Text style={[type.body, { color: colors.textMuted }]}>
                      {t(
                        prefill.direction === 'in'
                          ? 'add.fromName'
                          : 'add.toName',
                        { name: prefill.person_name },
                      )}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.keypad}>
                  {[
                    '1',
                    '2',
                    '3',
                    '4',
                    '5',
                    '6',
                    '7',
                    '8',
                    '9',
                    '.',
                    '0',
                    'backspace',
                  ].map(k => (
                    <Pressable
                      key={k}
                      onPress={() => press(k)}
                      accessibilityRole="button"
                      accessibilityLabel={
                        k === 'backspace'
                          ? t('add.erase')
                          : k === '.'
                          ? t('add.decimal')
                          : k
                      }
                      style={({ pressed }) => [
                        styles.key,
                        pressed && styles.keyPressed,
                      ]}
                    >
                      <View style={styles.keyFace}>
                        {k === 'backspace' ? (
                          <Icon
                            name="backspace"
                            size={28}
                            color={colors.textMuted}
                          />
                        ) : (
                          <Text style={styles.keyText}>{k}</Text>
                        )}
                      </View>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {step === 'direction' ? (
              <View>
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
                        size={24}
                        color={d === 'out' ? colors.moneyOut : colors.moneyIn}
                      />
                    </View>
                    <View style={styles.flex}>
                      <Text style={[type.heading, { color: colors.text }]}>
                        {d === 'out' ? t('add.sent') : t('add.received')}
                      </Text>
                      <Text style={[type.body, { color: colors.textMuted }]}>
                        {d === 'out' ? t('add.sentSub') : t('add.receivedSub')}
                      </Text>
                    </View>
                    {direction === d ? (
                      <Icon name="check" size={18} color={colors.gold} />
                    ) : null}
                  </Card>
                ))}
              </View>
            ) : null}

            {step === 'person' ? (
              <View>
                {person ? (
                  <Card variant="gold" style={styles.personCard}>
                    <Avatar name={person.display_name} size={52} />
                    <View style={[styles.flex, styles.ml]}>
                      <Text style={[type.heading, { color: colors.text }]}>
                        {person.display_name}
                      </Text>
                      <Text style={[type.body, { color: colors.textMuted }]}>
                        {person.id
                          ? t('add.existingPerson')
                          : t('add.newPerson')}
                      </Text>
                    </View>
                  </Card>
                ) : null}
                <BigActionButton
                  label={person ? t('add.chooseElse') : t('add.searchPerson')}
                  icon="search"
                  variant={person ? 'secondary' : 'primary'}
                  onPress={() => setPersonSheet(true)}
                  testID="add-person-search"
                />
                <BigActionButton
                  label={t('add.noPerson')}
                  glyph="store"
                  variant="secondary"
                  onPress={() => {
                    setPerson(null);
                    next();
                  }}
                  style={styles.mtS}
                  testID="add-person-none"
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
              <View>
                <View style={styles.chipWrap}>
                  {PURPOSES.map(p => (
                    <Chip
                      key={p}
                      icon={PURPOSE_GLYPH[p]}
                      label={purposeLabel(p)}
                      accessibilityLabel={purposeLabel(p)}
                      selected={purpose === p}
                      onPress={() => setPurpose(purpose === p ? null : p)}
                    />
                  ))}
                </View>
                {purpose ? (
                  <InfoNote
                    tone={
                      purpose === 'Loan' || purpose === 'Repayment'
                        ? 'gold'
                        : 'muted'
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
                  testID="add-note"
                />
                <MoreOptions
                  label={t('add.more.media')}
                  initiallyOpen={drafts.length > 0}
                  testID="add-more-media"
                >
                  <BigActionButton
                    label={t('media.receipt.add')}
                    glyph="camera"
                    variant="secondary"
                    disabled={reading}
                    loading={reading}
                    onPress={() => setMediaSheet('receipt')}
                    testID="add-flow-receipt"
                  />
                  <BigActionButton
                    label={t('media.voice.add')}
                    glyph="mic"
                    variant="secondary"
                    onPress={() => setMediaSheet('voice')}
                    style={styles.mtS}
                    testID="add-flow-voice"
                  />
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
                              icon="play"
                              label={formatDuration(d.durationMs)}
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
                      <Text style={[type.caption, { color: colors.textMuted }]}>
                        {t('media.uploadAfterSave')}
                      </Text>
                    </View>
                  ) : null}
                </MoreOptions>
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
              </View>
            ) : null}

            {step === 'when' ? (
              <View>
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
                <MoreOptions
                  label={t('add.more.pending')}
                  initiallyOpen={status === 'pending'}
                  testID="add-more-pending"
                >
                  <SegmentedControl
                    options={[
                      { value: 'success', label: `✓ ${t('add.completed')}` },
                      { value: 'pending', label: t('add.pending') },
                    ]}
                    value={status === 'pending' ? 'pending' : 'success'}
                    onChange={v => setStatus(v as TxnStatus)}
                    accessibilityLabel={t('add.statusA11y')}
                  />
                  <Text
                    style={[
                      type.body,
                      styles.help,
                      { color: colors.textMuted },
                    ]}
                  >
                    {t('add.pendingNote')}
                  </Text>
                </MoreOptions>
              </View>
            ) : null}

            {step === 'account' ? (
              <View>
                {(accounts.data ?? []).map(a => (
                  <ListRow
                    key={a.id}
                    title={a.label}
                    subtitle={[t(`add.acct.${a.type}`), a.masked_number]
                      .filter(Boolean)
                      .join(' · ')}
                    right={
                      account?.id === a.id ? (
                        <Icon name="check" size={18} color={colors.gold} />
                      ) : undefined
                    }
                    accessibilityLabel={`${a.label}${
                      account?.id === a.id ? `, ${t('onb.selected')}` : ''
                    }`}
                    onPress={() => {
                      setAccount(a);
                      next();
                    }}
                  />
                ))}
                {accounts.error ? (
                  <InfoNote tone="warning" text={t('add.accountsError')} />
                ) : null}
                <BigActionButton
                  label={t('add.skipNotSure')}
                  glyph="help"
                  variant="secondary"
                  onPress={() => {
                    setAccount(null);
                    next();
                  }}
                  style={styles.mtL}
                  testID="add-account-skip"
                />
              </View>
            ) : null}

            {step === 'confirm' ? (
              <View>
                <Card variant="gold" style={styles.confirmHero}>
                  <AmountText
                    paise={paise}
                    direction={direction}
                    size="hero"
                    alwaysVisible
                  />
                  <Text
                    style={[type.lead, styles.center, { color: colors.text }]}
                  >
                    {sentence}
                  </Text>
                </Card>
                <Text
                  style={[
                    type.body,
                    styles.tapToChange,
                    { color: colors.textMuted },
                  ]}
                >
                  {t('add.tapToChange')}
                </Text>
                <Card padded={false} style={styles.listCard}>
                  <ListRow
                    icon={purpose ? PURPOSE_GLYPH[purpose] : undefined}
                    title={
                      purpose
                        ? purposeLabel(purpose)
                        : t(`add.kind.${mapping.kind}`)
                    }
                    subtitle={`${t('add.kv.purpose')} · ${t(
                      `add.kind.${mapping.kind}`,
                    )}${mapping.category ? ` · ${mapping.category}` : ''}`}
                    chevron
                    onPress={() => goTo('purpose')}
                  />
                  <ListRow
                    title={note.trim() || t('add.notSet')}
                    subtitle={t('add.kv.note')}
                    chevron
                    onPress={() => goTo('purpose')}
                  />
                  <ListRow
                    title={formatDayKey(dayKey, true)}
                    subtitle={`${t('add.kv.date')} · ${
                      status === 'success'
                        ? t('add.completed')
                        : t('add.pending')
                    }`}
                    chevron
                    onPress={() => goTo('when')}
                  />
                  <ListRow
                    title={account?.label ?? t('add.notSet')}
                    subtitle={t(
                      direction === 'out'
                        ? 'add.kv.accountOut'
                        : 'add.kv.accountIn',
                    )}
                    chevron
                    onPress={() => goTo('account')}
                    divider={false}
                  />
                </Card>
              </View>
            ) : null}
          </ScrollView>

          <StepButtons
            onBack={stepIdx > 0 ? back : undefined}
            onNext={step === 'confirm' ? save : next}
            nextLabel={next_[step].label}
            nextGlyph={next_[step].glyph}
            nextDisabled={next_[step].disabled}
            nextLoading={step === 'confirm' && saving}
            nextTestID={next_[step].testID}
          />
        </>
      )}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg, paddingHorizontal: spacing.xl },
    flex: { flex: 1 },
    tipLeft: { marginLeft: 0, alignSelf: 'flex-start' },
    grow: { flexGrow: 1 },
    center: { textAlign: 'center', marginTop: spacing.sm },
    draftWrap: { marginTop: spacing.md },
    draftItem: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.xs,
    },
    top: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
      minHeight: MIN_TOUCH,
    },
    closeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: MIN_TOUCH - 8,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.borderStrong,
      marginTop: spacing.sm,
    },
    closeText: {
      ...type.bodyStrong,
      color: c.text,
      marginLeft: spacing.xs,
    },
    pressed: { opacity: 0.7 },
    amountBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.lg,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: c.hairlineGold,
      backgroundColor: c.surface,
      marginBottom: spacing.lg,
    },
    amountBig: {
      fontFamily: type.serif,
      fontSize: 56,
      color: c.text,
      fontVariant: ['tabular-nums'],
    },
    keypad: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    key: {
      width: '33.33%',
      minHeight: 68,
      padding: 3,
    },
    keyFace: {
      flex: 1,
      minHeight: 62,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radii.md,
      backgroundColor: c.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borderStrong,
    },
    keyPressed: { opacity: 0.6 },
    keyText: { fontFamily: type.serif, fontSize: 30, color: c.text },
    dirCard: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.md,
      paddingVertical: spacing.xxl,
    },
    dirIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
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
    mtS: { marginTop: spacing.sm },
    mtL: { marginTop: spacing.xl },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginBottom: spacing.md,
    },
    help: { marginTop: spacing.sm },
    confirmHero: { alignItems: 'center', marginBottom: spacing.md },
    tapToChange: { marginBottom: spacing.sm },
    listCard: { paddingHorizontal: spacing.lg },
  });
