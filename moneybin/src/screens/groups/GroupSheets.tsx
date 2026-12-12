import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type {
  Group,
  GroupExpense,
  GroupMember,
  Transfer,
} from '../../api/groups/types';
import {
  AmountText,
  Avatar,
  Badge,
  Button,
  Chip,
  InfoNote,
  KeyValue,
  ListRow,
  Sheet,
  SwitchRow,
  TextField,
} from '../../components';
import { useMutate } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { ConfirmSheet } from '../shared/Pickers';
import { ConfirmationBadge, shareInvite, useMoney } from './common';

const METHOD_LABEL = {
  equal: 'Split equally',
  exact: 'Exact amounts',
  percent: 'By percentage',
  shares: 'By shares',
} as const;

/** Expense detail: who paid / who owes, plus Confirm / Dispute and Edit / Delete. */
export function ExpenseDetailSheet({
  group,
  expense,
  onClose,
  onEdit,
}: {
  group: Group;
  expense: GroupExpense | null;
  onClose: () => void;
  onEdit: (e: GroupExpense) => void;
}) {
  const mutate = useMutate();
  const { colors } = useTheme();
  const money = useMoney();
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setDisputing(false);
    setReason('');
  }, [expense?.id]);
  if (!expense) {
    return null;
  }
  const e = expense;
  const needsMe =
    e.my_confirmation === 'pending' || e.my_confirmation === 'disputed';
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };
  return (
    <>
      <Sheet
        visible={!deleting}
        onClose={onClose}
        title={e.description}
        subtitle={`${formatDateTime(e.occurred_at)} · added by ${
          e.created_by_name
        }`}
        tall
      >
        <View style={styles.amountRow}>
          <AmountText paise={e.amount_paise} size="large" />
          <ConfirmationBadge status={e.status} />
        </View>
        <Text style={[type.small, { color: colors.textMuted }]}>
          {METHOD_LABEL[e.split_method]}
          {e.category_name ? ` · ${e.category_name}` : ''}
          {e.transaction_id ? ' · from your payment' : ''}
        </Text>
        {e.note ? (
          <Text style={[type.body, styles.mtSm, { color: colors.text }]}>
            {e.note}
          </Text>
        ) : null}
        <View style={styles.parts}>
          {e.parts.map(p => (
            <View key={p.member_id} style={styles.partRow}>
              <Avatar name={p.member_name} size={30} />
              <View style={styles.partText}>
                <Text
                  style={[type.body, { color: colors.text }]}
                  numberOfLines={1}
                >
                  {p.member_id === group.my_member_id ? 'You' : p.member_name}
                </Text>
                <Text style={[type.caption, { color: colors.textMuted }]}>
                  {[
                    p.paid_paise > 0 ? `paid ${money(p.paid_paise)}` : null,
                    p.owed_paise > 0 ? `share ${money(p.owed_paise)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {p.dispute_reason ? (
                  <Text style={[type.caption, { color: colors.moneyOut }]}>
                    “{p.dispute_reason}”
                  </Text>
                ) : null}
              </View>
              {p.confirmation === 'pending' && (
                <Badge tone="warning" label="Pending" />
              )}
              {p.confirmation === 'disputed' && (
                <Badge tone="out" label="Disputed" />
              )}
              {p.confirmation === 'confirmed' && (
                <Badge tone="in" label="✓ Confirmed" />
              )}
            </View>
          ))}
        </View>

        {needsMe && !disputing && (
          <>
            <InfoNote
              tone="gold"
              text={`${e.created_by_name} says your share is ${money(
                e.my_owed_paise,
              )}. Confirm it, or dispute it so they can correct it.`}
            />
            <View style={styles.row}>
              <Button
                label="Confirm"
                icon="check"
                loading={busy}
                style={styles.flex}
                onPress={() =>
                  act(() =>
                    mutate(api => api.groups.confirmExpense(group.id, e.id), {
                      success: 'Confirmed',
                    }).then(r => r && onClose()),
                  )
                }
              />
              <View style={styles.gap} />
              <Button
                label="Dispute"
                variant="outline"
                style={styles.flex}
                onPress={() => setDisputing(true)}
              />
            </View>
          </>
        )}
        {disputing && (
          <>
            <TextField
              label="What's wrong?"
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. I wasn't at dinner"
              maxLength={500}
              multiline
            />
            <Button
              label="Send dispute"
              variant="danger"
              disabled={!reason.trim()}
              loading={busy}
              onPress={() =>
                act(() =>
                  mutate(
                    api =>
                      api.groups.disputeExpense(group.id, e.id, reason.trim()),
                    {
                      success: `${e.created_by_name} will be asked to correct it`,
                    },
                  ).then(r => r && onClose()),
                )
              }
            />
            <Button
              label="Cancel"
              variant="ghost"
              onPress={() => setDisputing(false)}
            />
          </>
        )}
        {e.can_edit && (
          <View style={[styles.row, styles.mt]}>
            <Button
              label="Edit"
              variant="outline"
              style={styles.flex}
              onPress={() => onEdit(e)}
            />
            <View style={styles.gap} />
            <Button
              label="Delete"
              variant="ghost"
              style={styles.flex}
              onPress={() => setDeleting(true)}
            />
          </View>
        )}
        <Text style={[type.caption, styles.mt, { color: colors.textFaint }]}>
          Every change is recorded in the group's activity.
        </Text>
      </Sheet>
      <ConfirmSheet
        visible={deleting}
        onClose={() => setDeleting(false)}
        title="Delete this expense?"
        body={`“${e.description}” will be removed from everyone's balances. ${
          e.transaction_id
            ? 'Your payment will count in full in your reports again.'
            : ''
        }`}
        confirmLabel="Delete expense"
        danger
        loading={busy}
        onConfirm={() =>
          act(() =>
            mutate(api => api.groups.deleteExpense(group.id, e.id), {
              success: 'Expense deleted',
            }).then(() => {
              setDeleting(false);
              onClose();
            }),
          )
        }
      />
    </>
  );
}

/** Record a (partial) payment between two members. */
export function SettleUpSheet({
  group,
  visible,
  onClose,
  suggestion,
}: {
  group: Group;
  visible: boolean;
  onClose: () => void;
  suggestion?: Transfer | null;
}) {
  const mutate = useMutate();
  const { colors } = useTheme();
  const money = useMoney();
  const active = group.members;
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) {
      setFrom(suggestion?.from_member_id ?? group.my_member_id);
      setTo(suggestion?.to_member_id ?? null);
      setAmountText(suggestion ? paiseToInput(suggestion.amount_paise) : '');
      setNote('');
    }
  }, [visible, suggestion, group.my_member_id]);
  const amount = parseRupeesToPaise(amountText) ?? 0;
  const isAdmin = group.my_role !== 'member';
  const involvesMe = from === group.my_member_id || to === group.my_member_id;
  const err =
    from && to && from === to
      ? 'Pick two different people'
      : from && to && !involvesMe && !isAdmin
      ? 'You can only record payments you made or received'
      : null;
  const label = (m: GroupMember) => (m.is_me ? 'You' : m.display_name);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Settle up"
      subtitle={group.name}
    >
      <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
        Who paid
      </Text>
      <View style={styles.chips}>
        {active.map(m => (
          <Chip
            key={m.id}
            label={label(m)}
            selected={from === m.id}
            onPress={() => setFrom(m.id)}
          />
        ))}
      </View>
      <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
        Who received
      </Text>
      <View style={styles.chips}>
        {active.map(m => (
          <Chip
            key={m.id}
            label={label(m)}
            selected={to === m.id}
            onPress={() => setTo(m.id)}
          />
        ))}
      </View>
      <TextField
        label="Amount"
        value={amountText}
        onChangeText={setAmountText}
        keyboardType="decimal-pad"
        prefix="₹"
        placeholder="0"
        hint={
          suggestion
            ? `Full balance is ${money(
                suggestion.amount_paise,
              )} — partial payments are fine.`
            : 'Partial payments are fine.'
        }
        error={err}
      />
      <TextField
        label="Note (optional)"
        value={note}
        onChangeText={setNote}
        placeholder="e.g. UPI, cash"
        maxLength={500}
      />
      <Button
        label="Record payment"
        disabled={!from || !to || amount <= 0 || !!err}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          const r = await mutate(
            api =>
              api.groups.addSettlement(group.id, {
                from_member_id: from!,
                to_member_id: to!,
                amount_paise: amount,
                note: note.trim() || null,
              }),
            { success: 'Payment recorded' },
          );
          setBusy(false);
          if (r) {
            onClose();
          }
        }}
      />
      <Text style={[type.caption, styles.mtSm, { color: colors.textFaint }]}>
        This records a payment in the group only. It doesn't move money.
      </Text>
    </Sheet>
  );
}

/** Invite: an open link, or a link that binds to a specific placeholder member. */
export function InviteSheet({
  group,
  visible,
  onClose,
  memberId,
}: {
  group: Group;
  visible: boolean;
  onClose: () => void;
  memberId?: string | null;
}) {
  const mutate = useMutate();
  const { colors } = useTheme();
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) {
      setTarget(memberId ?? null);
    }
  }, [visible, memberId]);
  const placeholders = group.members.filter(
    m => !m.is_registered && m.status === 'active',
  );
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Invite to group"
      subtitle="They can join from the link, even before installing MoneyTrack."
    >
      {placeholders.length > 0 && (
        <>
          <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
            Invite as
          </Text>
          <View style={styles.chips}>
            <Chip
              label="New member"
              selected={target === null}
              onPress={() => setTarget(null)}
            />
            {placeholders.map(m => (
              <Chip
                key={m.id}
                label={m.display_name}
                selected={target === m.id}
                onPress={() => setTarget(m.id)}
              />
            ))}
          </View>
          <Text style={[type.caption, styles.mb, { color: colors.textFaint }]}>
            Choosing a name links their existing expenses and balance to their
            account when they join.
          </Text>
        </>
      )}
      <InfoNote text="Anyone with an open link can join while it's valid (14 days). Share it only with the people you mean." />
      <Button
        label="Create & share link"
        icon="arrowUp"
        loading={busy}
        style={styles.mt}
        onPress={async () => {
          setBusy(true);
          const inv = await mutate(api =>
            api.groups.createInvite(group.id, { member_id: target }),
          );
          if (inv) {
            try {
              await shareInvite(inv, group.name);
            } catch {
              // share sheet dismissed / unavailable: the invite still exists
            }
            onClose();
          }
          setBusy(false);
        }}
      />
    </Sheet>
  );
}

/** Group settings: rename, simplify debts, household budget, members, archive, export. */
export function GroupSettingsSheet({
  group,
  visible,
  onClose,
  onInvite,
  onExport,
  onLeft,
}: {
  group: Group;
  visible: boolean;
  onClose: () => void;
  onInvite: (memberId: string | null) => void;
  onExport: () => void;
  onLeft: () => void;
}) {
  const mutate = useMutate();
  const { colors } = useTheme();
  const money = useMoney();
  const [name, setName] = useState(group.name);
  const [budget, setBudget] = useState('');
  const [newMember, setNewMember] = useState('');
  const [confirm, setConfirm] = useState<
    null | 'archive' | 'leave' | { remove: GroupMember }
  >(null);
  useEffect(() => {
    if (visible) {
      setName(group.name);
      setBudget(
        group.monthly_budget_paise
          ? paiseToInput(group.monthly_budget_paise)
          : '',
      );
      setNewMember('');
    }
  }, [visible, group.name, group.monthly_budget_paise]);
  const admin = group.my_role !== 'member';
  const budgetPaise = budget.trim() ? parseRupeesToPaise(budget) : null;
  const save = (patch: Parameters<typeof mutate>[0]) =>
    mutate(patch, { success: 'Saved' });
  const me = group.members.find(m => m.is_me);
  return (
    <>
      <Sheet
        visible={visible && !confirm}
        onClose={onClose}
        title="Group settings"
        tall
      >
        {admin && (
          <>
            <TextField
              label="Name"
              value={name}
              onChangeText={setName}
              maxLength={120}
              right={
                <Button
                  label="Save"
                  size="sm"
                  variant="ghost"
                  disabled={!name.trim() || name.trim() === group.name}
                  onPress={() =>
                    save(api =>
                      api.groups.update(group.id, { name: name.trim() }),
                    )
                  }
                />
              }
            />
            <SwitchRow
              title="Simplify debts"
              subtitle="Fewest payments to settle everyone, instead of person-to-person balances."
              value={group.simplify_debts}
              onValueChange={v =>
                save(api => api.groups.update(group.id, { simplify_debts: v }))
              }
            />
            {group.type === 'family' && (
              <TextField
                label="Monthly household budget"
                value={budget}
                onChangeText={setBudget}
                keyboardType="decimal-pad"
                prefix="₹"
                placeholder="No limit"
                error={
                  budget.trim() && (!budgetPaise || budgetPaise <= 0)
                    ? 'Enter an amount like 60000'
                    : null
                }
                right={
                  <Button
                    label="Save"
                    size="sm"
                    variant="ghost"
                    disabled={
                      !!budget.trim() && (!budgetPaise || budgetPaise <= 0)
                    }
                    onPress={() =>
                      save(api =>
                        api.groups.update(group.id, {
                          monthly_budget_paise: budgetPaise,
                        }),
                      )
                    }
                  />
                }
              />
            )}
          </>
        )}
        <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
          Members
        </Text>
        {group.members
          .filter(m => m.status === 'active')
          .map((m, i, arr) => (
            <ListRow
              key={m.id}
              title={m.is_me ? `${m.display_name} (you)` : m.display_name}
              subtitle={[
                m.role === 'owner'
                  ? 'Owner'
                  : m.role === 'admin'
                  ? 'Admin'
                  : null,
                m.is_registered ? 'On MoneyTrack' : 'Not joined yet',
                m.balance_paise ? `balance ${money(m.balance_paise)}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              left={
                <Avatar
                  name={m.display_name}
                  size={36}
                  muted={!m.is_registered}
                />
              }
              right={
                admin && !m.is_me && m.role !== 'owner' ? (
                  <View style={styles.memberActions}>
                    {!m.is_registered && (
                      <Button
                        label="Invite"
                        size="sm"
                        variant="ghost"
                        onPress={() => onInvite(m.id)}
                      />
                    )}
                    {group.my_role === 'owner' && m.is_registered && (
                      <Button
                        label={
                          m.role === 'admin' ? 'Make member' : 'Make admin'
                        }
                        size="sm"
                        variant="ghost"
                        onPress={() =>
                          save(api =>
                            api.groups.updateMember(group.id, m.id, {
                              role: m.role === 'admin' ? 'member' : 'admin',
                            }),
                          )
                        }
                      />
                    )}
                    <Button
                      label="Remove"
                      size="sm"
                      variant="ghost"
                      onPress={() => setConfirm({ remove: m })}
                    />
                  </View>
                ) : null
              }
              divider={i < arr.length - 1}
            />
          ))}
        {admin && !group.archived && (
          <TextField
            value={newMember}
            onChangeText={setNewMember}
            placeholder="Add someone by name"
            autoCapitalize="words"
            right={
              <Button
                label="Add"
                size="sm"
                variant="ghost"
                disabled={!newMember.trim()}
                onPress={async () => {
                  const r = await mutate(
                    api =>
                      api.groups.addMember(group.id, {
                        display_name: newMember.trim(),
                      }),
                    { success: `${newMember.trim()} added` },
                  );
                  if (r) {
                    setNewMember('');
                  }
                }}
              />
            }
          />
        )}
        <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
          Report
        </Text>
        <Button
          label="Export CSV report"
          variant="outline"
          onPress={onExport}
        />
        <KeyValue label="Created" value={formatDateTime(group.created_at)} />
        {admin && (
          <Button
            label={group.archived ? 'Unarchive group' : 'Archive group'}
            variant="ghost"
            style={styles.mt}
            onPress={() =>
              group.archived
                ? save(api => api.groups.update(group.id, { archived: false }))
                : setConfirm('archive')
            }
          />
        )}
        {me && me.role !== 'owner' && (
          <Button
            label="Leave group"
            variant="ghost"
            onPress={() => setConfirm('leave')}
          />
        )}
      </Sheet>
      <ConfirmSheet
        visible={!!confirm}
        onClose={() => setConfirm(null)}
        title={
          confirm === 'archive'
            ? 'Archive this group?'
            : confirm === 'leave'
            ? 'Leave this group?'
            : `Remove ${
                typeof confirm === 'object' && confirm
                  ? confirm.remove.display_name
                  : ''
              }?`
        }
        body={
          confirm === 'archive'
            ? 'Archived groups are read-only and hidden from your list. You can unarchive any time.'
            : confirm === 'leave'
            ? 'You can leave once your balance is settled. You will lose access to this group.'
            : 'They can be removed once their balance is settled. Their past expenses stay in the history.'
        }
        confirmLabel={
          confirm === 'archive'
            ? 'Archive'
            : confirm === 'leave'
            ? 'Leave'
            : 'Remove'
        }
        danger={confirm !== 'archive'}
        onConfirm={async () => {
          const c = confirm;
          setConfirm(null);
          if (c === 'archive') {
            await save(api => api.groups.update(group.id, { archived: true }));
            onClose();
          } else if (c === 'leave' && me) {
            const r = await mutate(
              api => api.groups.removeMember(group.id, me.id),
              {
                success: `You left ${group.name}`,
              },
            );
            if (r !== undefined) {
              onClose();
              onLeft();
            }
          } else if (c && typeof c === 'object') {
            await mutate(
              api => api.groups.removeMember(group.id, c.remove.id),
              {
                success: `${c.remove.display_name} removed`,
              },
            );
          }
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  gap: { width: spacing.md },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  mb: { marginBottom: spacing.md },
  label: { marginTop: spacing.lg, marginBottom: spacing.sm },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  parts: { marginTop: spacing.lg, marginBottom: spacing.md },
  partRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  partText: { flex: 1, marginLeft: spacing.md },
  memberActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    maxWidth: 190,
  },
});
