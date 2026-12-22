import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Obligation } from '../../api/types';
import {
  Avatar,
  Badge,
  Chip,
  ErrorState,
  IconTile,
  LoadingSkeleton,
  EmptyState,
  Screen,
  SearchBar,
  Tag,
} from '../../components';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { MIN_TOUCH, radii, spacing, type, useTheme } from '../../theme';
import { dayHeading, formatDate, istDayKey } from '../../utils/date';
import {
  buildPeopleRows,
  lastActivityMap,
  totalsOf,
  type PeopleFilter,
} from './peopleList';
import { GroupsSection, PeopleGroupsToggle } from '../groups/GroupsSection';
import { useMoneyText } from '../insights/widgets';
import { AddPersonSheet } from './AddPersonSheet';
import { DueSourceHint } from './DuesExplainer';

export { AddPersonSheet };

export interface NetPosition {
  receivable: number;
  payable: number;
  hasAny: boolean;
}

export function netPositions(obs: Obligation[]): Map<string, NetPosition> {
  const map = new Map<string, NetPosition>();
  obs.forEach(o => {
    const cur = map.get(o.person_id) ?? {
      receivable: 0,
      payable: 0,
      hasAny: false,
    };
    cur.hasAny = true;
    if (o.state === 'open' || o.state === 'disputed') {
      if (o.direction === 'receivable') {
        cur.receivable += o.outstanding_paise;
      } else {
        cur.payable += o.outstanding_paise;
      }
    }
    map.set(o.person_id, cur);
  });
  return map;
}

export function NetBadge({ pos }: { pos?: NetPosition }) {
  const t = useT();
  const money = useMoneyText();
  if (!pos || !pos.hasAny) {
    return null;
  }
  const net = pos.receivable - pos.payable;
  if (net > 0) {
    return (
      <Badge
        tone="in"
        label={`↓ ${t('people.badge.owesYou', { amount: money(net) })}`}
      />
    );
  }
  if (net < 0) {
    return (
      <Badge
        tone="out"
        label={`↑ ${t('people.badge.youOwe', { amount: money(-net) })}`}
      />
    );
  }
  return <Badge tone="neutral" label={t('people.badge.clear')} />;
}

/** "Today" / "Yesterday" / "12 Dec" for the grey line under a name. */
function shortDay(iso: string) {
  const key = istDayKey(iso);
  const h = dayHeading(key);
  return h === 'Today' || h === 'Yesterday' ? h : formatDate(iso);
}

/** Round-cornered "＋ Add person" button floating above the tab bar. */
export function AddFab({
  onPress,
  label,
  testID = 'people-add',
}: {
  onPress: () => void;
  label: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [
        styles.fab,
        {
          backgroundColor: colors.gold,
          bottom: 96 + Math.max(insets.bottom, spacing.md),
          opacity: pressed ? 0.85 : 1,
          shadowColor: colors.shadow,
        },
      ]}
    >
      <Text style={[type.button, { color: colors.onGold }]}>{label}</Text>
    </Pressable>
  );
}

export function PeopleScreen() {
  const t = useT();
  const nav = useNav();
  const { colors } = useTheme();
  const money = useMoneyText();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [adding, setAdding] = useState(false);
  const [section, setSection] = useState<'people' | 'groups'>('people');
  const [filter, setFilter] = useState<PeopleFilter>('all');
  useEffect(() => {
    const h = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(h);
  }, [q]);
  const persons = useQuery(
    api => api.listPersons(debounced || undefined),
    [debounced],
  );
  const obligations = useQuery(api => api.listObligations(), []);
  const recent = useQuery(api => api.listTransactions({ limit: 200 }), []);
  const questions = useQuery(api => api.getQuestionQueue(), []);
  const positions = useMemo(
    () => netPositions(obligations.data ?? []),
    [obligations.data],
  );
  const last = useMemo(
    () => lastActivityMap(recent.data?.items ?? []),
    [recent.data],
  );
  const totals = useMemo(() => totalsOf(positions), [positions]);
  const rows = useMemo(
    () => buildPeopleRows(persons.data ?? [], positions, last, filter),
    [persons.data, positions, last, filter],
  );
  const pendingQ = questions.data?.length ?? 0;


  const toggle = <PeopleGroupsToggle value={section} onChange={setSection} />;

  if (section === 'groups') {
    return (
      <Screen title={t('people.title')}>
        {toggle}
        <GroupsSection />
      </Screen>
    );
  }

  return (
    <Screen
      title={t('people.title')}
      fabSpace
      refreshing={persons.refreshing}
      onRefresh={() => {
        persons.refetch();
        obligations.refetch();
        recent.refetch();
        questions.refetch();
      }}
    >
      {toggle}
      {pendingQ > 0 ? (
        <Pressable
          onPress={() => nav.push('NeedsAnswer')}
          accessibilityRole="button"
          accessibilityLabel={t(
            pendingQ === 1 ? 'up.needAnswerOne' : 'up.needAnswer',
            { n: pendingQ },
          )}
          testID="people-needs-answer"
          style={[
            styles.banner,
            { backgroundColor: colors.warningBg, borderColor: colors.warning },
          ]}
        >
          <Text style={[type.body, styles.flex, { color: colors.warning }]}>
            {t(pendingQ === 1 ? 'up.needAnswerOne' : 'up.needAnswer', {
              n: pendingQ,
            })}
          </Text>
          <Text style={[type.button, { color: colors.warning }]}>
            {t('up.answer')} ›
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.statsRow}>
        <Pressable
          onPress={() => nav.push('Money')}
          accessibilityRole="button"
          accessibilityLabel={t('v4.mn.a11y', {
            a: money(totals.receive),
            b: money(totals.pay),
          })}
          testID="people-money-row"
          style={[
            styles.stat,
            { backgroundColor: colors.moneyInBg, borderColor: colors.border },
          ]}
        >
          <IconTile icon="arrowIn" tone="in" />
          <Text style={[type.caption, styles.statLabel, { color: colors.moneyIn }]}>
            {t('v4.mn.get')}
          </Text>
          <Text
            style={[styles.statNum, { color: colors.moneyIn }]}
            numberOfLines={1}
          >
            {money(totals.receive)}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => nav.push('Money', { tab: 'pay' })}
          accessibilityRole="button"
          accessibilityLabel={`${t('v4.mn.owe')} ${money(totals.pay)}`}
          testID="people-to-give"
          style={[
            styles.stat,
            { backgroundColor: colors.moneyOutBg, borderColor: colors.border },
          ]}
        >
          <IconTile icon="arrowOut" tone="out" />
          <Text style={[type.caption, styles.statLabel, { color: colors.moneyOut }]}>
            {t('v4.mn.owe')}
          </Text>
          <Text
            style={[styles.statNum, { color: colors.moneyOut }]}
            numberOfLines={1}
          >
            {money(totals.pay)}
          </Text>
        </Pressable>
      </View>
      <DueSourceHint testID="people-due-hint" />
      <SearchBar
        value={q}
        onChangeText={setQ}
        placeholder={t('up.search')}
        testID="people-search"
      />
      <View style={styles.chips}>
        {(
          [
            ['all', 'up.filter.all'],
            ['owe', 'up.filter.owe'],
            ['iowe', 'up.filter.iowe'],
          ] as const
        ).map(([k, label]) => (
          <View key={k} style={styles.chipGap}>
            <Chip
              label={t(label)}
              selected={filter === k}
              onPress={() => setFilter(k)}
            />
          </View>
        ))}
      </View>
      {persons.loading ? (
        <LoadingSkeleton hero={false} rows={6} />
      ) : persons.error && !persons.data ? (
        <ErrorState error={persons.error} onRetry={persons.reload} />
      ) : rows.length === 0 ? (
        debounced ? (
          <EmptyState
            icon="search"
            title={t('people.noneFound')}
            body={t('people.noneFoundBody', { q: debounced })}
            actionLabel={t('people.addNamed', { q: debounced })}
            onAction={() => setAdding(true)}
          />
        ) : filter !== 'all' ? (
          <Text style={[type.body, styles.empty, { color: colors.textMuted }]}>
            {t('up.empty.filter')}
          </Text>
        ) : (
          <EmptyState
            icon="people"
            title={t('people.none')}
            body={t('people.noneBody')}
            actionLabel={t('people.add')}
            onAction={() => setAdding(true)}
          />
        )
      ) : (
        <View>
          {rows.map(r => {
            const name = r.person.display_name;
            const sub = r.last
              ? t(r.last.direction === 'in' ? 'up.last.got' : 'up.last.paid', {
                  a: money(r.last.amount),
                  d: shortDay(r.last.at),
                })
              : (r.person.note ?? t('up.last.none'));
            const amt =
              r.net > 0
                ? {
                    text: t('up.owesYou', { a: money(r.net) }),
                    value: money(r.net),
                    word: t('v5.w.get'),
                    c: colors.moneyIn,
                  }
                : r.net < 0
                  ? {
                      text: t('up.youOwe', { a: money(-r.net) }),
                      value: money(-r.net),
                      word: t('v5.w.give'),
                      c: colors.moneyOut,
                    }
                  : null;
            return (
              <Pressable
                key={r.person.id}
                onPress={() => nav.push('PersonDetail', { id: r.person.id })}
                accessibilityRole="button"
                accessibilityLabel={`${name}. ${sub}${amt ? `. ${amt.text}` : ''}`}
                style={[styles.row, { borderBottomColor: colors.border }]}
              >
                <Avatar name={name} size={40} />
                <View style={[styles.flex, styles.mid]}>
                  <Text
                    style={[type.body, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {name}
                  </Text>
                  <Text
                    style={[type.caption, { color: colors.textMuted }]}
                    numberOfLines={1}
                  >
                    {sub}
                  </Text>
                </View>
                {amt ? (
                  <Tag
                    tone={r.net > 0 ? 'in' : 'out'}
                    icon={r.net > 0 ? 'arrowIn' : 'arrowOut'}
                    label={t(r.net > 0 ? 'v6s.tag.get' : 'v6s.tag.give', {
                      a: amt.value,
                    })}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}
      <AddFab onPress={() => setAdding(true)} label={t('up.addFab')} />
      <AddPersonSheet
        visible={adding}
        initialName={debounced}
        onClose={() => setAdding(false)}
        onCreated={id => nav.push('PersonDetail', { id })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chips: { flexDirection: 'row', marginTop: spacing.md, marginBottom: spacing.sm },
  chipGap: { marginRight: spacing.sm, marginBottom: spacing.sm },
  icon: { marginRight: spacing.sm },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    minHeight: MIN_TOUCH,
    marginBottom: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  mid: { marginHorizontal: spacing.md },
  amtBox: { alignItems: 'flex-end', maxWidth: 130 },
  amtNum: { ...type.bodyStrong },
  statsRow: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.xs },
  stat: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 20,
    padding: spacing.md,
    minHeight: 112,
  },
  statLabel: { marginTop: spacing.sm, fontWeight: '700' },
  statNum: { ...type.amount, fontSize: 22, lineHeight: 28 },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    minHeight: MIN_TOUCH,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  empty: { paddingVertical: spacing.xl, textAlign: 'center' },
});
