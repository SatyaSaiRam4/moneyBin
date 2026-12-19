import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Obligation } from '../../api/types';
import {
  Avatar,
  Badge,
  Chip,
  ErrorState,
  Icon,
  LoadingSkeleton,
  PlainEmptyState,
  Screen,
  TextField,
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

  const guide = {
    key: 'people',
    autoOpen: true,
    steps: [
      { glyph: '👤', text: t('people.guide.1') },
      { glyph: '👆', text: t('people.guide.2') },
      { glyph: '🤝', text: t('people.guide.3') },
    ],
  };

  const toggle = <PeopleGroupsToggle value={section} onChange={setSection} />;

  if (section === 'groups') {
    return (
      <Screen title={t('people.title')} subtitle={t('people.groupsSub')}>
        {toggle}
        <GroupsSection />
      </Screen>
    );
  }

  return (
    <Screen
      title={t('people.title')}
      subtitle={t('people.sub')}
      guide={guide}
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
      <Pressable
        onPress={() => nav.push('Money')}
        accessibilityRole="button"
        accessibilityLabel={t('up.moneyRow')}
        testID="people-money-row"
        style={[styles.row, { borderBottomColor: colors.border }]}
      >
        <View style={[styles.moneyIcon, { backgroundColor: colors.goldMuted }]}>
          <Text style={type.heading}>₹</Text>
        </View>
        <View style={styles.flex}>
          <Text style={[type.body, { color: colors.text }]}>
            {t('up.moneyRow')}
          </Text>
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {t('up.moneyRowSub', {
              a: money(totals.receive),
              b: money(totals.pay),
            })}
          </Text>
        </View>
        <Text style={[type.heading, { color: colors.textMuted }]}>›</Text>
      </Pressable>
      <TextField
        label={t('up.search')}
        value={q}
        onChangeText={setQ}
        placeholder={t('up.search')}
        testID="people-search"
        left={
          <Icon
            name="search"
            size={18}
            color={colors.textMuted}
            style={styles.icon}
          />
        }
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
          <PlainEmptyState
            glyph="🔎"
            title={t('people.noneFound')}
            body={t('people.noneFoundBody', { q: debounced })}
            actionLabel={t('people.addNamed', { q: debounced })}
            actionGlyph="＋"
            onAction={() => setAdding(true)}
          />
        ) : filter !== 'all' ? (
          <Text style={[type.body, styles.empty, { color: colors.textMuted }]}>
            {t('up.empty.filter')}
          </Text>
        ) : (
          <PlainEmptyState
            glyph="🤝"
            title={t('people.none')}
            body={t('people.noneBody')}
            actionLabel={t('people.add')}
            actionGlyph="＋"
            onAction={() => setAdding(true)}
            testID="people-empty"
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
                ? { text: t('up.owesYou', { a: money(r.net) }), c: colors.moneyIn }
                : r.net < 0
                  ? {
                      text: t('up.youOwe', { a: money(-r.net) }),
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
                <Avatar name={name} size={52} />
                <View style={[styles.flex, styles.mid]}>
                  <Text
                    style={[type.body, { color: colors.text }]}
                    numberOfLines={2}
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
                  <Text
                    style={[
                      type.caption,
                      styles.amt,
                      { color: amt.c, fontWeight: '700' },
                    ]}
                  >
                    {amt.text}
                  </Text>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: spacing.md },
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
    minHeight: 72,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  mid: { marginHorizontal: spacing.md },
  amt: { maxWidth: 130, textAlign: 'right' },
  moneyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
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
  empty: { paddingVertical: spacing.xl, textAlign: 'center' },
});
