import React, { useMemo, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import type { Group, GroupExpense, Transfer } from '../../api/groups/types';
import {
  AmountText,
  Avatar,
  Badge,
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
  SwitchRow,
  TxnRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import {
  formatDate,
  istMonthKey,
  monthLabel,
  relativeTime,
  shiftMonth,
} from '../../utils/date';
import {
  ConfirmationBadge,
  GROUP_TYPE_LABELS,
  GroupMark,
  useMoney,
} from './common';
import { ExpenseEditorSheet } from './ExpenseEditorSheet';
import {
  ExpenseDetailSheet,
  GroupSettingsSheet,
  InviteSheet,
  SettleUpSheet,
} from './GroupSheets';

type Tab = 'expenses' | 'balances' | 'activity' | 'household';

export function GroupDetailScreen({ params }: ScreenProps<'GroupDetail'>) {
  const group = useQuery(api => api.groups.get(params.id), [params.id]);
  const [settings, setSettings] = useState(false);
  return (
    <Screen
      back
      title={group.data?.name ?? 'Group'}
      eyebrow={group.data ? GROUP_TYPE_LABELS[group.data.type] : 'Group'}
      refreshing={group.refreshing}
      onRefresh={group.refetch}
      right={
        group.data ? (
          <Button
            label="Settings"
            size="sm"
            variant="ghost"
            onPress={() => setSettings(true)}
            accessibilityHint="Members, budget, archive and export"
          />
        ) : null
      }
    >
      <QueryView query={group}>
        {g => (
          <GroupBody
            g={g}
            settings={settings}
            closeSettings={() => setSettings(false)}
          />
        )}
      </QueryView>
    </Screen>
  );
}

function GroupBody({
  g,
  settings,
  closeSettings,
}: {
  g: Group;
  settings: boolean;
  closeSettings: () => void;
}) {
  const nav = useNav();
  const api = useApi();
  const { show } = useToast();
  const { colors } = useTheme();
  const money = useMoney();
  const [tab, setTab] = useState<Tab>(
    g.type === 'family' ? 'household' : 'expenses',
  );
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<GroupExpense | null>(null);
  const [viewing, setViewing] = useState<GroupExpense | null>(null);
  const [settle, setSettle] = useState<{ s: Transfer | null } | null>(null);
  const [invite, setInvite] = useState<{ member: string | null } | null>(null);

  const exportCsv = async () => {
    try {
      const csv = await api.groups.exportCsv(g.id);
      await Share.share({
        title: `${g.name} — MoneyTrack group report`,
        message: csv,
      });
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    }
  };

  const tabs: { value: Tab; label: string }[] = [
    ...(g.type === 'family'
      ? [{ value: 'household' as Tab, label: 'Household' }]
      : []),
    { value: 'expenses', label: 'Expenses' },
    { value: 'balances', label: 'Balances' },
    { value: 'activity', label: 'Activity' },
  ];
  const bal = g.my_balance_paise;

  return (
    <>
      <View style={styles.head}>
        <GroupMark letter={g.icon_letter} size={56} muted={g.archived} />
        <View style={styles.headText}>
          <View
            style={styles.avatars}
            accessibilityLabel={`${g.member_count} members`}
          >
            {g.members
              .filter(m => m.status === 'active')
              .slice(0, 6)
              .map((m, i) => (
                <View key={m.id} style={i ? styles.overlap : null}>
                  <Avatar
                    name={m.display_name}
                    size={28}
                    muted={!m.is_registered}
                  />
                </View>
              ))}
          </View>
          <Text
            style={[type.caption, styles.mtXs, { color: colors.textFaint }]}
          >
            {g.member_count} member{g.member_count === 1 ? '' : 's'} ·{' '}
            {money(g.total_spend_paise, 'never')} spent in total
          </Text>
        </View>
      </View>

      {g.archived && (
        <InfoNote tone="warning" text="This group is archived and read-only." />
      )}

      <Card variant="gold" style={styles.mt}>
        <Text style={[type.label, { color: colors.textMuted }]}>
          {bal > 0 ? 'You are owed' : bal < 0 ? 'You owe' : 'Your balance'}
        </Text>
        {bal === 0 ? (
          <Text style={[type.amountLarge, { color: colors.text }]}>
            All settled
          </Text>
        ) : (
          <AmountText
            paise={Math.abs(bal)}
            direction={bal > 0 ? 'in' : 'out'}
            size="large"
          />
        )}
        <View style={[styles.row, styles.mt]}>
          <Button
            label="Add expense"
            icon="plus"
            size="sm"
            style={styles.flex}
            disabled={g.archived}
            onPress={() => setAdding(true)}
            testID="group-add-expense"
          />
          <View style={styles.gap} />
          <Button
            label="Settle up"
            size="sm"
            variant="outline"
            style={styles.flex}
            disabled={g.archived}
            onPress={() => setSettle({ s: null })}
          />
          {g.my_role !== 'member' && (
            <>
              <View style={styles.gap} />
              <Button
                label="Invite"
                size="sm"
                variant="outline"
                style={styles.flex}
                disabled={g.archived}
                onPress={() => setInvite({ member: null })}
              />
            </>
          )}
        </View>
      </Card>

      {g.pending_confirmation_count > 0 && (
        <InfoNote
          tone="gold"
          text={`${g.pending_confirmation_count} expense${
            g.pending_confirmation_count === 1 ? '' : 's'
          } added by others need${
            g.pending_confirmation_count === 1 ? 's' : ''
          } your confirmation.`}
        />
      )}

      <View style={styles.mt}>
        <SegmentedControl
          options={tabs}
          value={tab}
          onChange={setTab}
          accessibilityLabel="Group sections"
        />
      </View>

      {tab === 'expenses' && (
        <ExpensesPanel
          g={g}
          onOpen={setViewing}
          onAdd={() => setAdding(true)}
        />
      )}
      {tab === 'balances' && (
        <BalancesPanel g={g} onSettle={t => setSettle({ s: t })} />
      )}
      {tab === 'activity' && <ActivityPanel g={g} />}
      {tab === 'household' && <HouseholdPanel g={g} />}

      <ExpenseEditorSheet
        group={g}
        visible={adding || !!editing}
        editing={editing}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
      />
      <ExpenseDetailSheet
        group={g}
        expense={viewing && !editing ? viewing : null}
        onClose={() => setViewing(null)}
        onEdit={e => {
          setViewing(null);
          setEditing(e);
        }}
      />
      <SettleUpSheet
        group={g}
        visible={!!settle}
        suggestion={settle?.s ?? null}
        onClose={() => setSettle(null)}
      />
      <InviteSheet
        group={g}
        visible={!!invite}
        memberId={invite?.member ?? null}
        onClose={() => setInvite(null)}
      />
      <GroupSettingsSheet
        group={g}
        visible={settings && !invite}
        onClose={closeSettings}
        onInvite={member => setInvite({ member })}
        onExport={exportCsv}
        onLeft={() => nav.pop()}
      />
    </>
  );
}

function ExpensesPanel({
  g,
  onOpen,
  onAdd,
}: {
  g: Group;
  onOpen: (e: GroupExpense) => void;
  onAdd: () => void;
}) {
  const { colors } = useTheme();
  const money = useMoney();
  const q = useQuery(
    api => api.groups.listExpenses(g.id, { limit: 200 }),
    [g.id],
  );
  const settlements = useQuery(api => api.groups.listSettlements(g.id), [g.id]);
  if (q.loading) {
    return <LoadingSkeleton hero={false} rows={5} />;
  }
  if (q.error && !q.data) {
    return <ErrorState error={q.error} onRetry={q.reload} />;
  }
  const items = q.data?.items ?? [];
  const feed = [
    ...items.map(e => ({ at: e.occurred_at, e, s: null })),
    ...(settlements.data ?? []).map(s => ({ at: s.occurred_at, e: null, s })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (feed.length === 0) {
    return (
      <EmptyState
        icon="list"
        title="No expenses yet"
        body="Add the first shared cost. Splits always add up to the paisa."
        actionLabel={g.archived ? undefined : 'Add expense'}
        onAction={g.archived ? undefined : onAdd}
      />
    );
  }
  return (
    <Card padded={false} style={styles.listCard}>
      {feed.map((row, i) => {
        const divider = i < feed.length - 1;
        if (row.s) {
          const s = row.s;
          return (
            <ListRow
              key={s.id}
              title={`${
                s.from_member_id === g.my_member_id ? 'You' : s.from_name
              } paid ${s.to_member_id === g.my_member_id ? 'you' : s.to_name}`}
              subtitle={`${formatDate(s.occurred_at)} · payment${
                s.note ? ` · ${s.note}` : ''
              }`}
              left={
                <View style={[styles.dot, { borderColor: colors.moneyIn }]}>
                  <Text style={{ color: colors.moneyIn }}>✓</Text>
                </View>
              }
              right={<AmountText paise={s.amount_paise} size="sm" muted />}
              divider={divider}
            />
          );
        }
        const e = row.e!;
        const mine = e.my_paid_paise - e.my_owed_paise;
        return (
          <ListRow
            key={e.id}
            title={e.description}
            subtitle={`${formatDate(e.occurred_at)} · ${
              e.parts.filter(p => p.paid_paise > 0).length > 1
                ? 'several paid'
                : `${
                    e.parts.find(p => p.paid_paise > 0)?.member_id ===
                    g.my_member_id
                      ? 'you'
                      : e.parts.find(p => p.paid_paise > 0)?.member_name ?? '—'
                  } paid ${money(e.amount_paise)}`
            }`}
            left={<Avatar name={e.category_name ?? e.description} size={36} />}
            right={
              <View style={styles.rightCol}>
                {mine !== 0 ? (
                  <Text
                    style={[
                      type.small,
                      styles.bold,
                      { color: mine > 0 ? colors.moneyIn : colors.moneyOut },
                    ]}
                  >
                    {mine > 0
                      ? `you lent ${money(mine)}`
                      : `you owe ${money(-mine)}`}
                  </Text>
                ) : (
                  <Text style={[type.small, { color: colors.textFaint }]}>
                    not involved
                  </Text>
                )}
                {e.my_confirmation === 'pending' ? (
                  <Badge tone="warning" label="Confirm?" />
                ) : (
                  <ConfirmationBadge status={e.status} />
                )}
              </View>
            }
            chevron
            divider={divider}
            onPress={() => onOpen(e)}
          />
        );
      })}
    </Card>
  );
}

function BalancesPanel({
  g,
  onSettle,
}: {
  g: Group;
  onSettle: (t: Transfer) => void;
}) {
  const { colors } = useTheme();
  const money = useMoney();
  const mutate = useMutate();
  const [simplify, setSimplify] = useState<boolean | undefined>(undefined);
  const q = useQuery(
    api => api.groups.getBalances(g.id, simplify),
    [g.id, simplify],
  );
  return (
    <QueryView query={q} skeleton={<LoadingSkeleton hero={false} rows={4} />}>
      {b => (
        <>
          <SwitchRow
            title="Simplify debts"
            subtitle={
              b.simplified
                ? 'Showing the fewest payments that settle everyone.'
                : 'Showing who owes whom, person to person.'
            }
            value={b.simplified}
            onValueChange={v => {
              setSimplify(v);
              if (g.my_role !== 'member') {
                mutate(api => api.groups.update(g.id, { simplify_debts: v }), {
                  silentError: true,
                });
              }
            }}
          />
          <SectionHeader title="Suggested payments" />
          {b.transfers.length === 0 ? (
            <EmptyState icon="check" title="Everyone is settled" compact />
          ) : (
            <Card padded={false} style={styles.listCard}>
              {b.transfers.map((t, i) => {
                const meFrom = t.from_member_id === g.my_member_id;
                const meTo = t.to_member_id === g.my_member_id;
                return (
                  <ListRow
                    key={`${t.from_member_id}-${t.to_member_id}`}
                    title={`${meFrom ? 'You' : t.from_name} → ${
                      meTo ? 'you' : t.to_name
                    }`}
                    subtitle={money(t.amount_paise)}
                    left={<Avatar name={t.from_name} size={36} />}
                    right={
                      !g.archived &&
                      (meFrom || meTo || g.my_role !== 'member') ? (
                        <Button
                          label="Record"
                          size="sm"
                          variant="outline"
                          onPress={() => onSettle(t)}
                          accessibilityHint={`Record a payment from ${t.from_name} to ${t.to_name}`}
                        />
                      ) : null
                    }
                    divider={i < b.transfers.length - 1}
                  />
                );
              })}
            </Card>
          )}
          <SectionHeader title="Members" />
          <Card padded={false} style={styles.listCard}>
            {b.members.map((m, i) => (
              <ListRow
                key={m.member_id}
                title={m.is_me ? 'You' : m.display_name}
                subtitle={`paid ${money(
                  m.paid_paise + m.settled_paid_paise,
                )} · share ${money(m.owed_paise)}`}
                left={<Avatar name={m.display_name} size={36} />}
                right={
                  m.net_paise === 0 ? (
                    <Badge tone="neutral" label="✓ settled" />
                  ) : (
                    <Text
                      style={[
                        type.small,
                        styles.bold,
                        {
                          color:
                            m.net_paise > 0 ? colors.moneyIn : colors.moneyOut,
                        },
                      ]}
                    >
                      {m.net_paise > 0
                        ? `gets back ${money(m.net_paise)}`
                        : `owes ${money(-m.net_paise)}`}
                    </Text>
                  )
                }
                divider={i < b.members.length - 1}
              />
            ))}
          </Card>
        </>
      )}
    </QueryView>
  );
}

const ACTION_ICONS: Record<string, string> = {
  expense_added: '+',
  expense_updated: '✎',
  expense_deleted: '−',
  expense_confirmed: '✓',
  expense_disputed: '!',
  settlement_added: '₹',
  member_joined: '★',
};

function ActivityPanel({ g }: { g: Group }) {
  const { colors } = useTheme();
  const q = useQuery(
    api => api.groups.listActivity(g.id, { limit: 100 }),
    [g.id],
  );
  return (
    <QueryView query={q} skeleton={<LoadingSkeleton hero={false} rows={5} />}>
      {page =>
        page.items.length === 0 ? (
          <EmptyState icon="inbox" title="No activity yet" compact />
        ) : (
          <Card padded={false} style={styles.listCard}>
            {page.items.map((a, i) => (
              <ListRow
                key={a.id}
                title={a.summary}
                subtitle={relativeTime(a.created_at)}
                left={
                  <View
                    style={[
                      styles.dot,
                      {
                        borderColor:
                          a.action === 'expense_disputed'
                            ? colors.moneyOut
                            : colors.hairlineGold,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color:
                          a.action === 'expense_disputed'
                            ? colors.moneyOut
                            : colors.goldLight,
                      }}
                    >
                      {ACTION_ICONS[a.action] ?? '•'}
                    </Text>
                  </View>
                }
                divider={i < page.items.length - 1}
              />
            ))}
          </Card>
        )
      }
    </QueryView>
  );
}

function HouseholdPanel({ g }: { g: Group }) {
  const { colors } = useTheme();
  const money = useMoney();
  const mutate = useMutate();
  const [month, setMonth] = useState(istMonthKey(new Date()));
  const [sharing, setSharing] = useState(false);
  const q = useQuery(
    api => api.groups.getHousehold(g.id, month),
    [g.id, month],
  );
  return (
    <>
      <View style={[styles.row, styles.monthRow]}>
        <Button
          label="‹"
          size="sm"
          variant="ghost"
          onPress={() => setMonth(m => shiftMonth(m, -1))}
          accessibilityHint="Previous month"
        />
        <Text
          style={[
            type.bodyStrong,
            styles.flex,
            styles.center,
            { color: colors.text },
          ]}
        >
          {monthLabel(month)}
        </Text>
        <Button
          label="›"
          size="sm"
          variant="ghost"
          onPress={() => setMonth(m => shiftMonth(m, 1))}
          accessibilityHint="Next month"
        />
      </View>
      <QueryView query={q} skeleton={<LoadingSkeleton hero={false} rows={4} />}>
        {h => (
          <>
            <Card>
              <Text style={[type.label, { color: colors.textMuted }]}>
                Household spending
              </Text>
              <AmountText paise={h.spent_paise} size="large" />
              {h.budget_paise !== null ? (
                <>
                  <ProgressBar
                    progress={h.spent_paise / h.budget_paise}
                    color={
                      h.spent_paise > h.budget_paise
                        ? colors.moneyOut
                        : colors.gold
                    }
                    accessibilityLabel={`Spent ${money(
                      h.spent_paise,
                    )} of ${money(h.budget_paise)} budget`}
                  />
                  <Text
                    style={[
                      type.small,
                      styles.mtXs,
                      { color: colors.textMuted },
                    ]}
                  >
                    {h.remaining_paise !== null && h.remaining_paise >= 0
                      ? `${money(h.remaining_paise)} left of ${money(
                          h.budget_paise,
                        )}`
                      : `${money(-(h.remaining_paise ?? 0))} over the ${money(
                          h.budget_paise,
                        )} budget`}
                  </Text>
                </>
              ) : (
                <Text style={[type.small, { color: colors.textFaint }]}>
                  No shared budget set. Add one in Settings.
                </Text>
              )}
              <Text
                style={[type.caption, styles.mtXs, { color: colors.textFaint }]}
              >
                {money(h.group_expense_paise)} group expenses ·{' '}
                {money(h.shared_paise)} shared payments
              </Text>
            </Card>
            <SectionHeader title="By member" />
            <Card padded={false} style={styles.listCard}>
              {h.by_member.map((m, i) => (
                <ListRow
                  key={m.member_id}
                  title={
                    m.member_id === g.my_member_id ? 'You' : m.display_name
                  }
                  left={<Avatar name={m.display_name} size={32} />}
                  right={<AmountText paise={m.total_paise} size="sm" muted />}
                  divider={i < h.by_member.length - 1}
                />
              ))}
            </Card>
            <SectionHeader
              title="Shared with the household"
              actionLabel={g.archived ? undefined : 'Share a payment'}
              onAction={g.archived ? undefined : () => setSharing(true)}
            />
            <Text
              style={[type.caption, styles.mb, { color: colors.textFaint }]}
            >
              Your payments are private unless you share them. Members see the
              amount, category and date — never notes unless you include them.
            </Text>
            {h.items.length === 0 ? (
              <EmptyState
                icon="inbox"
                title="Nothing shared this month"
                compact
              />
            ) : (
              <Card padded={false} style={styles.listCard}>
                {h.items.map((it, i) => (
                  <ListRow
                    key={it.id}
                    title={it.category_name ?? 'Uncategorised'}
                    subtitle={`${
                      it.is_mine ? 'You' : it.member_name
                    } · ${formatDate(it.occurred_at)}${
                      it.note ? ` · ${it.note}` : ''
                    }`}
                    left={<Avatar name={it.member_name} size={32} />}
                    right={
                      <View style={styles.rightCol}>
                        <AmountText
                          paise={it.amount_paise}
                          direction={it.direction}
                          size="sm"
                        />
                        {it.is_mine && it.transaction_id ? (
                          <Button
                            label="Make private"
                            size="sm"
                            variant="ghost"
                            onPress={() =>
                              mutate(
                                api =>
                                  api.groups.unshareTransaction(
                                    g.id,
                                    it.transaction_id!,
                                  ),
                                {
                                  success: 'Now private',
                                },
                              )
                            }
                          />
                        ) : null}
                      </View>
                    }
                    divider={i < h.items.length - 1}
                  />
                ))}
              </Card>
            )}
            <ShareTxSheet
              g={g}
              visible={sharing}
              sharedIds={
                new Set(
                  h.items
                    .map(x => x.transaction_id)
                    .filter((x): x is string => !!x),
                )
              }
              onClose={() => setSharing(false)}
            />
          </>
        )}
      </QueryView>
    </>
  );
}

function ShareTxSheet({
  g,
  visible,
  sharedIds,
  onClose,
}: {
  g: Group;
  visible: boolean;
  sharedIds: Set<string>;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const { colors } = useTheme();
  const [includeNote, setIncludeNote] = useState(false);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Share a payment"
      subtitle={g.name}
      tall
    >
      <SwitchRow
        title="Include the note"
        subtitle="Off by default. Notes can be personal."
        value={includeNote}
        onValueChange={setIncludeNote}
      />
      {visible ? (
        <ShareList
          sharedIds={sharedIds}
          onPick={async id => {
            const r = await mutate(
              api =>
                api.groups.shareTransaction(g.id, {
                  transaction_id: id,
                  include_note: includeNote,
                }),
              { success: 'Shared with the household' },
            );
            if (r) {
              onClose();
            }
          }}
        />
      ) : null}
      <Text style={[type.caption, styles.mt, { color: colors.textFaint }]}>
        You can make it private again any time.
      </Text>
    </Sheet>
  );
}

function ShareList({
  sharedIds,
  onPick,
}: {
  sharedIds: Set<string>;
  onPick: (id: string) => void;
}) {
  const q = useQuery(
    api =>
      api.listTransactions({ direction: 'out', status: 'success', limit: 40 }),
    [],
  );
  const items = useMemo(
    () =>
      (q.data?.items ?? []).filter(
        t => !sharedIds.has(t.id) && !t.merged_into_id,
      ),
    [q.data, sharedIds],
  );
  if (q.loading) {
    return <LoadingSkeleton hero={false} rows={4} />;
  }
  if (q.error && !q.data) {
    return <ErrorState error={q.error} onRetry={q.reload} compact />;
  }
  if (!items.length) {
    return <EmptyState icon="inbox" title="No payments to share" compact />;
  }
  return (
    <>
      {items.map(t => (
        <TxnRow
          key={t.id}
          t={t}
          showDate={formatDate(t.occurred_at)}
          onPress={() => onPick(t.id)}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  gap: { width: spacing.sm },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  headText: { flex: 1, marginLeft: spacing.md },
  avatars: { flexDirection: 'row' },
  overlap: { marginLeft: -8 },
  mt: { marginTop: spacing.lg },
  mtXs: { marginTop: spacing.xs },
  mb: { marginBottom: spacing.sm },
  listCard: { paddingHorizontal: spacing.lg, marginTop: spacing.md },
  rightCol: { alignItems: 'flex-end', gap: spacing.xs },
  bold: { fontWeight: '600' },
  dot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthRow: { marginTop: spacing.md, marginBottom: spacing.sm },
  center: { textAlign: 'center' },
});
