import React, { useMemo, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import type { Group, GroupExpense, Transfer } from '../../api/groups/types';
import {
  ActionTile,
  AmountText,
  Avatar,
  Badge,
  BigActionButton,
  Button,
  Card,
  Chip,
  ErrorState,
  InfoNote,
  ListRow,
  LoadingSkeleton,
  MoreOptions,
  PlainEmptyState,
  ProgressBar,
  QueryView,
  Screen,
  SectionHeader,
  Sheet,
  SwitchRow,
  TileGrid,
  TxnRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';
import {
  formatDate,
  istMonthKey,
  monthLabel,
  relativeTime,
  shiftMonth,
} from '../../utils/date';
import {
  ConfirmationBadge,
  GroupMark,
  useGroupWords,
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
  const { t } = useGroupWords();
  const group = useQuery(api => api.groups.get(params.id), [params.id]);
  const [settings, setSettings] = useState(false);
  return (
    <Screen
      back
      title={group.data?.name ?? t('grp.page.title')}
      subtitle={t('grp.page.sub')}
      guide={{
        key: 'group',
        autoOpen: true,
        steps: [
          { glyph: '🧾', text: t('grp.page.guide.1') },
          { glyph: '⚖️', text: t('grp.page.guide.2') },
          { glyph: '🤝', text: t('grp.page.guide.3') },
        ],
      }}
      refreshing={group.refreshing}
      onRefresh={group.refetch}
      right={
        group.data ? (
          <Button
            label={t('grp.page.settings')}
            size="sm"
            variant="outline"
            onPress={() => setSettings(true)}
            accessibilityHint={t('grp.page.settingsHint')}
            testID="group-settings"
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
  const w = useGroupWords();
  const t = w.t;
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
        title: t('grp.export.title', { name: g.name }),
        message: csv,
      });
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    }
  };

  const tabs: { value: Tab; label: string }[] = [
    ...(g.type === 'family'
      ? [{ value: 'household' as Tab, label: t('grp.tab.household') }]
      : []),
    { value: 'expenses', label: t('grp.tab.costs') },
    { value: 'balances', label: t('grp.tab.balances') },
    { value: 'activity', label: t('grp.tab.activity') },
  ];
  const bal = g.my_balance_paise;
  const canInvite = g.my_role !== 'member';
  const pending = g.pending_confirmation_count;

  return (
    <>
      <View style={styles.head}>
        <GroupMark letter={g.icon_letter} size={56} muted={g.archived} />
        <View style={styles.headText}>
          <View
            style={styles.avatars}
            accessible
            accessibilityLabel={t('grp.page.membersA11y', {
              people: w.people(g.member_count),
            })}
          >
            {g.members
              .filter(m => m.status === 'active')
              .slice(0, 6)
              .map((m, i) => (
                <View key={m.id} style={i ? styles.overlap : null}>
                  <Avatar
                    name={m.display_name}
                    size={32}
                    muted={!m.is_registered}
                  />
                </View>
              ))}
          </View>
          <Text
            style={[type.caption, styles.mtXs, { color: colors.textMuted }]}
          >
            {t('grp.page.meta', {
              type: w.typeLabel(g.type),
              people: w.people(g.member_count),
              amount: money(g.total_spend_paise, 'never'),
            })}
          </Text>
        </View>
      </View>

      {g.archived && <InfoNote tone="warning" text={t('grp.page.closed')} />}

      <Card
        variant="gold"
        style={styles.mt}
        accessibilityLabel={
          bal > 0
            ? t('grp.page.getBack', { amount: money(bal) })
            : bal < 0
            ? t('grp.page.youPay', { amount: money(-bal) })
            : `${t('grp.page.even')}. ${t('grp.page.evenSub')}`
        }
      >
        {bal === 0 ? (
          <>
            <Text style={[type.heading, { color: colors.text }]}>
              {t('grp.page.even')}
            </Text>
            <Text style={[type.body, { color: colors.textMuted }]}>
              {t('grp.page.evenSub')}
            </Text>
          </>
        ) : (
          <>
            <Text style={[type.lead, { color: colors.text }]}>
              {bal > 0 ? t('grp.list.getBack') : t('grp.list.youPay')}
            </Text>
            <AmountText
              paise={Math.abs(bal)}
              direction={bal > 0 ? 'in' : 'out'}
              size="large"
            />
          </>
        )}
      </Card>

      {!g.archived && (
        <>
          <BigActionButton
            glyph="＋"
            label={t('grp.page.add')}
            hint={t('grp.page.addHint')}
            onPress={() => setAdding(true)}
            testID="group-add-expense"
            style={styles.mt}
          />
          <TileGrid>
            <ActionTile
              glyph="💸"
              title={t('grp.page.paidBack')}
              subtitle={t('grp.page.paidBackSub')}
              onPress={() => setSettle({ s: null })}
              testID="group-settle"
            />
            {canInvite ? (
              <ActionTile
                glyph="📨"
                title={t('grp.page.invite')}
                subtitle={t('grp.page.inviteSub')}
                onPress={() => setInvite({ member: null })}
                testID="group-invite"
              />
            ) : null}
          </TileGrid>
        </>
      )}

      {pending > 0 && (
        <InfoNote
          tone="gold"
          text={t(
            pending === 1 ? 'grp.page.toCheck.one' : 'grp.page.toCheck.other',
            { n: pending },
          )}
        />
      )}

      <Text
        style={[type.label, styles.sectionsLabel, { color: colors.textMuted }]}
        accessibilityRole="header"
      >
        {t('grp.page.sections')}
      </Text>
      <View style={styles.tabs}>
        {tabs.map(o => (
          <Chip
            key={o.value}
            label={o.label}
            selected={tab === o.value}
            onPress={() => setTab(o.value)}
          />
        ))}
      </View>

      {tab === 'expenses' && (
        <ExpensesPanel
          g={g}
          onOpen={setViewing}
          onAdd={() => setAdding(true)}
        />
      )}
      {tab === 'balances' && (
        <BalancesPanel g={g} onSettle={tr => setSettle({ s: tr })} />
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
  const w = useGroupWords();
  const t = w.t;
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
    return g.archived ? (
      <PlainEmptyState glyph="🧾" title={t('grp.costs.noneClosed')} />
    ) : (
      <PlainEmptyState
        glyph="🧾"
        title={t('grp.costs.none')}
        body={t('grp.costs.noneBody')}
        actionLabel={t('grp.page.add')}
        actionGlyph="＋"
        onAction={onAdd}
        testID="group-costs-empty"
      />
    );
  }
  return (
    <Card padded={false} style={styles.listCard}>
      {feed.map((row, i) => {
        const divider = i < feed.length - 1;
        if (row.s) {
          const s = row.s;
          const date = formatDate(s.occurred_at);
          return (
            <ListRow
              key={s.id}
              title={t('grp.pb.title', {
                from: w.who(s.from_name, s.from_member_id === g.my_member_id),
                to:
                  s.to_member_id === g.my_member_id
                    ? t('grp.youLower')
                    : s.to_name,
              })}
              subtitle={
                s.note
                  ? t('grp.pb.subNote', { date, note: s.note })
                  : t('grp.pb.sub', { date })
              }
              left={
                <View style={[styles.dot, { borderColor: colors.moneyIn }]}>
                  <Text style={[type.bodyStrong, { color: colors.moneyIn }]}>
                    ✓
                  </Text>
                </View>
              }
              right={<AmountText paise={s.amount_paise} size="sm" muted />}
              divider={divider}
            />
          );
        }
        const e = row.e!;
        const mine = e.my_paid_paise - e.my_owed_paise;
        const date = formatDate(e.occurred_at);
        const payers = e.parts.filter(p => p.paid_paise > 0);
        const payer = payers[0];
        const sub =
          payers.length > 1
            ? t('grp.cost.manyPaid', { date })
            : t('grp.cost.paidBy', {
                date,
                who: payer
                  ? w.who(payer.member_name, payer.member_id === g.my_member_id)
                  : '—',
                amount: money(e.amount_paise),
              });
        const mineText =
          mine > 0
            ? t('grp.cost.youGet', { amount: money(mine) })
            : mine < 0
            ? t('grp.cost.yourPart', { amount: money(-mine) })
            : t('grp.cost.notYou');
        const needsMe = e.my_confirmation === 'pending';
        return (
          <ListRow
            key={e.id}
            title={e.description}
            subtitle={sub}
            left={<Avatar name={e.category_name ?? e.description} size={36} />}
            right={
              <View style={styles.rightCol}>
                <Text
                  style={[
                    type.small,
                    styles.bold,
                    {
                      color:
                        mine > 0
                          ? colors.moneyIn
                          : mine < 0
                          ? colors.moneyOut
                          : colors.textMuted,
                    },
                  ]}
                >
                  {mineText}
                </Text>
                {needsMe ? (
                  <Badge tone="warning" label={`⚠ ${t('grp.cost.check')}`} />
                ) : (
                  <ConfirmationBadge status={e.status} />
                )}
              </View>
            }
            chevron
            divider={divider}
            onPress={() => onOpen(e)}
            accessibilityLabel={[
              e.description,
              sub,
              mineText,
              needsMe ? t('grp.cost.check') : null,
            ]
              .filter(Boolean)
              .join('. ')}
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
  const w = useGroupWords();
  const t = w.t;
  const [simplify, setSimplify] = useState<boolean | undefined>(undefined);
  const q = useQuery(
    api => api.groups.getBalances(g.id, simplify),
    [g.id, simplify],
  );
  return (
    <QueryView query={q} skeleton={<LoadingSkeleton hero={false} rows={4} />}>
      {b => (
        <>
          <SectionHeader title={t('grp.bal.who')} />
          {b.transfers.length === 0 ? (
            <PlainEmptyState glyph="✅" title={t('grp.bal.allEven')} />
          ) : (
            <Card padded={false} style={styles.listCard}>
              {b.transfers.map((tr, i) => {
                const meFrom = tr.from_member_id === g.my_member_id;
                const meTo = tr.to_member_id === g.my_member_id;
                const from = w.who(tr.from_name, meFrom);
                const to = w.who(tr.to_name, meTo);
                return (
                  <ListRow
                    key={`${tr.from_member_id}-${tr.to_member_id}`}
                    title={t('grp.bal.row', { from, to })}
                    subtitle={money(tr.amount_paise)}
                    accessibilityLabel={t('grp.bal.rowA11y', {
                      from,
                      to,
                      amount: money(tr.amount_paise),
                    })}
                    left={<Avatar name={tr.from_name} size={36} />}
                    right={
                      !g.archived &&
                      (meFrom || meTo || g.my_role !== 'member') ? (
                        <Button
                          label={t('grp.bal.mark')}
                          size="sm"
                          variant="outline"
                          onPress={() => onSettle(tr)}
                          accessibilityHint={t('grp.bal.markHint', {
                            from,
                            to,
                          })}
                        />
                      ) : null
                    }
                    divider={i < b.transfers.length - 1}
                  />
                );
              })}
            </Card>
          )}
          <SectionHeader title={t('grp.bal.each')} />
          <Card padded={false} style={styles.listCard}>
            {b.members.map((m, i) => (
              <ListRow
                key={m.member_id}
                title={w.who(m.display_name, m.is_me)}
                subtitle={t('grp.bal.eachSub', {
                  paid: money(m.paid_paise + m.settled_paid_paise),
                  part: money(m.owed_paise),
                })}
                left={<Avatar name={m.display_name} size={36} />}
                right={
                  m.net_paise === 0 ? (
                    <Badge tone="neutral" label={t('grp.bal.even')} />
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
                        ? t('grp.bal.getsBack', { amount: money(m.net_paise) })
                        : t('grp.bal.needsPay', {
                            amount: money(-m.net_paise),
                          })}
                    </Text>
                  )
                }
                divider={i < b.members.length - 1}
              />
            ))}
          </Card>
          <MoreOptions initiallyOpen={b.simplified} testID="group-bal-more">
            <SwitchRow
              title={t('grp.bal.fewer')}
              subtitle={
                b.simplified ? t('grp.bal.fewerOn') : t('grp.bal.fewerOff')
              }
              value={b.simplified}
              onValueChange={v => {
                setSimplify(v);
                if (g.my_role !== 'member') {
                  mutate(
                    api => api.groups.update(g.id, { simplify_debts: v }),
                    { silentError: true },
                  );
                }
              }}
            />
          </MoreOptions>
        </>
      )}
    </QueryView>
  );
}

const ACTION_ICONS: Record<string, string> = {
  expense_added: '＋',
  expense_updated: '✏️',
  expense_deleted: '🗑',
  expense_confirmed: '✓',
  expense_disputed: '⚠',
  settlement_added: '💸',
  member_joined: '👋',
};

function ActivityPanel({ g }: { g: Group }) {
  const { colors } = useTheme();
  const { t } = useGroupWords();
  const q = useQuery(
    api => api.groups.listActivity(g.id, { limit: 100 }),
    [g.id],
  );
  return (
    <QueryView query={q} skeleton={<LoadingSkeleton hero={false} rows={5} />}>
      {page =>
        page.items.length === 0 ? (
          <PlainEmptyState glyph="🕘" title={t('grp.act.none')} />
        ) : (
          <>
            <Text style={[type.body, styles.mtS, { color: colors.textMuted }]}>
              {t('grp.act.hint')}
            </Text>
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
                        style={[
                          type.body,
                          {
                            color:
                              a.action === 'expense_disputed'
                                ? colors.moneyOut
                                : colors.goldLight,
                          },
                        ]}
                        allowFontScaling={false}
                      >
                        {ACTION_ICONS[a.action] ?? '•'}
                      </Text>
                    </View>
                  }
                  divider={i < page.items.length - 1}
                />
              ))}
            </Card>
          </>
        )
      }
    </QueryView>
  );
}

function HouseholdPanel({ g }: { g: Group }) {
  const { colors } = useTheme();
  const money = useMoney();
  const mutate = useMutate();
  const w = useGroupWords();
  const t = w.t;
  const [month, setMonth] = useState(istMonthKey(new Date()));
  const [sharing, setSharing] = useState(false);
  const q = useQuery(
    api => api.groups.getHousehold(g.id, month),
    [g.id, month],
  );
  return (
    <>
      <Text
        style={[
          type.heading,
          styles.center,
          styles.mtS,
          { color: colors.text },
        ]}
        accessibilityRole="header"
      >
        {monthLabel(month)}
      </Text>
      <View style={[styles.row, styles.monthRow]}>
        <Button
          label={t('grp.home.prev')}
          size="sm"
          variant="outline"
          onPress={() => setMonth(m => shiftMonth(m, -1))}
          style={styles.flex}
          testID="group-month-prev"
        />
        <View style={styles.gap} />
        <Button
          label={t('grp.home.next')}
          size="sm"
          variant="outline"
          onPress={() => setMonth(m => shiftMonth(m, 1))}
          style={styles.flex}
          testID="group-month-next"
        />
      </View>
      <QueryView query={q} skeleton={<LoadingSkeleton hero={false} rows={4} />}>
        {h => (
          <>
            <Card>
              <Text style={[type.body, { color: colors.textMuted }]}>
                {t('grp.home.spent')}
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
                    accessibilityLabel={t('grp.home.barA11y', {
                      spent: money(h.spent_paise),
                      budget: money(h.budget_paise),
                    })}
                  />
                  <Text
                    style={[type.body, styles.mtXs, { color: colors.text }]}
                  >
                    {h.remaining_paise !== null && h.remaining_paise >= 0
                      ? t('grp.home.left', {
                          left: money(h.remaining_paise),
                          budget: money(h.budget_paise),
                        })
                      : `⚠ ${t('grp.home.over', {
                          over: money(-(h.remaining_paise ?? 0)),
                          budget: money(h.budget_paise),
                        })}`}
                  </Text>
                </>
              ) : (
                <Text style={[type.body, { color: colors.textMuted }]}>
                  {t('grp.home.noBudget')}
                </Text>
              )}
              <Text
                style={[type.caption, styles.mtXs, { color: colors.textMuted }]}
              >
                {t('grp.home.split', {
                  costs: money(h.group_expense_paise),
                  shared: money(h.shared_paise),
                })}
              </Text>
            </Card>
            <SectionHeader title={t('grp.home.byPerson')} />
            <Card padded={false} style={styles.listCard}>
              {h.by_member.map((m, i) => (
                <ListRow
                  key={m.member_id}
                  title={w.who(m.display_name, m.member_id === g.my_member_id)}
                  left={<Avatar name={m.display_name} size={32} />}
                  right={<AmountText paise={m.total_paise} size="sm" muted />}
                  divider={i < h.by_member.length - 1}
                />
              ))}
            </Card>
            <SectionHeader title={t('grp.home.sharedTitle')} />
            <Text style={[type.body, styles.mb, { color: colors.textMuted }]}>
              {t('grp.home.privacy')}
            </Text>
            {g.archived ? null : (
              <BigActionButton
                glyph="🤝"
                variant="secondary"
                label={t('grp.home.shareBtn')}
                onPress={() => setSharing(true)}
                testID="group-share-payment"
              />
            )}
            {h.items.length === 0 ? (
              <PlainEmptyState glyph="🏠" title={t('grp.home.none')} />
            ) : (
              <Card padded={false} style={styles.listCard}>
                {h.items.map((it, i) => {
                  const who = w.who(it.member_name, it.is_mine);
                  const date = formatDate(it.occurred_at);
                  return (
                    <ListRow
                      key={it.id}
                      title={it.category_name ?? t('grp.home.noType')}
                      subtitle={
                        it.note
                          ? t('grp.home.itemSubNote', {
                              who,
                              date,
                              note: it.note,
                            })
                          : t('grp.home.itemSub', { who, date })
                      }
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
                              label={t('grp.home.makePrivate')}
                              size="sm"
                              variant="ghost"
                              onPress={() =>
                                mutate(
                                  api =>
                                    api.groups.unshareTransaction(
                                      g.id,
                                      it.transaction_id!,
                                    ),
                                  { success: t('grp.home.madePrivate') },
                                )
                              }
                            />
                          ) : null}
                        </View>
                      }
                      divider={i < h.items.length - 1}
                    />
                  );
                })}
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
  const { t } = useGroupWords();
  const [includeNote, setIncludeNote] = useState(false);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('grp.shareTx.title')}
      subtitle={g.name}
      tall
    >
      <SwitchRow
        title={t('grp.shareTx.note')}
        subtitle={t('grp.shareTx.noteSub')}
        value={includeNote}
        onValueChange={setIncludeNote}
      />
      <Text style={[type.lead, styles.mtS, { color: colors.text }]}>
        {t('grp.shareTx.pick')}
      </Text>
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
              { success: t('grp.shareTx.done') },
            );
            if (r) {
              onClose();
            }
          }}
        />
      ) : null}
      <Text style={[type.caption, styles.mt, { color: colors.textMuted }]}>
        {t('grp.shareTx.undo')}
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
  const { t } = useGroupWords();
  const q = useQuery(
    api =>
      api.listTransactions({ direction: 'out', status: 'success', limit: 40 }),
    [],
  );
  const items = useMemo(
    () =>
      (q.data?.items ?? []).filter(
        tx => !sharedIds.has(tx.id) && !tx.merged_into_id,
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
    return <PlainEmptyState glyph="📭" title={t('grp.shareTx.none')} />;
  }
  return (
    <>
      {items.map(tx => (
        <TxnRow
          key={tx.id}
          t={tx}
          showDate={formatDate(tx.occurred_at)}
          onPress={() => onPick(tx.id)}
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
  mtS: { marginTop: spacing.sm },
  mtXs: { marginTop: spacing.xs },
  mb: { marginBottom: spacing.md },
  listCard: { paddingHorizontal: spacing.lg, marginTop: spacing.md },
  rightCol: { alignItems: 'flex-end', gap: spacing.xs, maxWidth: 170 },
  bold: { fontWeight: '600' },
  dot: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionsLabel: { marginTop: spacing.xl, marginBottom: spacing.sm },
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    minHeight: MIN_TOUCH,
  },
  monthRow: { marginTop: spacing.sm, marginBottom: spacing.md },
  center: { textAlign: 'center' },
});
