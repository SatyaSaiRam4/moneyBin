import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Group } from '../../api/groups/types';
import {
  Badge,
  Button,
  Card,
  HeroCard,
  ErrorState,
  ListRow,
  LoadingSkeleton,
  EmptyState,
  PrimaryButton,
  TextButton,
  SegmentedControl,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { BalanceBadge, GroupMark, useGroupWords, useMoney } from './common';
import { CreateGroupSheet } from './CreateGroupSheet';
import { PasteLinkSheet } from './JoinGroupSheet';

export { CreateGroupSheet };

/** People | Groups switch at the top of the People tab. */
export function PeopleGroupsToggle({
  value,
  onChange,
  inline,
}: {
  value: 'people' | 'groups';
  onChange: (v: 'people' | 'groups') => void;
  /** Inside the tab toolbar row (no space under it). */
  inline?: boolean;
}) {
  const t = useT();
  return (
    <View style={inline ? undefined : styles.segment}>
      <SegmentedControl
        options={[
          { value: 'people', label: t('grp.toggle.people') },
          { value: 'groups', label: t('grp.toggle.groups') },
        ]}
        value={value}
        onChange={onChange}
        accessibilityLabel={t('grp.toggle.a11y')}
        testIDPrefix="people-section"
      />
    </View>
  );
}

/**
 * The "Groups" half of the People tab: what you get back / need to pay over all groups,
 * "Join with a link", and the list of groups. "Start a new group" is the round "+" of the tab
 * toolbar (pass `creating`/`onCreating`); with no groups yet the empty card has the big button too.
 */
export function GroupsSection({
  creating: creatingProp,
  onCreating,
}: {
  creating?: boolean;
  onCreating?: (v: boolean) => void;
} = {}) {
  const nav = useNav();
  const t = useT();
  const { colors } = useTheme();
  const money = useMoney();
  const [showArchived, setShowArchived] = useState(false);
  const [creatingOwn, setCreatingOwn] = useState(false);
  const controlled = onCreating !== undefined;
  const creating = controlled ? !!creatingProp : creatingOwn;
  const setCreating = controlled ? onCreating : setCreatingOwn;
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
      <View style={[styles.summary, styles.mt]}>
        <HeroCard
          tone="in"
          style={styles.flex}
          accessibilityLabel={t('grp.list.getBackA11y', {
            amount: money(totals.owed, 'never'),
          })}
        >
          <Text style={[type.body, { color: colors.textMuted }]}>
            {t('grp.list.getBack')}
          </Text>
          <Text style={[type.amount, { color: colors.moneyIn }]}>
            ↓ {money(totals.owed, 'never')}
          </Text>
        </HeroCard>
        <View style={styles.gap} />
        <HeroCard
          tone="out"
          style={styles.flex}
          accessibilityLabel={t('grp.list.youPayA11y', {
            amount: money(totals.owe, 'never'),
          })}
        >
          <Text style={[type.body, { color: colors.textMuted }]}>
            {t('grp.list.youPay')}
          </Text>
          <Text style={[type.amount, { color: colors.moneyOut }]}>
            ↑ {money(totals.owe, 'never')}
          </Text>
        </HeroCard>
      </View>
      {controlled ? null : (
        <PrimaryButton
          icon="plus"
          label={t('grp.list.new')}
          onPress={() => setCreating(true)}
          testID="groups-new"
          style={styles.mtL}
        />
      )}
      <TextButton
        label={t('grp.list.join')}
        onPress={() => setJoining(true)}
        testID="groups-join"
        style={styles.mtS}
      />

      {groups.loading ? (
        <LoadingSkeleton hero={false} rows={4} />
      ) : groups.error && !groups.data ? (
        <ErrorState error={groups.error} onRetry={groups.reload} />
      ) : active.length === 0 && archived.length === 0 ? (
        <EmptyState
          icon="people"
          title={t('grp.list.none')}
          body={t('grp.list.noneBody')}
          actionLabel={t('grp.list.new')}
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
                  { color: colors.textMuted },
                ]}
                accessibilityRole="header"
              >
                {t('grp.list.closed')}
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
        label={
          showArchived ? t('grp.list.hideClosed') : t('grp.list.showClosed')
        }
        variant="ghost"
        onPress={() => setShowArchived(v => !v)}
        style={styles.mt}
        testID="groups-show-closed"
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
  const w = useGroupWords();
  const t = w.t;
  const sub = t('grp.list.rowSub', {
    type: w.typeLabel(g.type),
    people: w.people(g.member_count),
    amount: money(g.total_spend_paise, 'never'),
  });
  const toCheck =
    g.pending_confirmation_count > 0
      ? t(
          g.pending_confirmation_count === 1
            ? 'grp.list.toCheck.one'
            : 'grp.list.toCheck.other',
          { n: g.pending_confirmation_count },
        )
      : null;
  const balance =
    g.my_balance_paise > 0
      ? t('grp.badge.getBackA11y', { amount: money(g.my_balance_paise) })
      : g.my_balance_paise < 0
      ? t('grp.badge.youPayA11y', { amount: money(-g.my_balance_paise) })
      : t('grp.badge.even');
  return (
    <ListRow
      title={g.name}
      subtitle={sub}
      left={<GroupMark letter={g.icon_letter} muted={g.archived} />}
      right={
        <View style={styles.badges}>
          <BalanceBadge paise={g.my_balance_paise} />
          {toCheck && (
            <View style={styles.badgeGap}>
              <Badge tone="warning" label={toCheck} />
            </View>
          )}
        </View>
      }
      chevron
      divider={divider}
      onPress={onPress}
      accessibilityLabel={[g.name, sub, balance, toCheck]
        .filter(Boolean)
        .join('. ')}
    />
  );
}

const styles = StyleSheet.create({
  segment: { marginBottom: spacing.lg },
  tipLeft: { marginLeft: 0, alignSelf: 'flex-start' },
  flex: { flex: 1 },
  summary: { flexDirection: 'row' },
  gap: { width: spacing.md },
  listCard: { paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  badges: { alignItems: 'flex-end', maxWidth: 170 },
  badgeGap: { marginTop: spacing.xs },
  archivedLabel: { marginTop: spacing.md, marginBottom: spacing.sm },
  mt: { marginTop: spacing.md },
  mtL: { marginTop: spacing.lg },
  mtS: { marginTop: spacing.sm },
});
