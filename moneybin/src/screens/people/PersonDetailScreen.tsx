import React, { useMemo, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import type { AliasType, Obligation, PersonSummary } from '../../api/types';
import {
  AmountText,
  Avatar,
  Badge,
  BreakdownList,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InfoNote,
  ListRow,
  LoadingSkeleton,
  ProgressBar,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  TextField,
  TxnRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useData } from '../../state/DataContext';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import {
  addDaysToKey,
  formatDate,
  formatDayKey,
  isDayKey,
  istDayKey,
} from '../../utils/date';
import { KIND_LABELS } from '../../utils/labels';
import { formatPaise } from '../../utils/money';
import { ConfirmSheet, PersonPickerSheet } from '../shared/Pickers';
import { ShareLedgerButton } from '../groups/ShareLedgerButton';
import { PersonAccuracySection } from './PersonAccuracy';

type Range = 'all' | '30d' | '90d' | 'year';
const RANGE_OPTS: { value: Range; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: 'year', label: 'This year' },
];

function rangeOf(r: Range): { from?: string; to?: string } {
  const today = istDayKey(new Date());
  if (r === '30d') {
    return { from: addDaysToKey(today, -29), to: today };
  }
  if (r === '90d') {
    return { from: addDaysToKey(today, -89), to: today };
  }
  if (r === 'year') {
    return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
  return {};
}

export function PersonDetailScreen({ params }: ScreenProps<'PersonDetail'>) {
  const [range, setRange] = useState<Range>('all');
  const r = useMemo(() => rangeOf(range), [range]);
  const summary = useQuery(
    api => api.getPersonSummary(params.id, r),
    [params.id, r.from, r.to],
  );
  return (
    <Screen
      back
      title={summary.data?.person.display_name ?? 'Person'}
      eyebrow="Person"
      refreshing={summary.refreshing}
      onRefresh={summary.refetch}
    >
      <QueryView query={summary}>
        {s => <Body s={s} range={range} setRange={setRange} r={r} />}
      </QueryView>
    </Screen>
  );
}

function Body({
  s,
  range,
  setRange,
  r,
}: {
  s: PersonSummary;
  range: Range;
  setRange: (r: Range) => void;
  r: { from?: string; to?: string };
}) {
  const nav = useNav();
  const api = useApi();
  const mutate = useMutate();
  const { show } = useToast();
  const { colors } = useTheme();
  const { hiddenIds } = useData();
  const p = s.person;
  const history = useQuery(
    a => a.listPersonTransactions(p.id, { ...r, limit: 100 }),
    [p.id, r.from, r.to],
  );
  const [sheet, setSheet] = useState<
    null | 'alias' | 'merge' | 'edit' | { ob: Obligation }
  >(null);
  const [mergeTarget, setMergeTarget] = useState<{
    id: string;
    display_name: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);

  const exportReport = async () => {
    setExporting(true);
    try {
      const csv = await api.exportData({
        type: 'person',
        person_id: p.id,
        format: 'csv',
        ...r,
      });
      await Share.share({
        title: `${p.display_name} — MoneyTrack report`,
        message: csv,
      });
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const openObs = s.obligations.filter(
    o => o.state === 'open' || o.state === 'disputed',
  );
  const closedObs = s.obligations.filter(
    o => !(o.state === 'open' || o.state === 'disputed'),
  );

  return (
    <>
      <View style={styles.head}>
        <Avatar name={p.display_name} size={64} />
        <View style={styles.headText}>
          {p.note ? (
            <Text style={[type.body, { color: colors.textMuted }]}>
              {p.note}
            </Text>
          ) : null}
          <Text style={[type.caption, { color: colors.textFaint }]}>
            {s.transaction_count} confirmed payment
            {s.transaction_count === 1 ? '' : 's'}
          </Text>
        </View>
        <Button
          label="Edit"
          size="sm"
          variant="ghost"
          onPress={() => setSheet('edit')}
        />
      </View>

      <SegmentedControl
        options={RANGE_OPTS}
        value={range}
        onChange={setRange}
        accessibilityLabel="Date range"
      />

      <Card variant="gold" style={styles.mt}>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={[type.label, { color: colors.textMuted }]}>
              Total sent
            </Text>
            <AmountText paise={s.total_sent_paise} direction="out" size="md" />
          </View>
          <View style={styles.flex}>
            <Text style={[type.label, { color: colors.textMuted }]}>
              Total received
            </Text>
            <AmountText
              paise={s.total_received_paise}
              direction="in"
              size="md"
            />
          </View>
        </View>
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Text style={[type.label, { color: colors.textMuted }]}>
          Net outgoing
        </Text>
        <AmountText
          paise={s.net_outgoing_paise}
          size="large"
          arrow={false}
          color={colors.text}
        />
        <Text
          style={[
            type.caption,
            { color: colors.warning, marginTop: spacing.xs },
          ]}
        >
          Net outgoing is not the same as money owed.
        </Text>
        <Text style={[type.caption, { color: colors.textFaint }]}>
          It includes dinners, gifts and shared costs. Only confirmed loans
          below are owed.
        </Text>
      </Card>

      <View style={[styles.row, styles.mt]}>
        <Card style={styles.flex}>
          <Text style={[type.label, { color: colors.textMuted }]}>
            Owes you
          </Text>
          <AmountText
            paise={s.receivable_outstanding_paise}
            direction="in"
            size="md"
          />
          <Text style={[type.caption, { color: colors.textFaint }]}>
            Confirmed loan outstanding
          </Text>
        </Card>
        <View style={styles.gap} />
        <Card style={styles.flex}>
          <Text style={[type.label, { color: colors.textMuted }]}>You owe</Text>
          <AmountText
            paise={s.payable_outstanding_paise}
            direction="out"
            size="md"
          />
          <Text style={[type.caption, { color: colors.textFaint }]}>
            Confirmed loan outstanding
          </Text>
        </Card>
      </View>

      <View style={[styles.row, styles.mt]}>
        <Button
          label="They repaid"
          variant={s.receivable_outstanding_paise > 0 ? 'primary' : 'outline'}
          size="sm"
          style={styles.flex}
          onPress={() =>
            nav.openAddPayment({
              direction: 'in',
              kind: 'repayment_received',
              person_id: p.id,
              person_name: p.display_name,
            })
          }
          accessibilityHint="Record money received back from this person"
        />
        <View style={styles.gap} />
        <Button
          label="I repaid"
          variant={s.payable_outstanding_paise > 0 ? 'primary' : 'outline'}
          size="sm"
          style={styles.flex}
          onPress={() =>
            nav.openAddPayment({
              direction: 'out',
              kind: 'repayment_made',
              person_id: p.id,
              person_name: p.display_name,
            })
          }
        />
      </View>
      <View style={[styles.row, styles.mtSm]}>
        <Button
          label="Lend money"
          variant="ghost"
          size="sm"
          style={styles.flex}
          onPress={() =>
            nav.openAddPayment({
              direction: 'out',
              kind: 'loan_given',
              person_id: p.id,
              person_name: p.display_name,
            })
          }
        />
        <Button
          label="Add payment"
          variant="ghost"
          size="sm"
          style={styles.flex}
          onPress={() =>
            nav.openAddPayment({ person_id: p.id, person_name: p.display_name })
          }
        />
      </View>

      {s.unclassified_count > 0 ? (
        <InfoNote
          tone="warning"
          text={`${formatPaise(s.unclassified_paise)} across ${
            s.unclassified_count
          } payment${
            s.unclassified_count === 1 ? '' : 's'
          } has no purpose yet. Classify them to keep this accurate.`}
        />
      ) : null}

      <SectionHeader title="Loans & obligations" />
      {s.obligations.length === 0 ? (
        <Text style={[type.small, { color: colors.textMuted }]}>
          No loans recorded. Mark a payment as "Loan" to track what's owed.
        </Text>
      ) : (
        <>
          {openObs.map(o => (
            <ObligationCard
              key={o.id}
              o={o}
              onPress={() => setSheet({ ob: o })}
            />
          ))}
          {closedObs.map(o => (
            <ObligationCard
              key={o.id}
              o={o}
              onPress={() => setSheet({ ob: o })}
            />
          ))}
        </>
      )}

      {s.by_kind.length ? (
        <>
          <SectionHeader title="By kind" />
          <Card>
            <BreakdownList
              rows={s.by_kind.map(k => ({
                key: `${k.kind}-${k.direction}`,
                label: `${k.direction === 'in' ? '↓' : '↑'} ${
                  KIND_LABELS[k.kind]
                }`,
                value: k.total_paise,
                sub: `${k.count} payment${k.count === 1 ? '' : 's'}`,
              }))}
              limit={10}
            />
          </Card>
        </>
      ) : null}

      <SectionHeader
        title="UPI IDs & aliases"
        actionLabel="Add"
        onAction={() => setSheet('alias')}
      />
      <Card padded={false} style={styles.listCard}>
        {p.aliases.length === 0 ? (
          <Text style={[type.small, styles.pad, { color: colors.textMuted }]}>
            No UPI IDs yet. Confirmed IDs let captured payments link
            automatically.
          </Text>
        ) : (
          p.aliases.map((a, i) => (
            <ListRow
              key={a.id}
              title={a.value}
              subtitle={a.alias_type.replace('_', ' ').toUpperCase()}
              divider={i < p.aliases.length - 1}
              right={
                a.confirmed ? (
                  <Badge label="✓ Confirmed" tone="in" />
                ) : (
                  <Button
                    label="Confirm"
                    size="sm"
                    variant="outline"
                    onPress={() =>
                      mutate(
                        x =>
                          x.addAlias(p.id, {
                            alias_type: a.alias_type,
                            value: a.value,
                            confirmed: true,
                          }),
                        { success: 'UPI ID confirmed' },
                      )
                    }
                    accessibilityHint={`Confirm ${a.value} belongs to ${p.display_name}`}
                  />
                )
              }
            />
          ))
        )}
      </Card>

      <SectionHeader
        title={`History${
          range !== 'all'
            ? ` · ${RANGE_OPTS.find(o => o.value === range)?.label}`
            : ''
        }`}
      />
      {history.loading ? (
        <LoadingSkeleton hero={false} rows={4} />
      ) : history.error && !history.data ? (
        <ErrorState error={history.error} onRetry={history.reload} compact />
      ) : (history.data?.items ?? []).length === 0 ? (
        <EmptyState compact title="No payments in this range" />
      ) : (
        <Card padded={false} style={styles.listCard}>
          {(history.data?.items ?? [])
            .filter(t => !hiddenIds.has(t.id))
            .map(t => (
              <TxnRow
                key={t.id}
                t={t}
                showDate={formatDate(t.occurred_at)}
                onPress={() => nav.push('TransactionDetail', { id: t.id })}
              />
            ))}
        </Card>
      )}

      <PersonAccuracySection person={p} range={r} />

      <SectionHeader title="More" />
      <Button
        label="Export report (CSV)"
        variant="outline"
        onPress={exportReport}
        loading={exporting}
      />
      <Text style={[type.caption, styles.mtSm, { color: colors.textFaint }]}>
        UPI IDs are masked in exports.
      </Text>
      <ShareLedgerButton personId={p.id} name={p.display_name} />
      <Button
        label="Merge with another person"
        variant="ghost"
        onPress={() => setSheet('merge')}
        style={styles.mtSm}
      />

      <AliasSheet
        visible={sheet === 'alias'}
        personId={p.id}
        onClose={() => setSheet(null)}
      />
      <EditPersonSheet
        visible={sheet === 'edit'}
        s={s}
        onClose={() => setSheet(null)}
      />
      <PersonPickerSheet
        visible={sheet === 'merge'}
        title={`Merge into ${p.display_name}`}
        excludeId={p.id}
        allowCreate={false}
        onClose={() => setSheet(null)}
        onPick={x => {
          setSheet(null);
          if (x.id) {
            setMergeTarget({ id: x.id, display_name: x.display_name });
          }
        }}
      />
      <ConfirmSheet
        visible={!!mergeTarget}
        onClose={() => setMergeTarget(null)}
        title={`Merge ${mergeTarget?.display_name ?? ''}?`}
        body={`All payments, loans and UPI IDs of ${
          mergeTarget?.display_name ?? ''
        } move to ${p.display_name}. Use this when both are the same person.`}
        confirmLabel="Merge people"
        onConfirm={async () => {
          const t = mergeTarget;
          setMergeTarget(null);
          if (t) {
            await mutate(x => x.mergePersons(p.id, t.id), {
              success: `Merged ${t.display_name}`,
            });
          }
        }}
      />
      {typeof sheet === 'object' && sheet ? (
        <ObligationSheet o={sheet.ob} onClose={() => setSheet(null)} />
      ) : null}
    </>
  );
}

function ObligationCard({
  o,
  onPress,
}: {
  o: Obligation;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const receivable = o.direction === 'receivable';
  const today = istDayKey(new Date());
  const overdue = o.due_date && o.due_date < today && o.state === 'open';
  const stateLabel: Record<Obligation['state'], string> = {
    open: 'Open',
    settled: '✓ Settled',
    written_off: 'Written off',
    disputed: 'Disputed',
  };
  return (
    <Card
      style={styles.obCard}
      onPress={onPress}
      accessibilityLabel={`${
        receivable ? 'They owe you' : 'You owe'
      } ${formatPaise(o.outstanding_paise)} of ${formatPaise(
        o.principal_paise,
      )}. ${stateLabel[o.state]}`}
    >
      <View style={styles.rowBetween}>
        <Text style={[type.label, { color: colors.textMuted }]}>
          {receivable ? '↓ Lent to them' : '↑ Borrowed from them'}
        </Text>
        <Badge
          label={stateLabel[o.state]}
          tone={
            o.state === 'settled'
              ? 'in'
              : o.state === 'open'
              ? overdue
                ? 'out'
                : 'gold'
              : 'neutral'
          }
        />
      </View>
      <View style={[styles.rowBetween, styles.mtSm]}>
        <AmountText
          paise={o.outstanding_paise}
          size="large"
          arrow={false}
          color={o.outstanding_paise ? colors.text : colors.textMuted}
        />
        <Text style={[type.small, { color: colors.textMuted }]}>
          of {formatPaise(o.principal_paise)}
        </Text>
      </View>
      <View style={styles.mtSm}>
        <ProgressBar
          progress={
            o.principal_paise ? o.allocated_paise / o.principal_paise : 0
          }
          color={colors.moneyIn}
          accessibilityLabel="Repaid so far"
        />
      </View>
      <Text style={[type.caption, styles.mtSm, { color: colors.textMuted }]}>
        {formatPaise(o.allocated_paise)} repaid
        {o.due_date
          ? ` · due ${formatDayKey(o.due_date, true)}${
              overdue ? ' — overdue' : ''
            }`
          : ' · no due date'}
        {o.note ? ` · ${o.note}` : ''}
      </Text>
    </Card>
  );
}

function ObligationSheet({
  o,
  onClose,
}: {
  o: Obligation;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const [due, setDue] = useState(o.due_date ?? '');
  const dueErr = due && !isDayKey(due) ? 'Use YYYY-MM-DD' : null;
  const act = async (fn: Parameters<typeof mutate>[0], msg: string) => {
    const r = await mutate(fn, { success: msg });
    if (r) {
      onClose();
    }
  };
  return (
    <Sheet
      visible
      onClose={onClose}
      title={o.direction === 'receivable' ? 'Money lent' : 'Money borrowed'}
      subtitle={`${formatPaise(
        o.outstanding_paise,
      )} outstanding of ${formatPaise(o.principal_paise)}`}
    >
      <TextField
        label="Due date"
        value={due}
        onChangeText={setDue}
        placeholder="YYYY-MM-DD"
        error={dueErr}
        keyboardType="numbers-and-punctuation"
      />
      <Button
        label="Save due date"
        disabled={!!dueErr}
        onPress={() =>
          act(
            a => a.updateObligation(o.id, { due_date: due || null }),
            'Due date saved',
          )
        }
      />
      {o.state === 'open' ? (
        <>
          <Button
            label="Mark as disputed"
            variant="outline"
            style={styles.mtSm}
            onPress={() =>
              act(
                a => a.updateObligation(o.id, { state: 'disputed' }),
                'Marked disputed',
              )
            }
          />
          <Button
            label="Write off (forgive)"
            variant="danger"
            style={styles.mtSm}
            onPress={() =>
              act(
                a => a.updateObligation(o.id, { state: 'written_off' }),
                'Written off',
              )
            }
          />
        </>
      ) : o.state !== 'settled' ? (
        <Button
          label="Reopen"
          variant="outline"
          style={styles.mtSm}
          onPress={() =>
            act(a => a.updateObligation(o.id, { state: 'open' }), 'Reopened')
          }
        />
      ) : null}
    </Sheet>
  );
}

function AliasSheet({
  visible,
  personId,
  onClose,
}: {
  visible: boolean;
  personId: string;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const [kind, setKind] = useState<AliasType>('upi_id');
  const [value, setValue] = useState('');
  const err =
    kind === 'upi_id' && value && !/^[\w.-]+@[\w.-]+$/.test(value.trim())
      ? 'UPI IDs look like name@bank'
      : null;
  return (
    <Sheet visible={visible} onClose={onClose} title="Add alias">
      <SegmentedControl
        options={[
          { value: 'upi_id', label: 'UPI ID' },
          { value: 'phone', label: 'Phone' },
          { value: 'name', label: 'Name' },
        ]}
        value={kind}
        onChange={v => setKind(v as AliasType)}
      />
      <TextField
        value={value}
        onChangeText={setValue}
        placeholder={
          kind === 'upi_id'
            ? 'name@okbank'
            : kind === 'phone'
            ? '98xxxxxx10'
            : 'As shown in alerts'
        }
        autoCapitalize="none"
        error={err}
        style={styles.mt}
      />
      <Button
        label="Add & confirm"
        disabled={!value.trim() || !!err}
        onPress={async () => {
          const r = await mutate(
            a =>
              a.addAlias(personId, {
                alias_type: kind,
                value: value.trim(),
                confirmed: true,
              }),
            { success: 'Alias added' },
          );
          if (r) {
            setValue('');
            onClose();
          }
        }}
      />
    </Sheet>
  );
}

function EditPersonSheet({
  visible,
  s,
  onClose,
}: {
  visible: boolean;
  s: PersonSummary;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const nav = useNav();
  const [name, setName] = useState(s.person.display_name);
  const [note, setNote] = useState(s.person.note ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <Sheet visible={visible} onClose={onClose} title="Edit person">
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
      />
      <TextField label="Note" value={note} onChangeText={setNote} />
      <Button
        label="Save"
        disabled={!name.trim()}
        onPress={async () => {
          const r = await mutate(
            a =>
              a.updatePerson(s.person.id, {
                display_name: name.trim(),
                note: note.trim() || null,
              }),
            { success: 'Saved' },
          );
          if (r) {
            onClose();
          }
        }}
      />
      <Button
        label="Delete person"
        variant="danger"
        style={styles.mtSm}
        onPress={() => setConfirmDelete(true)}
      />
      <ConfirmSheet
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        danger
        title={`Delete ${s.person.display_name}?`}
        body="Their payments stay in your records but are no longer linked to anyone."
        confirmLabel="Delete person"
        onConfirm={async () => {
          setConfirmDelete(false);
          onClose();
          await mutate(a => a.deletePerson(s.person.id), {
            success: 'Person deleted',
          });
          nav.pop();
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  headText: { flex: 1, marginLeft: spacing.lg },
  row: { flexDirection: 'row' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  gap: { width: spacing.md },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: spacing.lg },
  obCard: { marginBottom: spacing.md },
  listCard: { paddingHorizontal: spacing.lg },
  pad: { padding: spacing.lg },
});
