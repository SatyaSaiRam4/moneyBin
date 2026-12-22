import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Obligation } from '../../api/types';
import {
  Avatar,
  Badge,
  ErrorState,
  Icon,
  LoadingSkeleton,
  EmptyState,
  Screen,
  SearchBar,
  SegmentedControl,
  Tag,
  TextButton,
} from '../../components';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConfirmSheet } from '../shared/Pickers';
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
import { DueInfoLine } from './DuesExplainer';
import { useMutate } from '../../state/useQuery';
import type { Person } from '../../api/types';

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

/** Lowercase, collapsed spaces: "Munawar  Gait" and "munawar gait" are the same name. */
export const normName = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ');

/** The first group of 2+ people whose normalised names are identical (null when none). */
export function findDuplicatePeople(persons: Person[]): Person[] | null {
  const by = new Map<string, Person[]>();
  persons.forEach(p => {
    const k = normName(p.display_name);
    if (k) {
      by.set(k, [...(by.get(k) ?? []), p]);
    }
  });
  for (const g of by.values()) {
    if (g.length > 1) {
      return g;
    }
  }
  return null;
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
  const dup = useMemo(
    () => (debounced ? null : findDuplicatePeople(persons.data ?? [])),
    [persons.data, debounced],
  );
  const [merging, setMerging] = useState(false);
  const mutate = useMutate();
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
        // Home owns the big "to answer" banner; here it is only a tiny tag.
        <Pressable
          onPress={() => nav.push('NeedsAnswer')}
          accessibilityRole="button"
          accessibilityLabel={t(
            pendingQ === 1 ? 'up.needAnswerOne' : 'up.needAnswer',
            { n: pendingQ },
          )}
          testID="people-needs-answer"
          hitSlop={8}
          style={styles.answerTag}
        >
          <Tag tone="warn" icon="alert" label={t('pl.toAnswer', { n: pendingQ })} />
        </Pressable>
      ) : null}
      {dup ? (
        <View
          style={[styles.dup, { backgroundColor: colors.warningBg, borderColor: colors.warning }]}
          testID="people-dup"
        >
          <Icon name="merge" size={16} color={colors.warning} />
          <Text style={[type.caption, styles.flex, { color: colors.warning }]}>
            {t('pp.dup', { n: dup.length })}
          </Text>
          <Pressable
            onPress={() => setMerging(true)}
            accessibilityRole="button"
            accessibilityLabel={t('pp.merge')}
            testID="people-dup-merge"
            hitSlop={8}
          >
            <Text style={[type.button, { color: colors.warning }]}>{t('pp.merge')} ›</Text>
          </Pressable>
        </View>
      ) : null}
      <SearchBar
        value={q}
        onChangeText={setQ}
        placeholder={t('up.search')}
        testID="people-search"
      />
      {/* ONE filter: All · To get ₹X · To give ₹Y (the totals live inside the segments). */}
      <View style={styles.filter}>
        <SegmentedControl<PeopleFilter>
          accessibilityLabel={t('pl.filterA11y')}
          value={filter}
          onChange={setFilter}
          testID="people-filter"
          testIDPrefix="people-filter"
          options={[
            { value: 'all', label: t('pl.filter.all') },
            {
              value: 'owe',
              label: t('pl.filter.get'),
              sub: money(totals.receive),
              tone: 'in',
            },
            {
              value: 'iowe',
              label: t('pl.filter.give'),
              sub: money(totals.pay),
              tone: 'out',
            },
          ]}
        />
      </View>
      <View style={styles.infoRow}>
        <View style={styles.flex}>
          <DueInfoLine testID="people-due-hint" />
        </View>
        <TextButton
          label={`${t('pl.seeDues')} ›`}
          onPress={() => nav.push('Money', { tab: filter === 'iowe' ? 'pay' : 'receive' })}
          testID="people-money-row"
        />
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
        <View style={[styles.listCard, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="people-list">
          {rows.map((r, idx) => {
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
                style={[
                  styles.row,
                  idx < rows.length - 1 && { borderBottomColor: colors.divider, borderBottomWidth: StyleSheet.hairlineWidth },
                ]}
              >
                <Avatar name={name} size={40} />
                <View style={[styles.flex, styles.mid]}>
                  <Text
                    style={[type.rowTitle, { color: colors.text }]}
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
      {dup ? (
        <ConfirmSheet
          visible={merging}
          onClose={() => setMerging(false)}
          title={t('person.mergeQ', { other: dup[1].display_name, name: dup[0].display_name })}
          body={t('person.mergeBody', { other: dup[1].display_name, name: dup[0].display_name })}
          confirmLabel={t('person.mergeOk')}
          onConfirm={async () => {
            setMerging(false);
            await mutate(x => x.mergePersons(dup[0].id, dup[1].id), {
              success: t('person.merged', { other: dup[1].display_name, name: dup[0].display_name }),
            });
            persons.refetch();
            obligations.refetch();
          }}
        />
      ) : null}
      {rows.length > 0 || persons.loading ? (
        // One add button: the FAB, except when the empty state already shows its own "Add".
        <AddFab onPress={() => setAdding(true)} label={t('up.addFab')} />
      ) : null}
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
  chipScroll: { flexGrow: 0 },
  chips: { flexDirection: 'row', marginTop: spacing.sm, marginBottom: spacing.xs },
  chipGap: { marginRight: spacing.sm, marginBottom: spacing.sm },
  icon: { marginRight: spacing.sm },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    minHeight: MIN_TOUCH,
    marginBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingVertical: spacing.sm,
  },
  listCard: {
    borderWidth: 1,
    borderRadius: radii.card,
    paddingHorizontal: 14,
    marginTop: spacing.sm,
    overflow: 'hidden',
  },
  answerTag: { alignSelf: 'flex-start', marginTop: spacing.sm },
  filter: { marginTop: spacing.md },
  infoRow: { flexDirection: 'row', alignItems: 'center' },
  mid: { marginHorizontal: spacing.md },
  amtBox: { alignItems: 'flex-end', maxWidth: 130 },
  amtNum: { ...type.bodyStrong },
  dup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    height: 40,
    marginBottom: spacing.sm,
  },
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
  empty: { paddingVertical: spacing.md, textAlign: 'center' },
});
