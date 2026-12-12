import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Group, GroupType } from '../../api/groups/types';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  InfoNote,
  ListRow,
  LoadingSkeleton,
  SegmentedControl,
  Sheet,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { parseRupeesToPaise } from '../../utils/money';
import { usePersons } from '../shared/hooks';
import {
  BalanceBadge,
  GROUP_TYPE_LABELS,
  GROUP_TYPES,
  GroupMark,
  useMoney,
} from './common';
import { parseJoinToken } from './deepLinks';
import { JoinGroupSheet } from './JoinGroupSheet';

/** People | Groups switch at the top of the People tab. */
export function PeopleGroupsToggle({
  value,
  onChange,
}: {
  value: 'people' | 'groups';
  onChange: (v: 'people' | 'groups') => void;
}) {
  return (
    <View style={styles.segment}>
      <SegmentedControl
        options={[
          { value: 'people', label: 'People' },
          { value: 'groups', label: 'Groups' },
        ]}
        value={value}
        onChange={onChange}
        accessibilityLabel="People or groups"
      />
    </View>
  );
}

/** The "Groups" half of the People tab: groups list with balance badges. */
export function GroupsSection() {
  const nav = useNav();
  const { colors } = useTheme();
  const money = useMoney();
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const groups = useQuery(
    api => api.groups.list({ include_archived: showArchived }),
    [showArchived],
  );

  const totals = useMemo(() => {
    let owed = 0;
    let owe = 0;
    (groups.data ?? []).forEach(g => {
      if (g.my_balance_paise > 0) {
        owed += g.my_balance_paise;
      } else {
        owe -= g.my_balance_paise;
      }
    });
    return { owed, owe };
  }, [groups.data]);

  const list = groups.data ?? [];
  const active = list.filter(g => !g.archived);
  const archived = list.filter(g => g.archived);

  return (
    <View>
      <View style={styles.summary}>
        <Card style={styles.flex}>
          <Text style={[type.label, { color: colors.textMuted }]}>
            Groups owe you
          </Text>
          <Text style={[type.amount, { color: colors.moneyIn }]}>
            ↓ {money(totals.owed, 'never')}
          </Text>
        </Card>
        <View style={styles.gap} />
        <Card style={styles.flex}>
          <Text style={[type.label, { color: colors.textMuted }]}>
            You owe groups
          </Text>
          <Text style={[type.amount, { color: colors.moneyOut }]}>
            ↑ {money(totals.owe, 'never')}
          </Text>
        </Card>
      </View>
      <View style={styles.actions}>
        <Button
          label="New group"
          icon="plus"
          size="sm"
          onPress={() => setCreating(true)}
          style={styles.flex}
        />
        <View style={styles.gap} />
        <Button
          label="Join with link"
          size="sm"
          variant="outline"
          onPress={() => setJoining(true)}
          style={styles.flex}
        />
      </View>

      {groups.loading ? (
        <LoadingSkeleton hero={false} rows={4} />
      ) : groups.error && !groups.data ? (
        <ErrorState error={groups.error} onRetry={groups.reload} />
      ) : active.length === 0 && archived.length === 0 ? (
        <EmptyState
          icon="people"
          title="No groups yet"
          body="Split trips, flat bills or household spending. Friends don't need the app — add them by name and invite them later."
          actionLabel="Create a group"
          onAction={() => setCreating(true)}
        />
      ) : (
        <>
          {active.length > 0 && (
            <Card padded={false} style={styles.listCard}>
              {active.map((g, i) => (
                <GroupRow
                  key={g.id}
                  g={g}
                  divider={i < active.length - 1}
                  onPress={() => nav.push('GroupDetail', { id: g.id })}
                />
              ))}
            </Card>
          )}
          {archived.length > 0 && (
            <>
              <Text
                style={[
                  type.label,
                  styles.archivedLabel,
                  { color: colors.textFaint },
                ]}
              >
                Archived
              </Text>
              <Card padded={false} style={styles.listCard}>
                {archived.map((g, i) => (
                  <GroupRow
                    key={g.id}
                    g={g}
                    divider={i < archived.length - 1}
                    onPress={() => nav.push('GroupDetail', { id: g.id })}
                  />
                ))}
              </Card>
            </>
          )}
        </>
      )}
      <Button
        label={showArchived ? 'Hide archived groups' : 'Show archived groups'}
        variant="ghost"
        size="sm"
        onPress={() => setShowArchived(v => !v)}
        style={styles.mt}
      />
      <CreateGroupSheet
        visible={creating}
        onClose={() => setCreating(false)}
        onCreated={id => nav.push('GroupDetail', { id })}
      />
      <PasteLinkSheet visible={joining} onClose={() => setJoining(false)} />
    </View>
  );
}

function GroupRow({
  g,
  divider,
  onPress,
}: {
  g: Group;
  divider: boolean;
  onPress: () => void;
}) {
  const money = useMoney();
  const sub = `${GROUP_TYPE_LABELS[g.type]} · ${g.member_count} member${
    g.member_count === 1 ? '' : 's'
  } · ${money(g.total_spend_paise, 'never')} spent`;
  return (
    <ListRow
      title={g.name}
      subtitle={sub}
      left={<GroupMark letter={g.icon_letter} muted={g.archived} />}
      right={
        <View style={styles.badges}>
          <BalanceBadge paise={g.my_balance_paise} />
          {g.pending_confirmation_count > 0 && (
            <View style={styles.badgeGap}>
              <Badge
                tone="warning"
                label={`${g.pending_confirmation_count} to confirm`}
              />
            </View>
          )}
        </View>
      }
      chevron
      divider={divider}
      onPress={onPress}
      accessibilityLabel={`${g.name}, ${sub}`}
    />
  );
}

export function CreateGroupSheet({
  visible,
  onClose,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const mutate = useMutate();
  const { colors } = useTheme();
  const persons = usePersons();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GroupType>('trip');
  const [budget, setBudget] = useState('');
  const [members, setMembers] = useState<
    { display_name: string; person_id: string | null }[]
  >([]);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) {
      setName('');
      setKind('trip');
      setBudget('');
      setMembers([]);
      setNewName('');
    }
  }, [visible]);
  const budgetPaise = budget.trim() ? parseRupeesToPaise(budget) : null;
  const budgetErr =
    budget.trim() && (budgetPaise === null || budgetPaise <= 0)
      ? 'Enter an amount like 40000'
      : null;
  const togglePerson = (id: string, display_name: string) =>
    setMembers(ms =>
      ms.some(m => m.person_id === id)
        ? ms.filter(m => m.person_id !== id)
        : [...ms, { display_name, person_id: id }],
    );
  const addTyped = () => {
    const n = newName.trim();
    if (n && !members.some(m => m.display_name === n)) {
      setMembers(ms => [...ms, { display_name: n, person_id: null }]);
    }
    setNewName('');
  };
  const suggestions = (persons.data ?? []).slice(0, 12);
  return (
    <Sheet visible={visible} onClose={onClose} title="New group" tall>
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Goa trip, Flat 402"
        autoCapitalize="words"
        maxLength={120}
      />
      <Text
        style={[type.label, styles.fieldLabel, { color: colors.textMuted }]}
      >
        Type
      </Text>
      <View style={styles.chips}>
        {GROUP_TYPES.map(t => (
          <Chip
            key={t}
            label={GROUP_TYPE_LABELS[t]}
            selected={kind === t}
            onPress={() => setKind(t)}
          />
        ))}
      </View>
      {kind === 'family' && (
        <>
          <TextField
            label="Monthly household budget (optional)"
            value={budget}
            onChangeText={setBudget}
            keyboardType="decimal-pad"
            prefix="₹"
            placeholder="60000"
            error={budgetErr}
          />
          <InfoNote text="Household members see only what each person chooses to share — amount, category and date. Notes stay private unless shared." />
        </>
      )}
      <Text
        style={[type.label, styles.fieldLabel, { color: colors.textMuted }]}
      >
        Members — you're added automatically
      </Text>
      {suggestions.length > 0 && (
        <View style={styles.chips}>
          {suggestions.map(p => (
            <Chip
              key={p.id}
              label={p.display_name}
              selected={members.some(m => m.person_id === p.id)}
              onPress={() => togglePerson(p.id, p.display_name)}
            />
          ))}
        </View>
      )}
      <TextField
        value={newName}
        onChangeText={setNewName}
        placeholder="Add someone by name"
        autoCapitalize="words"
        onSubmitEditing={addTyped}
        right={
          <Button
            label="Add"
            size="sm"
            variant="ghost"
            onPress={addTyped}
            disabled={!newName.trim()}
          />
        }
      />
      {members.filter(m => !m.person_id).length > 0 && (
        <View style={styles.chips}>
          {members
            .filter(m => !m.person_id)
            .map(m => (
              <Chip
                key={m.display_name}
                label={`${m.display_name}  ✕`}
                selected
                accessibilityLabel={`Remove ${m.display_name}`}
                onPress={() =>
                  setMembers(ms =>
                    ms.filter(x => x.display_name !== m.display_name),
                  )
                }
              />
            ))}
        </View>
      )}
      <Button
        label="Create group"
        loading={busy}
        disabled={!name.trim() || !!budgetErr}
        style={styles.mt}
        onPress={async () => {
          setBusy(true);
          const g = await mutate(
            api =>
              api.groups.create({
                name: name.trim(),
                type: kind,
                monthly_budget_paise:
                  kind === 'family' && budgetPaise ? budgetPaise : null,
                members,
              }),
            { success: `${name.trim()} created` },
          );
          setBusy(false);
          if (g) {
            onClose();
            onCreated?.(g.id);
          }
        }}
      />
    </Sheet>
  );
}

/** Paste an invite link (when the deep link didn't open the app directly). */
function PasteLinkSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    if (visible) {
      setText('');
    }
  }, [visible]);
  const parsed = parseJoinToken(text.trim()) ?? null;
  return (
    <>
      <Sheet
        visible={visible && !token}
        onClose={onClose}
        title="Join with a link"
        subtitle="Paste the invite link someone shared with you."
      >
        <TextField
          value={text}
          onChangeText={setText}
          placeholder="moneytrack://join/…"
          autoCapitalize="none"
          error={
            text.trim() && !parsed
              ? "That doesn't look like an invite link"
              : null
          }
        />
        <Button
          label="Continue"
          disabled={!parsed}
          onPress={() => setToken(parsed)}
        />
      </Sheet>
      <JoinGroupSheet
        token={token}
        onClose={() => {
          setToken(null);
          onClose();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  segment: { marginBottom: spacing.lg },
  flex: { flex: 1 },
  summary: { flexDirection: 'row' },
  actions: {
    flexDirection: 'row',
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  gap: { width: spacing.md },
  listCard: { paddingHorizontal: spacing.lg },
  badges: { alignItems: 'flex-end' },
  badgeGap: { marginTop: spacing.xs },
  archivedLabel: { marginTop: spacing.xl, marginBottom: spacing.sm },
  mt: { marginTop: spacing.md },
  fieldLabel: { marginTop: spacing.md, marginBottom: spacing.sm },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
});
