import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Category, Transaction, TxnStatus } from '../../api/types';
import {
  AmountText,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  InfoNote,
  KeyValue,
  ListRow,
  QueryView,
  Screen,
  SectionHeader,
  Sheet,
  StatusBadge,
  TextField,
  TxnRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { CategorySuggestionChip } from '../insights/widgets';
import type { ScreenProps } from '../../navigation/routes';
import { useData } from '../../state/DataContext';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { addDaysToKey, formatDateTime, istDayKey } from '../../utils/date';
import {
  APP_LABELS,
  KIND_LABELS,
  SOURCE_LABELS,
  STATUS_LABELS,
  txnTitle,
} from '../../utils/labels';
import {
  formatPaise,
  paiseToInput,
  parseRupeesToPaise,
} from '../../utils/money';
import { useCategories } from '../shared/hooks';
import {
  CategoryPickerSheet,
  KindPickerSheet,
  PersonPickerSheet,
} from '../shared/Pickers';
import { OptionSheet } from './TransactionsScreen';
import { AttachmentsSection } from '../attachments/AttachmentsSection';

type SheetName =
  | null
  | 'person'
  | 'category'
  | 'kind'
  | 'status'
  | 'split'
  | 'merge'
  | 'refund';

export function TransactionDetailScreen({
  params,
}: ScreenProps<'TransactionDetail'>) {
  const query = useQuery(api => api.getTransaction(params.id), [params.id]);
  return (
    <Screen
      back
      title={query.data ? txnTitle(query.data) : 'Payment'}
      eyebrow="Payment"
      tabBarSpace
    >
      <QueryView query={query}>{t => <Detail t={t} />}</QueryView>
    </Screen>
  );
}

function Detail({ t }: { t: Transaction }) {
  const nav = useNav();
  const api = useApi();
  const mutate = useMutate();
  const { colors } = useTheme();
  const { show } = useToast();
  const { hide, unhide, invalidate } = useData();
  const [sheet, setSheet] = useState<SheetName>(null);
  const [note, setNote] = useState(t.note ?? '');
  useEffect(() => setNote(t.note ?? ''), [t.note]);

  const patch = (
    p: Parameters<typeof api.updateTransaction>[1],
    msg = 'Saved',
  ) => mutate(a => a.updateTransaction(t.id, p), { success: msg });

  const onDelete = () => {
    hide(t.id);
    nav.pop();
    show({
      message: 'Payment deleted',
      actionLabel: 'Undo',
      onAction: () => unhide(t.id),
      onTimeout: () => {
        api
          .deleteTransaction(t.id)
          .then(() => invalidate())
          .catch(() => {
            unhide(t.id);
            show({ message: "Couldn't delete — restored", tone: 'error' });
          });
      },
    });
  };

  const estimated = t.status === 'pending' || t.needs_review;
  const name = t.person_name ?? t.counterparty_raw ?? 'Unknown';

  return (
    <>
      <Card variant="gold" style={styles.hero}>
        <Text style={[type.label, { color: colors.textMuted }]}>
          {t.direction === 'in' ? 'Received from' : 'Sent to'}
        </Text>
        <Text
          style={[
            type.heading,
            { color: colors.text, marginBottom: spacing.sm },
          ]}
        >
          {name}
        </Text>
        <AmountText
          paise={t.amount_paise}
          direction={t.direction}
          size="hero"
          strike={t.status === 'failed'}
        />
        <Text
          style={[
            type.small,
            { color: colors.textMuted, marginTop: spacing.xs },
          ]}
        >
          {t.direction === 'in' ? '↓ Received' : '↑ Sent'} ·{' '}
          {formatDateTime(t.occurred_at)} IST
        </Text>
        <View style={styles.badges}>
          <StatusBadge status={t.status} />
          <View style={styles.sp} />
          {estimated ? (
            <StatusBadge status={t.status} estimated />
          ) : (
            <Badge label="✓ Confirmed record" tone="in" />
          )}
          <View style={styles.sp} />
          <Badge label={KIND_LABELS[t.kind]} tone="gold" />
        </View>
        {t.status !== 'success' ? (
          <InfoNote
            tone="warning"
            text={`${
              STATUS_LABELS[t.status]
            } payments are not counted in totals, budgets or what people owe.`}
          />
        ) : null}
      </Card>

      {t.merged_into_id ? (
        <InfoNote
          tone="warning"
          text="This record was merged into another payment and is hidden from totals."
        />
      ) : null}

      <SectionHeader title="Details" />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title={t.person_name ?? 'Add person'}
          subtitle={
            t.person_name
              ? 'Person'
              : t.counterparty_raw
              ? `Payee shows as "${t.counterparty_raw}"`
              : 'Who was this with?'
          }
          left={
            <Avatar
              name={t.person_name ?? '?'}
              size={36}
              muted={!t.person_name}
            />
          }
          chevron
          onPress={() => setSheet('person')}
          accessibilityLabel={`Person: ${t.person_name ?? 'not set'}. Change`}
        />
        <ListRow
          title={t.category_name ?? 'Add category'}
          subtitle="Category"
          chevron
          onPress={() => setSheet('category')}
          accessibilityLabel={`Category: ${
            t.category_name ?? 'not set'
          }. Change`}
        />
        <CategorySuggestionChip t={t} />
        <ListRow
          title={KIND_LABELS[t.kind]}
          subtitle="Kind — decides loans, repayments & gifts"
          chevron
          onPress={() => setSheet('kind')}
          accessibilityLabel={`Kind: ${KIND_LABELS[t.kind]}. Change`}
        />
        <ListRow
          title={STATUS_LABELS[t.status]}
          subtitle="Status"
          chevron
          onPress={() => setSheet('status')}
          divider={false}
          accessibilityLabel={`Status: ${STATUS_LABELS[t.status]}. Change`}
        />
      </Card>

      <SectionHeader title="Purpose" />
      <TextField
        value={note}
        onChangeText={setNote}
        placeholder="What was it for? e.g. Dinner, bike repair"
        multiline
        right={undefined}
      />
      {note !== (t.note ?? '') ? (
        <Button
          label="Save purpose"
          size="sm"
          onPress={() => patch({ note: note.trim() || null }, 'Purpose saved')}
        />
      ) : null}

      <AttachmentsSection t={t} />

      <SectionHeader
        title="Splits"
        actionLabel={t.splits.length ? 'Edit' : 'Split'}
        onAction={() => setSheet('split')}
      />
      <SplitsView t={t} />

      <SectionHeader title="Source evidence" />
      <Card>
        <KeyValue label="Captured from" value={SOURCE_LABELS[t.source]} />
        <KeyValue
          label="App"
          value={t.app_source ? APP_LABELS[t.app_source] : '—'}
        />
        <KeyValue label="Payee as shown" value={t.counterparty_raw} />
        <KeyValue label="Reference / UTR" value={t.reference} />
        {t.source_memo ? (
          <KeyValue label="Notes from source" value={t.source_memo} />
        ) : null}
        <KeyValue
          label="Recorded"
          value={`${formatDateTime(t.created_at)} IST`}
        />
      </Card>

      <SectionHeader title="Tidy up" />
      <View style={styles.actions}>
        {t.merged_into_id ? (
          <Button
            label="Unmerge"
            variant="outline"
            icon="swap"
            onPress={() =>
              mutate(a => a.unmergeTransaction(t.id), { success: 'Unmerged' })
            }
          />
        ) : (
          <Button
            label="Merge a duplicate into this"
            variant="outline"
            icon="swap"
            onPress={() => setSheet('merge')}
          />
        )}
        {t.direction === 'out' ? (
          <Button
            label="Expect a refund"
            variant="outline"
            onPress={() => setSheet('refund')}
            style={styles.mt}
          />
        ) : null}
        <Button
          label="Report as missing / wrong"
          variant="ghost"
          onPress={() =>
            nav.pushInTab('settings', 'Help', { type: 'missing_payment' })
          }
          style={styles.mt}
        />
        <Button
          label="Delete payment"
          variant="danger"
          onPress={onDelete}
          style={styles.mt}
        />
      </View>

      <PersonPickerSheet
        visible={sheet === 'person'}
        onClose={() => setSheet(null)}
        onPick={p => {
          setSheet(null);
          patch(
            p.id ? { person_id: p.id } : { person_name: p.display_name },
            `Linked to ${p.display_name}`,
          );
        }}
      />
      <CategoryPickerSheet
        visible={sheet === 'category'}
        allowNone
        onClose={() => setSheet(null)}
        onPick={(c: Category | null) => {
          setSheet(null);
          patch({ category_id: c?.id ?? null }, 'Category saved');
        }}
      />
      <KindPickerSheet
        visible={sheet === 'kind'}
        direction={t.direction}
        value={t.kind}
        onClose={() => setSheet(null)}
        onPick={k => {
          setSheet(null);
          patch({ kind: k }, `Marked as ${KIND_LABELS[k]}`);
        }}
      />
      <OptionSheet
        visible={sheet === 'status'}
        title="Status"
        options={(Object.keys(STATUS_LABELS) as TxnStatus[]).map(s => ({
          value: s,
          label: STATUS_LABELS[s],
        }))}
        value={t.status}
        onClose={() => setSheet(null)}
        onPick={s => {
          setSheet(null);
          if (s) {
            patch({ status: s }, `Status: ${STATUS_LABELS[s]}`);
          }
        }}
      />
      <SplitSheet
        t={t}
        visible={sheet === 'split'}
        onClose={() => setSheet(null)}
      />
      <MergeSheet
        t={t}
        visible={sheet === 'merge'}
        onClose={() => setSheet(null)}
      />
      <RefundSheet
        t={t}
        visible={sheet === 'refund'}
        onClose={() => setSheet(null)}
      />
    </>
  );
}

function SplitsView({ t }: { t: Transaction }) {
  const cats = useCategories();
  const { colors } = useTheme();
  if (!t.splits.length) {
    return (
      <Text style={[type.small, { color: colors.textMuted }]}>
        Not split. Split one payment across categories, e.g. groceries +
        household.
      </Text>
    );
  }
  return (
    <Card padded={false} style={styles.listCard}>
      {t.splits.map((s, i) => (
        <ListRow
          key={s.id}
          title={
            cats.data?.find(c => c.id === s.category_id)?.name ??
            s.note ??
            'Category'
          }
          subtitle={s.note}
          right={<AmountText paise={s.amount_paise} size="sm" />}
          divider={i < t.splits.length - 1}
        />
      ))}
    </Card>
  );
}

function SplitSheet({
  t,
  visible,
  onClose,
}: {
  t: Transaction;
  visible: boolean;
  onClose: () => void;
}) {
  const cats = useCategories();
  const mutate = useMutate();
  const { colors } = useTheme();
  const [rows, setRows] = useState<{ category_id: string; amount: string }[]>(
    [],
  );
  const [picking, setPicking] = useState<number | null>(null);
  useEffect(() => {
    if (visible) {
      setRows(
        t.splits.length
          ? t.splits.map(s => ({
              category_id: s.category_id,
              amount: paiseToInput(s.amount_paise),
            }))
          : [
              {
                category_id: t.category_id ?? '',
                amount: paiseToInput(t.amount_paise),
              },
              { category_id: '', amount: '' },
            ],
      );
    }
  }, [visible, t]);
  const parsed = rows.map(r => parseRupeesToPaise(r.amount) ?? 0);
  const sum = parsed.reduce((s, x) => s + x, 0);
  const diff = t.amount_paise - sum;
  const valid =
    diff === 0 && rows.every((r, i) => r.category_id && parsed[i] > 0);
  const catName = (id: string) =>
    cats.data?.find(c => c.id === id)?.name ?? 'Choose category';
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Split payment"
      subtitle={`Parts must add up to ${formatPaise(t.amount_paise)}`}
      tall
      footer={
        <>
          <Text
            style={[
              type.small,
              {
                color: diff === 0 ? colors.moneyIn : colors.warning,
                marginBottom: spacing.sm,
              },
            ]}
          >
            {diff === 0
              ? '✓ Adds up exactly'
              : diff > 0
              ? `${formatPaise(diff)} left to assign`
              : `${formatPaise(-diff)} too much`}
          </Text>
          <Button
            label="Save splits"
            disabled={!valid}
            onPress={async () => {
              const r = await mutate(
                a =>
                  a.setSplits(
                    t.id,
                    rows.map((x, i) => ({
                      category_id: x.category_id,
                      amount_paise: parsed[i],
                    })),
                  ),
                { success: 'Split saved' },
              );
              if (r) {
                onClose();
              }
            }}
          />
          {t.splits.length ? (
            <Button
              label="Remove split"
              variant="ghost"
              onPress={async () => {
                await mutate(a => a.setSplits(t.id, []), {
                  success: 'Split removed',
                });
                onClose();
              }}
            />
          ) : null}
        </>
      }
    >
      {rows.map((r, i) => (
        <View key={i} style={styles.splitRow}>
          <Button
            label={catName(r.category_id)}
            variant="outline"
            size="sm"
            onPress={() => setPicking(i)}
            style={styles.flex}
          />
          <TextField
            value={r.amount}
            onChangeText={v =>
              setRows(rs =>
                rs.map((x, j) => (j === i ? { ...x, amount: v } : x)),
              )
            }
            keyboardType="decimal-pad"
            prefix="₹"
            placeholder="0"
            style={styles.splitAmt}
          />
        </View>
      ))}
      <Button
        label="Add part"
        variant="ghost"
        icon="plus"
        onPress={() =>
          setRows(rs => [
            ...rs,
            { category_id: '', amount: diff > 0 ? paiseToInput(diff) : '' },
          ])
        }
      />
      <CategoryPickerSheet
        visible={picking !== null}
        onClose={() => setPicking(null)}
        onPick={c => {
          setRows(rs =>
            rs.map((x, j) =>
              j === picking ? { ...x, category_id: c?.id ?? '' } : x,
            ),
          );
          setPicking(null);
        }}
      />
    </Sheet>
  );
}

function MergeSheet({
  t,
  visible,
  onClose,
}: {
  t: Transaction;
  visible: boolean;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const api = useApi();
  const { show } = useToast();
  const { invalidate } = useData();
  const day = istDayKey(t.occurred_at);
  const candidates = useQuery(
    a =>
      visible
        ? a.listTransactions({
            min_paise: t.amount_paise,
            max_paise: t.amount_paise,
            direction: t.direction,
            from: addDaysToKey(day, -3),
            to: addDaysToKey(day, 3),
          })
        : Promise.resolve(null),
    [visible, t.id],
  );
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Merge a duplicate"
      subtitle="The chosen record is folded into this one and hidden from totals. You can undo."
      tall
    >
      <QueryView query={candidates}>
        {page => {
          const list = (page?.items ?? []).filter(x => x.id !== t.id);
          if (!list.length) {
            return (
              <EmptyState
                compact
                icon="swap"
                title="No likely duplicates"
                body="Nothing with the same amount within 3 days."
              />
            );
          }
          return (
            <>
              {list.map(x => (
                <TxnRow
                  key={x.id}
                  t={x}
                  showDate={formatDateTime(x.occurred_at)}
                  onPress={async () => {
                    const r = await mutate(a =>
                      a.mergeTransactions(t.id, x.id),
                    );
                    if (r) {
                      onClose();
                      show({
                        message: 'Merged duplicate',
                        actionLabel: 'Undo',
                        onAction: () => {
                          api
                            .unmergeTransaction(x.id)
                            .then(invalidate)
                            .catch(() => undefined);
                        },
                      });
                    }
                  }}
                />
              ))}
            </>
          );
        }}
      </QueryView>
    </Sheet>
  );
}

function RefundSheet({
  t,
  visible,
  onClose,
}: {
  t: Transaction;
  visible: boolean;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const [amount, setAmount] = useState(paiseToInput(t.amount_paise));
  const [note, setNote] = useState('');
  const paise = parseRupeesToPaise(amount);
  const err =
    paise === null || paise <= 0
      ? 'Enter an amount'
      : paise > t.amount_paise
      ? 'More than the payment'
      : null;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Expect a refund"
      subtitle="We'll track it until the money comes back."
    >
      <TextField
        label="Expected amount"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        prefix="₹"
        error={amount ? err : null}
      />
      <TextField
        label="Note"
        value={note}
        onChangeText={setNote}
        placeholder="e.g. Returned headphones"
      />
      <Button
        label="Track refund"
        disabled={!!err}
        onPress={async () => {
          const r = await mutate(
            a =>
              a.createRefund({
                original_transaction_id: t.id,
                expected_paise: paise!,
                note,
              }),
            { success: 'Refund tracked in Plan' },
          );
          if (r) {
            onClose();
          }
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'flex-start' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.md },
  sp: { width: spacing.sm },
  listCard: { paddingHorizontal: spacing.lg },
  actions: { marginBottom: spacing.xl },
  mt: { marginTop: spacing.sm },
  splitRow: { flexDirection: 'row', alignItems: 'flex-start' },
  splitAmt: { width: 130, marginLeft: spacing.sm },
});
