import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Obligation, Person } from '../../api/types';
import {
  Avatar,
  Badge,
  BigActionButton,
  Card,
  ErrorState,
  Icon,
  ListRow,
  LoadingSkeleton,
  PlainEmptyState,
  Screen,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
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

export function PeopleScreen() {
  const t = useT();
  const nav = useNav();
  const { colors } = useTheme();
  const money = useMoneyText();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [adding, setAdding] = useState(false);
  const [section, setSection] = useState<'people' | 'groups'>('people');
  useEffect(() => {
    const h = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(h);
  }, [q]);
  const persons = useQuery(
    api => api.listPersons(debounced || undefined),
    [debounced],
  );
  const obligations = useQuery(api => api.listObligations(), []);
  const positions = useMemo(
    () => netPositions(obligations.data ?? []),
    [obligations.data],
  );

  const totals = useMemo(() => {
    let r = 0;
    let p = 0;
    positions.forEach(v => {
      const net = v.receivable - v.payable;
      if (net > 0) {
        r += net;
      } else {
        p -= net;
      }
    });
    return { r, p };
  }, [positions]);

  const list = persons.data ?? [];
  const sorted = [...list].sort((a: Person, b: Person) => {
    const pa = positions.get(a.id);
    const pb = positions.get(b.id);
    const na = pa ? Math.abs(pa.receivable - pa.payable) : 0;
    const nb = pb ? Math.abs(pb.receivable - pb.payable) : 0;
    return nb - na || a.display_name.localeCompare(b.display_name);
  });

  const guide = {
    key: 'people',
    autoOpen: true,
    steps: [
      { glyph: '👤', text: t('people.guide.1') },
      { glyph: '👆', text: t('people.guide.2') },
      { glyph: '🤝', text: t('people.guide.3') },
    ],
  };

  if (section === 'groups') {
    return (
      <Screen
        title={t('people.title')}
        subtitle={t('people.groupsSub')}
        guide={guide}
      >
        <PeopleGroupsToggle value={section} onChange={setSection} />
        <GroupsSection />
      </Screen>
    );
  }

  return (
    <Screen
      title={t('people.title')}
      subtitle={t('people.sub')}
      guide={guide}
      refreshing={persons.refreshing}
      onRefresh={() => {
        persons.refetch();
        obligations.refetch();
      }}
    >
      <PeopleGroupsToggle value={section} onChange={setSection} />
      <View style={styles.summary}>
        <Card
          style={styles.flex}
          accessibilityLabel={t('people.owedA11y', { amount: money(totals.r) })}
        >
          <Text style={[type.body, { color: colors.textMuted }]}>
            {t('people.owedToYou')}
          </Text>
          <Text style={[type.amount, { color: colors.moneyIn }]}>
            ↓ {money(totals.r)}
          </Text>
        </Card>
        <View style={styles.gap} />
        <Card
          style={styles.flex}
          accessibilityLabel={t('people.oweA11y', { amount: money(totals.p) })}
        >
          <Text style={[type.body, { color: colors.textMuted }]}>
            {t('people.youOwe')}
          </Text>
          <Text style={[type.amount, { color: colors.moneyOut }]}>
            ↑ {money(totals.p)}
          </Text>
        </Card>
      </View>
      <Text style={[type.caption, styles.caption, { color: colors.textMuted }]}>
        {t('people.onlyLoans')}
      </Text>
      <BigActionButton
        glyph="＋"
        label={t('people.add')}
        hint={t('people.addHint')}
        onPress={() => setAdding(true)}
        testID="people-add"
        style={styles.mb}
      />
      <TextField
        label={t('people.searchLabel')}
        value={q}
        onChangeText={setQ}
        placeholder={t('people.search')}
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
      {persons.loading ? (
        <LoadingSkeleton hero={false} rows={6} />
      ) : persons.error && !persons.data ? (
        <ErrorState error={persons.error} onRetry={persons.reload} />
      ) : sorted.length === 0 ? (
        debounced ? (
          <PlainEmptyState
            glyph="🔎"
            title={t('people.noneFound')}
            body={t('people.noneFoundBody', { q: debounced })}
            actionLabel={t('people.addNamed', { q: debounced })}
            actionGlyph="＋"
            onAction={() => setAdding(true)}
          />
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
        <Card padded={false} style={styles.listCard}>
          {sorted.map((p, i) => (
            <ListRow
              key={p.id}
              title={p.display_name}
              subtitle={
                p.note ??
                p.aliases.find(a => a.alias_type === 'upi_id')?.value ??
                null
              }
              left={<Avatar name={p.display_name} size={48} />}
              right={<NetBadge pos={positions.get(p.id)} />}
              chevron
              divider={i < sorted.length - 1}
              onPress={() => nav.push('PersonDetail', { id: p.id })}
            />
          ))}
        </Card>
      )}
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
  summary: { flexDirection: 'row' },
  gap: { width: spacing.md },
  caption: { marginTop: spacing.sm, marginBottom: spacing.lg },
  mb: { marginBottom: spacing.lg },
  icon: { marginRight: spacing.sm },
  listCard: { paddingHorizontal: spacing.lg },
});
