import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type {
  Group,
  GroupExpense,
  GroupMember,
  SplitMethod,
  Transfer,
} from '../../api/groups/types';
import type { StringKey } from '../../i18n';
import {
  AmountText,
  Avatar,
  Badge,
  BigActionButton,
  Button,
  Chip,
  InfoNote,
  KeyValue,
  ListRow,
  MoreOptions,
  Sheet,
  SwitchRow,
  TextField,
} from '../../components';
import { useMutate } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { ConfirmSheet } from '../shared/Pickers';
import {
  ConfirmationBadge,
  shareInvite,
  useGroupWords,
  useMoney,
} from './common';

const METHOD_KEY: Record<SplitMethod, StringKey> = {
  equal: 'grp.det.m.equal',
  exact: 'grp.det.m.exact',
  percent: 'grp.det.m.percent',
  shares: 'grp.det.m.shares',
};

/** One cost: who paid / each part, "Is that right?" (OK / something is wrong), change / delete. */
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
  const w = useGroupWords();
  const t = w.t;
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
        subtitle={t('grp.det.sub', {
          date: formatDateTime(e.occurred_at),
          name: e.created_by_name,
        })}
        tall
      >
        <View style={styles.amountRow}>
          <AmountText paise={e.amount_paise} size="large" />
          <ConfirmationBadge status={e.status} />
        </View>
        <Text style={[type.body, { color: colors.textMuted }]}>
          {[
            t(METHOD_KEY[e.split_method]),
            e.category_name,
            e.transaction_id ? t('grp.det.fromPay') : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {e.note ? (
          <Text style={[type.body, styles.mtSm, { color: colors.text }]}>
            {e.note}
          </Text>
        ) : null}
        <View style={styles.parts}>
          {e.parts.map(p => {
            const name = w.who(
              p.member_name,
              p.member_id === group.my_member_id,
            );
            const line = [
              p.paid_paise > 0
                ? t('grp.det.paid', { amount: money(p.paid_paise) })
                : null,
              p.owed_paise > 0
                ? t('grp.det.part', { amount: money(p.owed_paise) })
                : null,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <View
                key={p.member_id}
                style={styles.partRow}
                accessible
                accessibilityLabel={[
                  name,
                  line,
                  p.confirmation === 'pending'
                    ? t('grp.det.p.pending')
                    : p.confirmation === 'disputed'
                    ? t('grp.det.p.disputed')
                    : p.confirmation === 'confirmed'
                    ? t('grp.det.p.confirmed')
                    : null,
                ]
                  .filter(Boolean)
                  .join('. ')}
              >
                <Avatar name={p.member_name} size={32} />
                <View style={styles.partText}>
                  <Text
                    style={[type.body, { color: colors.text }]}
                    numberOfLines={2}
                  >
                    {name}
                  </Text>
                  <Text style={[type.caption, { color: colors.textMuted }]}>
                    {line}
                  </Text>
                  {p.dispute_reason ? (
                    <Text style={[type.caption, { color: colors.moneyOut }]}>
                      “{p.dispute_reason}”
                    </Text>
                  ) : null}
                </View>
                {p.confirmation === 'pending' && (
                  <Badge tone="warning" label={t('grp.det.p.pending')} />
                )}
                {p.confirmation === 'disputed' && (
                  <Badge tone="out" label={t('grp.det.p.disputed')} />
                )}
                {p.confirmation === 'confirmed' && (
                  <Badge tone="in" label={t('grp.det.p.confirmed')} />
                )}
              </View>
            );
          })}
        </View>

        {needsMe && !disputing && (
          <>
            <Text style={[type.lead, styles.mb, { color: colors.text }]}>
              {t('grp.det.askMe', {
                name: e.created_by_name,
                amount: money(e.my_owed_paise),
              })}
            </Text>
            <BigActionButton
              glyph="check"
              label={t('grp.det.yes')}
              loading={busy}
              testID="expense-confirm"
              onPress={() =>
                act(() =>
                  mutate(api => api.groups.confirmExpense(group.id, e.id), {
                    success: t('grp.det.toastYes'),
                  }).then(r => r && onClose()),
                )
              }
            />
            <BigActionButton
              glyph="close"
              variant="secondary"
              label={t('grp.det.no')}
              style={styles.mtSm}
              onPress={() => setDisputing(true)}
              testID="expense-dispute"
            />
          </>
        )}
        {disputing && (
          <>
            <TextField
              label={t('grp.det.whatWrong')}
              value={reason}
              onChangeText={setReason}
              placeholder={t('grp.det.whatWrongPh')}
              maxLength={500}
              multiline
              testID="expense-dispute-reason"
            />
            <BigActionButton
              glyph="inbox"
              label={t('grp.det.send', { name: e.created_by_name })}
              variant="danger"
              disabled={!reason.trim()}
              loading={busy}
              testID="expense-dispute-send"
              onPress={() =>
                act(() =>
                  mutate(
                    api =>
                      api.groups.disputeExpense(group.id, e.id, reason.trim()),
                    {
                      success: t('grp.det.sentToast', {
                        name: e.created_by_name,
                      }),
                    },
                  ).then(r => r && onClose()),
                )
              }
            />
            <Button
              label={t('grp.cancel')}
              variant="ghost"
              onPress={() => setDisputing(false)}
              style={styles.mtSm}
            />
          </>
        )}
        {e.can_edit && (
          <View style={styles.mt}>
            <Button
              label={t('grp.det.edit')}
              variant="outline"
              onPress={() => onEdit(e)}
              testID="expense-edit"
            />
            <Button
              label={t('grp.det.delete')}
              variant="ghost"
              style={styles.mtSm}
              onPress={() => setDeleting(true)}
              testID="expense-delete"
            />
          </View>
        )}
        <Text style={[type.caption, styles.mt, { color: colors.textMuted }]}>
          {t('grp.det.history')}
        </Text>
      </Sheet>
      <ConfirmSheet
        visible={deleting}
        onClose={() => setDeleting(false)}
        title={t('grp.det.delQ')}
        body={t(
          e.transaction_id ? 'grp.det.delBodyLinked' : 'grp.det.delBody',
          {
            what: e.description,
          },
        )}
        confirmLabel={t('grp.det.delYes')}
        danger
        loading={busy}
        onConfirm={() =>
          act(() =>
            mutate(api => api.groups.deleteExpense(group.id, e.id), {
              success: t('grp.det.delToast'),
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

/** "Someone paid back": write down a (part) payment between two people in the group. */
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
  const w = useGroupWords();
  const t = w.t;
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
      ? t('grp.pay.same')
      : from && to && !involvesMe && !isAdmin
      ? t('grp.pay.notYou')
      : null;
  const label = (m: GroupMember) => w.who(m.display_name, m.is_me);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('grp.pay.title')}
      subtitle={group.name}
      tall
      footer={
        <BigActionButton
          glyph="check"
          label={t('grp.pay.save')}
          disabled={!from || !to || amount <= 0 || !!err}
          loading={busy}
          testID="settle-save"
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
              { success: t('grp.pay.toast') },
            );
            setBusy(false);
            if (r) {
              onClose();
            }
          }}
        />
      }
    >
      <Text style={[type.bodyStrong, styles.label, { color: colors.text }]}>
        1. {t('grp.pay.who')}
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
      <Text style={[type.bodyStrong, styles.label, { color: colors.text }]}>
        2. {t('grp.pay.to')}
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
      <Text style={[type.bodyStrong, styles.label, { color: colors.text }]}>
        3. {t('grp.pay.amount')}
      </Text>
      <TextField
        label={t('grp.exp.amount')}
        value={amountText}
        onChangeText={setAmountText}
        keyboardType="decimal-pad"
        prefix="₹"
        placeholder="0"
        hint={
          suggestion
            ? t('grp.pay.hintFull', { amount: money(suggestion.amount_paise) })
            : t('grp.pay.hint')
        }
        error={err}
        testID="settle-amount"
      />
      <TextField
        label={t('grp.pay.note')}
        value={note}
        onChangeText={setNote}
        placeholder={t('grp.pay.notePh')}
        maxLength={500}
      />
      <InfoNote text={t('grp.pay.noMove')} />
    </Sheet>
  );
}

/** Invite: an open link, or a link for someone already in the group by name. */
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
  const { t } = useGroupWords();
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
      title={t('grp.inv.title')}
      subtitle={t('grp.inv.sub')}
      footer={
        <BigActionButton
          glyph="upload"
          label={t('grp.inv.send')}
          hint={t('grp.inv.sendHint')}
          loading={busy}
          testID="invite-send"
          onPress={async () => {
            setBusy(true);
            const inv = await mutate(api =>
              api.groups.createInvite(group.id, { member_id: target }),
            );
            if (inv) {
              try {
                await shareInvite(inv, group.name, t);
              } catch {
                // share sheet dismissed / unavailable: the invite still exists
              }
              onClose();
            }
            setBusy(false);
          }}
        />
      }
    >
      {placeholders.length > 0 && (
        <>
          <Text style={[type.bodyStrong, styles.label, { color: colors.text }]}>
            {t('grp.inv.asQ')}
          </Text>
          <View style={styles.chips}>
            <Chip
              label={t('grp.inv.new')}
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
          <Text style={[type.body, styles.mb, { color: colors.textMuted }]}>
            {t('grp.inv.asHint')}
          </Text>
        </>
      )}
      <InfoNote tone="warning" text={t('grp.inv.warn')} />
    </Sheet>
  );
}

/**
 * Group settings: name, home budget, people (invite / manager / remove, add by name);
 * rare things — fewer payments, report, started on, close / reopen, leave — under More options.
 */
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
  const w = useGroupWords();
  const t = w.t;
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
  const budgetBad = !!budget.trim() && (!budgetPaise || budgetPaise <= 0);
  const save = (patch: Parameters<typeof mutate>[0]) =>
    mutate(patch, { success: t('grp.set.saved') });
  const me = group.members.find(m => m.is_me);
  const removeName =
    typeof confirm === 'object' && confirm ? confirm.remove.display_name : '';
  return (
    <>
      <Sheet
        visible={visible && !confirm}
        onClose={onClose}
        title={t('grp.set.title')}
        subtitle={group.name}
        tall
      >
        {admin && (
          <>
            <TextField
              label={t('grp.set.name')}
              value={name}
              onChangeText={setName}
              maxLength={120}
              testID="group-set-name"
            />
            <Button
              label={t('grp.set.saveName')}
              variant="outline"
              disabled={!name.trim() || name.trim() === group.name}
              onPress={() =>
                save(api => api.groups.update(group.id, { name: name.trim() }))
              }
            />
            {group.type === 'family' && (
              <>
                <TextField
                  label={t('grp.set.budget')}
                  value={budget}
                  onChangeText={setBudget}
                  keyboardType="decimal-pad"
                  prefix="₹"
                  placeholder={t('grp.set.budgetPh')}
                  error={budgetBad ? t('grp.set.budgetBad') : null}
                />
                <Button
                  label={t('grp.set.saveBudget')}
                  variant="outline"
                  disabled={budgetBad}
                  onPress={() =>
                    save(api =>
                      api.groups.update(group.id, {
                        monthly_budget_paise: budgetPaise,
                      }),
                    )
                  }
                />
              </>
            )}
          </>
        )}
        <Text
          style={[type.label, styles.label, { color: colors.textMuted }]}
          accessibilityRole="header"
        >
          {t('grp.set.people')}
        </Text>
        {group.members
          .filter(m => m.status === 'active')
          .map((m, i, arr) => (
            <View key={m.id}>
              <ListRow
                title={
                  m.is_me
                    ? t('grp.set.you', { name: m.display_name })
                    : m.display_name
                }
                subtitle={[
                  m.role === 'owner'
                    ? t('grp.set.owner')
                    : m.role === 'admin'
                    ? t('grp.set.admin')
                    : null,
                  m.is_registered ? t('grp.set.onApp') : t('grp.set.notJoined'),
                  m.balance_paise > 0
                    ? t('grp.bal.getsBack', { amount: money(m.balance_paise) })
                    : m.balance_paise < 0
                    ? t('grp.bal.needsPay', { amount: money(-m.balance_paise) })
                    : null,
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
                divider={
                  !(admin && !m.is_me && m.role !== 'owner') &&
                  i < arr.length - 1
                }
              />
              {admin && !m.is_me && m.role !== 'owner' ? (
                <View style={styles.memberActions}>
                  {!m.is_registered && (
                    <Button
                      label={t('grp.set.invite')}
                      size="sm"
                      variant="outline"
                      onPress={() => onInvite(m.id)}
                      accessibilityHint={t('grp.set.inviteA11y', {
                        name: m.display_name,
                      })}
                    />
                  )}
                  {group.my_role === 'owner' && m.is_registered && (
                    <Button
                      label={
                        m.role === 'admin'
                          ? t('grp.set.makeMember')
                          : t('grp.set.makeAdmin')
                      }
                      size="sm"
                      variant="outline"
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
                    label={t('grp.set.remove')}
                    size="sm"
                    variant="ghost"
                    onPress={() => setConfirm({ remove: m })}
                    accessibilityHint={t('grp.set.removeA11y', {
                      name: m.display_name,
                    })}
                  />
                </View>
              ) : null}
            </View>
          ))}
        {admin && !group.archived && (
          <>
            <TextField
              label={t('grp.set.addName')}
              value={newMember}
              onChangeText={setNewMember}
              placeholder={t('grp.new.typeNamePh')}
              autoCapitalize="words"
              testID="group-set-add-name"
            />
            <Button
              label={t('grp.new.add')}
              variant="outline"
              disabled={!newMember.trim()}
              testID="group-set-add"
              onPress={async () => {
                const n = newMember.trim();
                const r = await mutate(
                  api => api.groups.addMember(group.id, { display_name: n }),
                  { success: t('grp.set.added', { name: n }) },
                );
                if (r) {
                  setNewMember('');
                }
              }}
            />
          </>
        )}
        <MoreOptions initiallyOpen={group.archived} testID="group-set-more">
          {admin && (
            <SwitchRow
              title={t('grp.bal.fewer')}
              subtitle={t('grp.set.fewerSub')}
              value={group.simplify_debts}
              onValueChange={v =>
                save(api => api.groups.update(group.id, { simplify_debts: v }))
              }
            />
          )}
          <Button
            label={t('grp.set.export')}
            variant="outline"
            onPress={onExport}
            accessibilityHint={t('grp.set.exportHint')}
            testID="group-export"
          />
          <Text
            style={[type.caption, styles.mtSm, { color: colors.textMuted }]}
          >
            {t('grp.set.exportHint')}
          </Text>
          <KeyValue
            label={t('grp.set.created')}
            value={formatDateTime(group.created_at)}
          />
          {admin && (
            <Button
              label={group.archived ? t('grp.set.reopen') : t('grp.set.close')}
              variant="outline"
              style={styles.mt}
              testID="group-archive"
              onPress={() =>
                group.archived
                  ? save(api =>
                      api.groups.update(group.id, { archived: false }),
                    )
                  : setConfirm('archive')
              }
            />
          )}
          {me && me.role !== 'owner' && (
            <Button
              label={t('grp.set.leave')}
              variant="ghost"
              style={styles.mtSm}
              onPress={() => setConfirm('leave')}
              testID="group-leave"
            />
          )}
        </MoreOptions>
      </Sheet>
      <ConfirmSheet
        visible={!!confirm}
        onClose={() => setConfirm(null)}
        title={
          confirm === 'archive'
            ? t('grp.set.closeQ')
            : confirm === 'leave'
            ? t('grp.set.leaveQ')
            : t('grp.set.removeQ', { name: removeName })
        }
        body={
          confirm === 'archive'
            ? t('grp.set.closeBody')
            : confirm === 'leave'
            ? t('grp.set.leaveBody')
            : t('grp.set.removeBody')
        }
        confirmLabel={
          confirm === 'archive'
            ? t('grp.set.closeYes')
            : confirm === 'leave'
            ? t('grp.set.leaveYes')
            : t('grp.set.removeYes')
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
              { success: t('grp.set.left', { group: group.name }) },
            );
            if (r !== undefined) {
              onClose();
              onLeft();
            }
          } else if (c && typeof c === 'object') {
            await mutate(
              api => api.groups.removeMember(group.id, c.remove.id),
              {
                success: t('grp.set.removed', {
                  name: c.remove.display_name,
                }),
              },
            );
          }
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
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
    flexWrap: 'wrap',
    marginBottom: spacing.xs,
  },
  parts: { marginTop: spacing.lg, marginBottom: spacing.md },
  partRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  partText: { flex: 1, marginLeft: spacing.sm },
  memberActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingLeft: 48,
    paddingBottom: spacing.md,
  },
});
