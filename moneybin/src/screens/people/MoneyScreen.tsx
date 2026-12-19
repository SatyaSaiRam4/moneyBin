import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  PAY_CATEGORIES,
  RECEIVE_CATEGORIES,
  type MoneyListItem,
  type MoneyPay,
  type MoneyReceive,
  type ObligationCategory,
} from '../../api/peopleTypes';
import {
  InfoTip,
  Badge,
  BigActionButton,
  Card,
  Chip,
  PlainEmptyState,
  QueryView,
  Screen,
  SegmentedControl,
  Sheet,
  TextField,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useT } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { useMoneyText } from '../insights/widgets';

type Tab = 'receive' | 'pay' | 'regular';

export function MoneyScreen({ params }: ScreenProps<'Money'>) {
  const t = useT();
  const { colors } = useTheme();
  const [tab, setTab] = useState<Tab>(params?.tab ?? 'receive');
  return (
    <Screen
      back
      title={t('mn.title')}
      subtitle={t('mn.sub')}
      guide={{
        key: 'money2',
        steps: [
          { glyph: '📥', text: t('mn.guide.1') },
          { glyph: '📤', text: t('mn.guide.2') },
          { glyph: '🤝', text: t('mn.guide.3') },
        ],
      }}
    >
      <SegmentedControl<Tab>
        accessibilityLabel={t('mn.a11y')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'receive', label: t('mn.tab.receive') },
          { value: 'pay', label: t('mn.tab.pay') },
          { value: 'regular', label: t('mn.tab.regular') },
        ]}
      />
      {tab !== 'regular' ? (
        <View style={styles.tipRow}>
          <Text style={[type.bodyStrong, { color: colors.text }]}>
            {t(tab === 'receive' ? 'mn.tab.receive' : 'mn.tab.pay')}
          </Text>
          <InfoTip
            tipKeys={[tab === 'receive' ? 'tip.toReceive' : 'tip.toPay']}
            about={t(tab === 'receive' ? 'mn.tab.receive' : 'mn.tab.pay')}
          />
        </View>
      ) : null}
      {tab === 'regular' ? <RegularTab /> : <MoneyTab key={tab} side={tab} />}
    </Screen>
  );
}

function MoneyTab({ side }: { side: 'receive' | 'pay' }) {
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  const [completed, setCompleted] = useState(false);
  const [adding, setAdding] = useState(false);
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

  return (
    <View testID={`money-${side}`}>
      <QueryView query={list}>
        {d => (
          <>
            <Card variant="gold" style={styles.mt}>
              <Text style={[type.title, { color: colors.text }]}>
                {t(side === 'receive' ? 'mn.recv.total' : 'mn.pay.total', {
                  amount: money(d.total_outstanding_paise),
                })}
              </Text>
              {d.overdue_paise > 0 ? (
                <Text style={[type.bodyStrong, { color: colors.moneyOut }]}>
                  {t('mn.late', { amount: money(d.overdue_paise) })}
                </Text>
              ) : null}
            </Card>

            {mine.map(s => (
              <Card key={s.id} style={styles.mt}>
                <Text style={[type.bodyStrong, { color: colors.text }]}>
                  {t('mn.suggest.title')}
                </Text>
                <Text style={[type.body, { color: colors.text }]}>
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
                <BigActionButton
                  glyph="✅"
                  label={t('mn.suggest.yes')}
                  onPress={async () => {
                    if (await mutate(api => api.confirmRepayment(s.id))) {
                      show({ message: t('mn.confirmed') });
                    }
                  }}
                  style={styles.mtSm}
                  testID={`suggest-yes-${s.id}`}
                />
                <BigActionButton
                  glyph="🚫"
                  label={t('mn.suggest.no')}
                  variant="secondary"
                  onPress={async () => {
                    if (await mutate(api => api.rejectRepayment(s.id))) {
                      show({ message: t('mn.rejected') });
                    }
                  }}
                  style={styles.mtSm}
                  testID={`suggest-no-${s.id}`}
                />
              </Card>
            ))}

            {d.items.length === 0 ? (
              <PlainEmptyState
                glyph={side === 'receive' ? '📥' : '📤'}
                title={t(side === 'receive' ? 'mn.recv.empty.title' : 'mn.pay.empty.title')}
                body={t(side === 'receive' ? 'mn.recv.empty.body' : 'mn.pay.empty.body')}
              />
            ) : (
              d.items.map(i => (
                <MoneyRow key={i.id} item={i} side={side} onPress={() => setOpen(i)} />
              ))
            )}

            {'refunds' in d && d.refunds.length ? (
              <>
                <Text style={[type.bodyStrong, styles.mt, { color: colors.text }]}>
                  {t('mn.refunds')}
                </Text>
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
      <BigActionButton
        glyph="➕"
        label={t(side === 'receive' ? 'mn.recv.add' : 'mn.pay.add')}
        onPress={() => setAdding(true)}
        style={styles.mt}
        testID={`money-add-${side}`}
      />
      <BigActionButton
        glyph={completed ? '🙈' : '✔️'}
        label={t(completed ? 'mn.hideCompleted' : 'mn.showCompleted')}
        variant="secondary"
        onPress={() => setCompleted(!completed)}
        style={styles.mtSm}
        testID="money-toggle-completed"
      />
      <AddMoneySheet side={side} visible={adding} onClose={() => setAdding(false)} />
      <DetailSheet item={open} onClose={() => setOpen(null)} />
    </View>
  );
}

function MoneyRow({
  item,
  side,
  onPress,
}: {
  item: MoneyListItem;
  side: 'receive' | 'pay';
  onPress: () => void;
}) {
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  return (
    <Card style={styles.mt} onPress={onPress} accessibilityLabel={item.person_name}>
      <View style={styles.row}>
        <Text style={[type.bodyStrong, styles.flex, { color: colors.text }]} numberOfLines={2}>
          {item.person_name}
        </Text>
        <Badge
          label={t(`mn.status.${item.status}` as StringKey)}
          tone={item.status === 'overdue' ? 'out' : item.status === 'completed' ? 'in' : 'neutral'}
        />
      </View>
      <Text style={[type.body, { color: colors.text }]}>
        {t('mn.item.left', {
          left: money(item.remaining_paise),
          total: money(item.principal_paise),
        })}
      </Text>
      {item.received_paise > 0 ? (
        <Text style={[type.small, { color: colors.textMuted }]}>
          {t(side === 'receive' ? 'mn.item.received' : 'mn.item.paid', {
            amount: money(item.received_paise),
          })}
        </Text>
      ) : null}
      {item.category ? (
        <Text style={[type.small, { color: colors.textMuted }]}>
          {t(`cat.${item.category}` as StringKey)}
        </Text>
      ) : null}
      {item.reason ? (
        <Text style={[type.small, { color: colors.textMuted }]}>
          {t('mn.item.reason', { reason: item.reason })}
        </Text>
      ) : null}
      {item.expected_date ? (
        <Text style={[type.small, { color: colors.textMuted }]}>
          {t('mn.item.due', { date: item.expected_date })}
        </Text>
      ) : null}
    </Card>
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
                  glyph="↩️"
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
            glyph="✕"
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

function AddMoneySheet({
  side,
  visible,
  onClose,
}: {
  side: 'receive' | 'pay';
  visible: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const mutate = useMutate();
  const { show } = useToast();
  const people = useQuery(api => api.listPersons(), []);
  const [personId, setPersonId] = useState<string | null>(null);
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
      setPersonId(null);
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
        glyph="✅"
        label={t('mn.add.save')}
        onPress={save}
        style={styles.mt}
        testID="money-save"
      />
    </Sheet>
  );
}

function RegularTab() {
  const t = useT();
  const nav = useNav();
  const money = useMoneyText();
  const { colors } = useTheme();
  const pay = useQuery(api => api.getMoneyToPay({ status: 'active' }), []);
  return (
    <View testID="money-regular">
      <Text style={[type.lead, styles.mt, { color: colors.textMuted }]}>{t('mn.reg.sub')}</Text>
      <QueryView query={pay}>
        {d => (
          <Card variant="gold" style={styles.mt}>
            <Text style={[type.bodyStrong, { color: colors.text }]}>
              {t('mn.reg.dueSoon', { amount: money(d.regular_due_soon_paise) })}
            </Text>
            {d.regular_due_soon.length === 0 ? (
              <Text style={[type.body, { color: colors.textMuted }]}>{t('mn.reg.none')}</Text>
            ) : (
              d.regular_due_soon.map(r => (
                <Text key={r.id} style={[type.body, { color: colors.text }]}>
                  {t('mn.reg.item', {
                    name: r.name,
                    amount: money(r.amount_paise),
                    date: r.next_due,
                  })}
                </Text>
              ))
            )}
          </Card>
        )}
      </QueryView>
      <BigActionButton
        glyph="🧾"
        label={t('mn.reg.bills')}
        hint={t('mn.reg.billsHint')}
        onPress={() => nav.push('Recurring')}
        style={styles.mt}
        testID="regular-bills"
      />
      <BigActionButton
        glyph="🔁"
        label={t('mn.reg.subs')}
        hint={t('mn.reg.subsHint')}
        variant="secondary"
        onPress={() => nav.push('Subscriptions')}
        style={styles.mtSm}
        testID="regular-subs"
      />
      <BigActionButton
        glyph="📅"
        label={t('mn.reg.dues')}
        hint={t('mn.reg.duesHint')}
        variant="secondary"
        onPress={() => nav.push('UpcomingDues')}
        style={styles.mtSm}
        testID="regular-dues"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mt: { marginTop: spacing.lg },
  tipRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md },
  mtSm: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.sm },
  err: { color: '#c33', marginTop: spacing.sm },
});
