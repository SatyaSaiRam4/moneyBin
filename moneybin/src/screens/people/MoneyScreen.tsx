import { BRAND } from '../../theme/brand';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  PAY_CATEGORIES,
  RECEIVE_CATEGORIES,
  type MoneyListItem,
  type MoneyPay,
  type MoneyReceive,
  type ObligationCategory,
} from '../../api/peopleTypes';
import {
  Avatar,
  Badge,
  BigActionButton,
  Card,
  Chip,
  Icon,
  ListRow,
  PrimaryButton,
  QueryView,
  Row,
  Screen,
  Section,
  SectionHeader,
  SegmentedControl,
  Sheet,
  TextButton,
  TextField,
} from '../../components';
import { RegularPaymentsScreen } from './RegularPaymentsScreen';
import { DueInfoLine, dueFromKey } from './DuesExplainer';
import { formatDate } from '../../utils/date';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useT } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { useMoneyText } from '../insights/widgets';

type Tab = 'receive' | 'pay';

export function MoneyScreen({ params }: ScreenProps<'Money'>) {
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  const [tab, setTab] = useState<Tab>(
    params?.tab === 'pay' ? 'pay' : 'receive',
  );
  const [adding, setAdding] = useState(!!params?.add);
  const recv = useQuery(api => api.getMoneyToReceive({ status: 'active' }), []);
  const give = useQuery(api => api.getMoneyToPay({ status: 'active' }), []);
  if (params?.tab === 'regular') {
    return <RegularPaymentsScreen />;
  }
  return (
    <Screen
      back
      title={t('mn.title')}
      right={
        <Pressable
          onPress={() => setAdding(true)}
          accessibilityRole="button"
          accessibilityLabel={t('v6s.due.add')}
          style={[styles.headAdd, { backgroundColor: colors.accent }]}
          testID={`money-add-${tab}`}
        >
          <Icon name="plus" size={16} color={colors.onAccent} />
          <Text style={[styles.headAddText, { color: colors.onAccent }]}>{t('v6s.due.add')}</Text>
        </Pressable>
      }
    >
      {/* ONE control: the two totals ARE the tabs (no separate summary chips above). */}
      <SegmentedControl<Tab>
        accessibilityLabel={t('pl.dues.tabsA11y')}
        value={tab}
        onChange={setTab}
        testID="dues-tabs"
        testIDPrefix="dues-tab"
        options={[
          {
            value: 'receive',
            label: t('pl.filter.get'),
            sub: money(recv.data?.total_outstanding_paise ?? 0),
            tone: 'in',
          },
          {
            value: 'pay',
            label: t('pl.filter.give'),
            sub: money(give.data?.total_outstanding_paise ?? 0),
            tone: 'out',
          },
        ]}
      />
      <DueInfoLine />
      <MoneyTab key={tab} side={tab} onAdd={() => setAdding(true)} />
      <AddMoneySheet side={tab} visible={adding} onClose={() => setAdding(false)} />
    </Screen>
  );
}

function MoneyTab({ side, onAdd }: { side: 'receive' | 'pay'; onAdd: () => void }) {
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  const [completed, setCompleted] = useState(false);
  const [open, setOpen] = useState<MoneyListItem | null>(null);
  const status = completed ? 'all' : 'active';
  const list = useQuery<MoneyReceive | MoneyPay>(
    api =>
      side === 'receive'
        ? api.getMoneyToReceive({ status })
        : api.getMoneyToPay({ status }),
    [side, status],
  );
  const suggestions = useQuery(api => api.listRepaymentSuggestions(), []);
  const mutate = useMutate();
  const { show } = useToast();
  const wanted = side === 'receive' ? 'in' : 'out';
  const mine = (suggestions.data ?? []).filter(
    s => s.transaction?.direction === wanted,
  );

  const nav = useNav();
  return (
    <View testID={`money-${side}`}>
      {side === 'pay' ? (
        <Section style={styles.mt}>
          <Row
            compact
            icon="calendar"
            tone="warn"
            title={t('mn.reg.open')}
            onPress={() => nav.push('Regular')}
            testID="money-regular"
          />
        </Section>
      ) : null}
      <QueryView query={list}>
        {d => (
          <>
            {mine.map(s => (
              <Card key={s.id} style={styles.mt}>
                <Text style={[type.bodyStrong, { color: colors.text }]}>
                  {t('mn.suggest.title')}
                </Text>
                <Text style={[type.small, { color: colors.textMuted }]}>
                  {t(
                    side === 'receive'
                      ? 'notif.possible_repayment.body.in'
                      : 'notif.possible_repayment.body.out',
                    {
                      who: s.person_name ?? t('nc.someone'),
                      amount: money(s.amount_paise),
                      owed: money(s.obligation?.outstanding_paise ?? 0),
                    },
                  )}
                </Text>
                <View style={[styles.row, styles.mtSm]}>
                  <PrimaryButton
                    label={t('mn.suggest.yes')}
                    onPress={async () => {
                      if (await mutate(api => api.confirmRepayment(s.id))) {
                        show({ message: t('mn.confirmed') });
                      }
                    }}
                    style={styles.flex}
                    testID={`suggest-yes-${s.id}`}
                  />
                  <View style={styles.gap} />
                  <PrimaryButton
                    label={t('mn.suggest.no')}
                    variant="soft"
                    onPress={async () => {
                      if (await mutate(api => api.rejectRepayment(s.id))) {
                        show({ message: t('mn.rejected') });
                      }
                    }}
                    style={styles.flex}
                    testID={`suggest-no-${s.id}`}
                  />
                </View>
              </Card>
            ))}

            <View testID="dues-list">
            <Card padded={false} style={[styles.mt, styles.listCard]}>
              {d.items.map((i, idx) => (
                <MoneyRow
                  key={i.id}
                  item={i}
                  side={side}
                  divider={idx < d.items.length - 1}
                  onPress={() => setOpen(i)}
                />
              ))}
              {d.items.length === 0 ? (
                // Empty: one compact row (icon + one line); tapping it adds a due. With rows,
                // the header "+ Add due" is the only add button (no duplicate at the list end).
                <Pressable
                  onPress={onAdd}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('dd.empty')}. ${t('v6s.due.add')}`}
                  style={styles.addRow}
                  testID="dues-empty"
                >
                  <Icon name="plus" size={16} color={colors.accent} />
                  <Text style={[type.caption, styles.emptyText, { color: colors.textMuted }]}>
                    {t('dd.empty')}
                  </Text>
                </Pressable>
              ) : null}
            </Card>
            </View>

            {'refunds' in d && d.refunds.length ? (
              <>
                <SectionHeader title={t('mn.refunds')} />
                {d.refunds.map(r => (
                  <Text key={r.id} style={[type.body, { color: colors.text }]}>
                    {t('mn.refund.line', {
                      amount: money(r.expected_paise),
                      merchant: r.merchant ?? t('mn.refund.unknown'),
                    })}
                  </Text>
                ))}
              </>
            ) : null}
          </>
        )}
      </QueryView>
      <TextButton
        label={t(completed ? 'mn.hideCompleted' : 'mn.showCompleted')}
        onPress={() => setCompleted(!completed)}
        style={styles.mtSm}
        testID="money-toggle-completed"
      />
      <DetailSheet item={open} onClose={() => setOpen(null)} />
    </View>
  );
}

function MoneyRow({
  item,
  side,
  divider,
  onPress,
}: {
  item: MoneyListItem;
  side: 'receive' | 'pay';
  divider: boolean;
  onPress: () => void;
}) {
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  const bits = [
    t(dueFromKey(item)),
    item.expected_date ? t('dd.due', { d: formatDate(item.expected_date) }) : null,
    item.reason,
    item.received_paise > 0
      ? t(side === 'receive' ? 'mn.item.received' : 'mn.item.paid', {
          amount: money(item.received_paise),
        })
      : null,
  ].filter(Boolean);
  return (
    <ListRow
      title={item.person_name}
      subtitle={bits.join(' · ')}
      left={<Avatar name={item.person_name} size={36} />}
      right={
        <View style={styles.rowRight}>
          <Text
            style={[
              type.bodyStrong,
              { color: side === 'receive' ? colors.moneyIn : colors.moneyOut },
            ]}
          >
            {money(item.remaining_paise)}
          </Text>
          {item.status === 'overdue' ? (
            <Badge label={t('mn.status.overdue')} tone="out" />
          ) : item.status !== 'open' ? (
            <Badge
              label={t(`mn.status.${item.status}` as StringKey)}
              tone={item.status === 'completed' ? 'in' : 'neutral'}
            />
          ) : null}
        </View>
      }
      divider={divider}
      onPress={onPress}
      accessibilityLabel={`${item.person_name}, ${money(item.remaining_paise)}`}
    />
  );
}

function DetailSheet({
  item,
  onClose,
}: {
  item: MoneyListItem | null;
  onClose: () => void;
}) {
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  const mutate = useMutate();
  const { show } = useToast();
  const hist = useQuery(
    api => (item ? api.getObligationRepayments(item.id) : Promise.resolve(null)),
    [item?.id],
  );
  return (
    <Sheet visible={!!item} onClose={onClose} title={item?.person_name} tall>
      {item ? (
        <>
          <Text style={[type.body, { color: colors.text }]}>
            {t('mn.detail.remaining', { amount: money(item.remaining_paise) })}
          </Text>
          <Text style={[type.bodyStrong, styles.mt, { color: colors.text }]}>
            {t('mn.detail.history')}
          </Text>
          {hist.data && hist.data.items.length === 0 ? (
            <Text style={[type.body, { color: colors.textMuted }]}>{t('mn.detail.none')}</Text>
          ) : null}
          {(hist.data?.items ?? []).map(h => (
            <View key={h.allocation_id} style={styles.mtSm}>
              <Text style={[type.body, { color: colors.text }]}>
                {t('pf.repayLine', {
                  amount: money(h.amount_paise),
                  date: h.occurred_at.slice(0, 10),
                })}
              </Text>
              {h.match_id ? (
                <BigActionButton
                  glyph="undo"
                  variant="secondary"
                  label={t('mn.detail.undo')}
                  onPress={async () => {
                    if (await mutate(api => api.undoRepayment(h.match_id!))) {
                      show({ message: t('mn.detail.undone') });
                      hist.refetch();
                    }
                  }}
                  style={styles.mtSm}
                  testID={`undo-${h.match_id}`}
                />
              ) : null}
            </View>
          ))}
          <BigActionButton
            glyph="close"
            label={t('mn.detail.close')}
            variant="secondary"
            onPress={onClose}
            style={styles.mt}
          />
        </>
      ) : null}
    </Sheet>
  );
}

export function AddMoneySheet({
  side,
  visible,
  onClose,
  initialPersonId,
}: {
  side: 'receive' | 'pay';
  visible: boolean;
  onClose: () => void;
  /** Start with this person picked (the person page's "Add due"). */
  initialPersonId?: string;
}) {
  const t = useT();
  const mutate = useMutate();
  const { show } = useToast();
  const people = useQuery(api => api.listPersons(), []);
  const [personId, setPersonId] = useState<string | null>(
    initialPersonId ?? null,
  );
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [cat, setCat] = useState<ObligationCategory | null>(null);
  const [reason, setReason] = useState('');
  const [date, setDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const cats = side === 'receive' ? RECEIVE_CATEGORIES : PAY_CATEGORIES;

  const save = async () => {
    const rupees = Number(amount.replace(/,/g, ''));
    const paise = Math.round(rupees * 100);
    if (!personId && !name.trim()) {
      return setError(t('mn.add.needPerson'));
    }
    if (!Number.isFinite(paise) || paise <= 0) {
      return setError(t('mn.add.badAmount'));
    }
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      return setError(t('mn.add.badDate'));
    }
    let pid = personId;
    if (!pid) {
      const p = await mutate(api => api.createPerson({ display_name: name.trim() }));
      if (!p) {
        return;
      }
      pid = p.id;
    }
    const r = await mutate(api =>
      api.createMoneyItem({
        person_id: pid!,
        direction: side === 'receive' ? 'receivable' : 'payable',
        principal_paise: paise,
        category: cat,
        note: reason.trim() || null,
        due_date: date.trim() || null,
      }),
    );
    if (r) {
      show({ message: t('mn.add.saved') });
      setPersonId(initialPersonId ?? null);
      setName('');
      setAmount('');
      setCat(null);
      setReason('');
      setDate('');
      setError(null);
      onClose();
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      tall
      title={t(side === 'receive' ? 'mn.add.titleRecv' : 'mn.add.titlePay')}
    >
      <Text style={type.bodyStrong}>{t('mn.add.who')}</Text>
      <View style={styles.wrap}>
        {(people.data ?? []).slice(0, 30).map(p => (
          <Chip
            key={p.id}
            label={p.display_name}
            selected={personId === p.id}
            onPress={() => {
              setPersonId(personId === p.id ? null : p.id);
              setError(null);
            }}
          />
        ))}
      </View>
      <TextField
        label={t('mn.add.newName')}
        value={name}
        onChangeText={v => {
          setName(v);
          setPersonId(null);
        }}
        autoCapitalize="words"
      />
      <TextField
        label={t('mn.add.amount')}
        value={amount}
        onChangeText={setAmount}
        keyboardType="numeric"
      />
      <Text style={type.bodyStrong}>{t('mn.add.kind')}</Text>
      <View style={styles.wrap}>
        {cats.map(c => (
          <Chip
            key={c}
            label={t(`cat.${c}` as StringKey)}
            selected={cat === c}
            onPress={() => setCat(cat === c ? null : c)}
          />
        ))}
      </View>
      <TextField label={t('mn.add.reason')} value={reason} onChangeText={setReason} />
      <TextField label={t('mn.add.date')} value={date} onChangeText={setDate} />
      {error ? <Text style={styles.err}>{error}</Text> : null}
      <BigActionButton
        glyph="checkCircle"
        label={t('mn.add.save')}
        onPress={save}
        style={styles.mt}
        testID="money-save"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  gap: { width: spacing.sm },
  listCard: { paddingHorizontal: spacing.md },
  headAdd: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    height: 36,
    paddingHorizontal: spacing.md,
    borderRadius: 18,
  },
  headAddText: { ...type.button, fontSize: 14 },
  emptyText: { flexShrink: 1 },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    height: 44,
  },
  rowRight: { alignItems: 'flex-end', gap: spacing.xxs },
  sumText: { marginLeft: spacing.md },
  mt: { marginTop: spacing.md },
  tipRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md },
  mtSm: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.sm },
  err: { color: BRAND.danger, marginTop: spacing.sm },
});
