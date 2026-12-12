import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Group } from '../../api/groups/types';
import {
  Badge,
  BigActionButton,
  Button,
  Card,
  ErrorState,
  HelpButton,
  HowItWorksSheet,
  ListRow,
  LoadingSkeleton,
  PlainEmptyState,
  SegmentedControl,
  useGuide,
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
}: {
  value: 'people' | 'groups';
  onChange: (v: 'people' | 'groups') => void;
}) {
  const t = useT();
  return (
    <View style={styles.segment}>
      <SegmentedControl
        options={[
          { value: 'people', label: t('grp.toggle.people') },
          { value: 'groups', label: t('grp.toggle.groups') },
        ]}
        value={value}
        onChange={onChange}
        accessibilityLabel={t('grp.toggle.a11y')}
      />
    </View>
  );
}

/**
 * The "Groups" half of the People tab: what you get back / need to pay over all groups,
 * one big "Start a new group" button, "Join with a link", and the list of groups.
 */
export function GroupsSection() {
  const nav = useNav();
  const t = useT();
  const { colors } = useTheme();
  const money = useMoney();
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const guide = useGuide('groups', true);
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
      <HelpButton
        label={t('grp.list.guideBtn')}
        onPress={guide.open}
        testID="guide-open-groups"
      />
      <HowItWorksSheet
        visible={guide.visible}
        onClose={guide.close}
        title={t('grp.list.guideBtn')}
        steps={[
          { glyph: '👨‍👩‍👧', text: t('grp.list.guide.1') },
          { glyph: '🧾', text: t('grp.list.guide.2') },
          { glyph: '🤝', text: t('grp.list.guide.3') },
        ]}
      />
      <View style={[styles.summary, styles.mt]}>
        <Card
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
        </Card>
        <View style={styles.gap} />
        <Card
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
        </Card>
      </View>
      <BigActionButton
        glyph="＋"
        label={t('grp.list.new')}
        hint={t('grp.list.newHint')}
        onPress={() => setCreating(true)}
        testID="groups-new"
        style={styles.mtL}
      />
      <BigActionButton
        glyph="🔗"
        variant="secondary"
        label={t('grp.list.join')}
        hint={t('grp.list.joinHint')}
        onPress={() => setJoining(true)}
        testID="groups-join"
        style={styles.mtS}
      />

      {groups.loading ? (
        <LoadingSkeleton hero={false} rows={4} />
      ) : groups.error && !groups.data ? (
        <ErrorState error={groups.error} onRetry={groups.reload} />
      ) : active.length === 0 && archived.length === 0 ? (
        <PlainEmptyState
          glyph="👨‍👩‍👧"
          title={t('grp.list.none')}
          body={t('grp.list.noneBody')}
          actionLabel={t('grp.list.new')}
          actionGlyph="＋"
          onAction={() => setCreating(true)}
          testID="groups-empty"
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
              <Badge tone="warning" label={`⚠ ${toCheck}`} />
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
  flex: { flex: 1 },
  summary: { flexDirection: 'row' },
  gap: { width: spacing.md },
  listCard: { paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  badges: { alignItems: 'flex-end', maxWidth: 170 },
  badgeGap: { marginTop: spacing.xs },
  archivedLabel: { marginTop: spacing.xl, marginBottom: spacing.sm },
  mt: { marginTop: spacing.md },
  mtL: { marginTop: spacing.lg },
  mtS: { marginTop: spacing.sm },
});
