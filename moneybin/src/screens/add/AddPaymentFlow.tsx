import React, { useMemo, useState } from 'react';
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
import { KIND_LABELS } from '../../utils/labels';
import { formatPaise } from '../../utils/money';
import { useAccounts, useCategories } from '../shared/hooks';
import { PersonPickerSheet, type PersonChoice } from '../shared/Pickers';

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
      api =>
        api.createTransaction({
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
        success: `${direction === 'out' ? 'Sent' : 'Received'} ${formatPaise(
          paise,
        )} saved`,
      },
    );
    setSaving(false);
    if (r) {
      onClose();
    }
  };

  const titles: Record<Step, string> = {
    amount: 'How much?',
    direction: 'Money in or out?',
    account: 'Which account?',
    person: direction === 'out' ? 'Who did you pay?' : 'Who paid you?',
    purpose: 'What was it for?',
    status: 'Has it gone through?',
    confirm: 'Confirm',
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
          accessibilityLabel={stepIdx === 0 ? 'Close' : 'Back'}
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
          accessibilityLabel={`Step ${stepIdx + 1} of ${steps.length}`}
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
          accessibilityLabel="Cancel"
          style={styles.iconBtn}
        >
          <Text style={[type.small, { color: colors.textMuted }]}>Cancel</Text>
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
              accessibilityLabel={`Amount ${formatPaise(paise)}`}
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
                {prefill.direction === 'in' ? 'from' : 'to'}{' '}
                {prefill.person_name}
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
                    k === '⌫' ? 'Delete' : k === '.' ? 'Decimal point' : k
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
            label="Continue"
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
                d === 'out' ? 'Sent, money out' : 'Received, money in'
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
                  {d === 'out' ? 'Sent' : 'Received'}
                </Text>
                <Text style={[type.small, { color: colors.textMuted }]}>
                  {d === 'out'
                    ? 'Money went out of your account'
                    : 'Money came into your account'}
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
              subtitle={[a.type.replace('_', ' '), a.masked_number]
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
            <InfoNote
              tone="warning"
              text="Couldn't load accounts — you can skip this."
            />
          ) : null}
          <Button
            label="Skip — not sure"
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
                  {person.id
                    ? 'Existing person'
                    : 'Will be added as a new person'}
                </Text>
              </View>
            </Card>
          ) : null}
          <Button
            label={person ? 'Choose someone else' : 'Search or add a person'}
            variant="outline"
            icon="search"
            onPress={() => setPersonSheet(true)}
          />
          <Button
            label="No person — a shop or bill"
            variant="ghost"
            onPress={() => {
              setPerson(null);
              next();
            }}
            style={styles.mt}
          />
          <View style={styles.flex} />
          <Button label="Continue" onPress={next} disabled={!person} />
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
                label={p}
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
                    ? `Recorded as ${KIND_LABELS.loan_given}: ${
                        person?.display_name ?? 'they'
                      } will owe you this amount.`
                    : `Recorded as ${KIND_LABELS.loan_taken}: you will owe ${
                        person?.display_name ?? 'them'
                      } this amount.`
                  : purpose === 'Repayment'
                  ? 'Reduces the oldest open loan with this person first.'
                  : purpose === 'Gift'
                  ? 'Gifts are never counted as money owed.'
                  : `Recorded as ${KIND_LABELS[mapping.kind]}${
                      mapping.category ? ` · ${mapping.category}` : ''
                    }.`
              }
            />
          ) : null}
          <TextField
            label="Note (optional)"
            value={note}
            onChangeText={setNote}
            placeholder="e.g. Dinner at Paradise"
            multiline
          />
          <Button label="Continue" onPress={next} />
        </ScrollView>
      ) : null}

      {step === 'status' ? (
        <View style={styles.flex}>
          <SegmentedControl
            options={[
              { value: 'success', label: '✓ Completed' },
              { value: 'pending', label: '◷ Pending' },
            ]}
            value={status === 'pending' ? 'pending' : 'success'}
            onChange={v => setStatus(v as TxnStatus)}
            accessibilityLabel="Payment status"
          />
          <Text style={[type.small, styles.help, { color: colors.textMuted }]}>
            Pending payments are shown but not counted until confirmed.
          </Text>
          <Text style={[type.label, styles.mtL, { color: colors.textMuted }]}>
            When
          </Text>
          <View style={styles.chipWrap}>
            {[0, 1, 2, 3].map(o => (
              <Chip
                key={o}
                label={
                  o === 0
                    ? 'Today'
                    : o === 1
                    ? 'Yesterday'
                    : formatDayKey(addDaysToKey(today, -o))
                }
                selected={dayOffset === o}
                onPress={() => setDayOffset(o)}
              />
            ))}
          </View>
          <View style={styles.flex} />
          <Button label="Review" onPress={next} />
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
              {direction === 'out' ? 'Sent' : 'Received'}
              {person
                ? ` ${direction === 'out' ? 'to' : 'from'} ${
                    person.display_name
                  }`
                : ''}
            </Text>
          </Card>
          <KeyValue label="Kind" value={KIND_LABELS[mapping.kind]} />
          <KeyValue label="Category" value={mapping.category ?? '—'} />
          <KeyValue label="Note" value={note.trim() || '—'} />
          <KeyValue label="Account" value={account?.label ?? 'Not set'} />
          <KeyValue
            label="Status"
            value={status === 'success' ? 'Completed' : 'Pending'}
          />
          <KeyValue label="Date" value={formatDayKey(dayKey, true)} />
          <Button
            label="Save payment"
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
