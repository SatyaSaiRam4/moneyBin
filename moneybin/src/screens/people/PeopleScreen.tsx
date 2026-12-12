import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Obligation, Person } from '../../api/types';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  ListRow,
  LoadingSkeleton,
  Screen,
  Sheet,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { ContactPickButton } from '../shared/ContactPick';
import { usePrefs, useT } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatPaise } from '../../utils/money';
import { GroupsSection, PeopleGroupsToggle } from '../groups/GroupsSection';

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
  const { prefs } = usePrefs();
  if (!pos || !pos.hasAny) {
    return null;
  }
  const net = pos.receivable - pos.payable;
  const amt = (p: number) =>
    prefs.privacyMode ? '••••' : formatPaise(p, { decimals: 'never' });
  if (net > 0) {
    return <Badge tone="in" label={`↓ owes you ${amt(net)}`} />;
  }
  if (net < 0) {
    return <Badge tone="out" label={`↑ you owe ${amt(-net)}`} />;
  }
  return <Badge tone="neutral" label="✓ settled" />;
}

export function PeopleScreen() {
  const t = useT();
  const nav = useNav();
  const { colors } = useTheme();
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

  const owedText = useMasked(totals.r);
  const oweText = useMasked(totals.p);
  const list = persons.data ?? [];
  const sorted = [...list].sort((a: Person, b: Person) => {
    const pa = positions.get(a.id);
    const pb = positions.get(b.id);
    const na = pa ? Math.abs(pa.receivable - pa.payable) : 0;
    const nb = pb ? Math.abs(pb.receivable - pb.payable) : 0;
    return nb - na || a.display_name.localeCompare(b.display_name);
  });

  if (section === 'groups') {
    return (
      <Screen title="People" eyebrow="Who, why, and who owes whom">
        <PeopleGroupsToggle value={section} onChange={setSection} />
        <GroupsSection />
      </Screen>
    );
  }

  return (
    <Screen
      title={t('people.title')}
      eyebrow={t('people.eyebrow')}
      refreshing={persons.refreshing}
      onRefresh={() => {
        persons.refetch();
        obligations.refetch();
      }}
      right={
        <Button
          label="Add"
          size="sm"
          variant="outline"
          icon="plus"
          onPress={() => setAdding(true)}
        />
      }
    >
      <PeopleGroupsToggle value={section} onChange={setSection} />
      <View style={styles.summary}>
        <Card style={styles.flex}>
          <Text style={[type.label, { color: colors.textMuted }]}>
            Owed to you
          </Text>
          <Text style={[type.amount, { color: colors.moneyIn }]}>
            ↓ {owedText}
          </Text>
        </Card>
        <View style={styles.gap} />
        <Card style={styles.flex}>
          <Text style={[type.label, { color: colors.textMuted }]}>You owe</Text>
          <Text style={[type.amount, { color: colors.moneyOut }]}>
            ↑ {oweText}
          </Text>
        </Card>
      </View>
      <Text style={[type.caption, styles.caption, { color: colors.textFaint }]}>
        Only confirmed loans count. Everyday payments to a person are not
        treated as debt.
      </Text>
      <TextField
        value={q}
        onChangeText={setQ}
        placeholder={t('people.search')}
        left={
          <Icon
            name="search"
            size={16}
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
          <EmptyState
            icon="search"
            title={t('people.noneFound')}
            body={`No person matches "${debounced}".`}
            actionLabel={`Add "${debounced}"`}
            onAction={() => setAdding(true)}
          />
        ) : (
          <EmptyState
            icon="people"
            title={t('people.none')}
            body="People appear as you tag payments. You can also add someone now."
            actionLabel="Add person"
            onAction={() => setAdding(true)}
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
              left={<Avatar name={p.display_name} size={44} />}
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

function useMasked(p: number) {
  const { prefs } = usePrefs();
  return prefs.privacyMode ? '••••' : formatPaise(p, { decimals: 'never' });
}

export function AddPersonSheet({
  visible,
  onClose,
  onCreated,
  initialName = '',
}: {
  visible: boolean;
  onClose: () => void;
  onCreated?: (id: string) => void;
  initialName?: string;
}) {
  const t = useT();
  const mutate = useMutate();
  const [name, setName] = useState(initialName);
  const [note, setNote] = useState('');
  const [upi, setUpi] = useState('');
  const [phone, setPhone] = useState('');
  useEffect(() => {
    if (visible) {
      setName(initialName);
      setNote('');
      setUpi('');
      setPhone('');
    }
  }, [visible, initialName]);
  const upiErr =
    upi && !/^[\w.-]+@[\w.-]+$/.test(upi.trim())
      ? 'UPI IDs look like name@bank'
      : null;
  return (
    <Sheet visible={visible} onClose={onClose} title={t('people.add')}>
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        placeholder="e.g. Sagar K"
      />
      <ContactPickButton
        onPicked={c => {
          setName(c.name);
          setPhone(c.phone);
        }}
      />
      {phone ? (
        <TextField
          label={t('people.phoneFromContacts')}
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
        />
      ) : null}
      <TextField
        label="UPI ID (optional)"
        value={upi}
        onChangeText={setUpi}
        autoCapitalize="none"
        placeholder="name@okbank"
        error={upiErr}
      />
      <TextField
        label="Note (optional)"
        value={note}
        onChangeText={setNote}
        placeholder="e.g. College friend"
      />
      <Button
        label="Add person"
        disabled={!name.trim() || !!upiErr}
        onPress={async () => {
          const p = await mutate(
            async api => {
              const created = await api.createPerson({
                display_name: name.trim(),
                note: note.trim() || null,
              });
              if (phone.trim()) {
                await api.addAlias(created.id, {
                  alias_type: 'phone',
                  value: phone.trim(),
                  confirmed: true,
                });
              }
              if (upi.trim()) {
                await api.addAlias(created.id, {
                  alias_type: 'upi_id',
                  value: upi.trim(),
                  confirmed: true,
                });
              }
              return created;
            },
            { success: `${name.trim()} added` },
          );
          if (p) {
            onClose();
            onCreated?.(p.id);
          }
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  summary: { flexDirection: 'row' },
  gap: { width: spacing.md },
  caption: { marginTop: spacing.sm, marginBottom: spacing.lg },
  icon: { marginRight: spacing.sm },
  listCard: { paddingHorizontal: spacing.lg },
});
