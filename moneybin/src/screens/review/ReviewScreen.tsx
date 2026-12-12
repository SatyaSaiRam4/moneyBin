import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type {
  DuplicateCandidate,
  ReviewInbox,
  Transaction,
} from '../../api/types';
import {
  AmountText,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  Icon,
  QueryView,
  Screen,
  TxnRow,
} from '../../components';
import { useT } from '../../state/PrefsContext';
import { useNav } from '../../navigation/NavContext';
import { CategorySuggestionsCard } from '../insights/widgets';
import type { ReviewTab, ScreenProps } from '../../navigation/routes';
import { useData } from '../../state/DataContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { MIN_TOUCH, radii, spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import {
  APP_LABELS,
  KIND_LABELS,
  SOURCE_LABELS,
  STATUS_LABELS,
} from '../../utils/labels';
import { formatPaise } from '../../utils/money';
import { CategoryPickerSheet, PersonPickerSheet } from '../shared/Pickers';
import { StatementsTab, TransfersTab } from './AccuracyTabs';

/** Tabs with their own data source (accuracy features). */
const EXTRA_TABS: { key: ReviewTab; label: string }[] = [
  { key: 'transfers', label: 'Possible self-transfer' },
  { key: 'statements', label: 'Statement gaps' },
];

const TABS: { key: ReviewTab; label: string; field: keyof ReviewInbox }[] = [
  { key: 'missing', label: 'Missing purpose', field: 'missing_purpose' },
  { key: 'person', label: 'Uncertain person', field: 'uncertain_person' },
  {
    key: 'duplicates',
    label: 'Possible duplicates',
    field: 'duplicate_candidates',
  },
  { key: 'refunds', label: 'Unmatched refunds', field: 'unmatched_refunds' },
  { key: 'pending', label: 'Pending too long', field: 'pending_too_long' },
];

export function ReviewScreen({ params }: ScreenProps<'Review'>) {
  const tr = useT();
  const [tab, setTab] = useState<ReviewTab>(params?.tab ?? 'missing');
  const inbox = useQuery(api => api.getReconciliation(), []);
  return (
    <Screen
      back
      title={tr('review.title')}
      eyebrow={tr('review.eyebrow')}
      refreshing={inbox.refreshing}
      onRefresh={inbox.refetch}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabs}
      >
        {TABS.map(t => {
          const n = inbox.data
            ? (inbox.data[t.field] as unknown[]).length
            : undefined;
          return (
            <Chip
              key={t.key}
              label={`${t.label}${n !== undefined ? ` · ${n}` : ''}`}
              selected={tab === t.key}
              onPress={() => setTab(t.key)}
            />
          );
        })}
        {EXTRA_TABS.map(t => (
          <Chip
            key={t.key}
            label={t.label}
            selected={tab === t.key}
            onPress={() => setTab(t.key)}
          />
        ))}
      </ScrollView>
      {tab === 'transfers' ? <TransfersTab /> : null}
      {tab === 'statements' ? <StatementsTab /> : null}
      {tab === 'transfers' || tab === 'statements' ? null : (
        <QueryView query={inbox}>
          {d => (
            <>
              {tab === 'missing' ? (
                <MissingPurpose list={d.missing_purpose} />
              ) : null}
              {tab === 'person' ? (
                <UncertainPerson list={d.uncertain_person} />
              ) : null}
              {tab === 'duplicates' ? (
                <Duplicates list={d.duplicate_candidates} />
              ) : null}
              {tab === 'refunds' ? <Refunds inbox={d} /> : null}
              {tab === 'pending' ? <Pending list={d.pending_too_long} /> : null}
            </>
          )}
        </QueryView>
      )}
    </Screen>
  );
}

function AllClear({ what }: { what: string }) {
  return (
    <EmptyState icon="check" title="All clear" body={`No ${what} right now.`} />
  );
}

function MissingPurpose({ list }: { list: Transaction[] }) {
  const nav = useNav();
  const mutate = useMutate();
  const { colors } = useTheme();
  const { hiddenIds } = useData();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [picking, setPicking] = useState(false);
  const items = list.filter(t => !hiddenIds.has(t.id));
  if (!items.length) {
    return <AllClear what="payments without a purpose" />;
  }
  const toggle = (id: string) =>
    setSelected(s => {
      const n = new Set(s);
      if (n.has(id)) {
        n.delete(id);
      } else {
        n.add(id);
      }
      return n;
    });
  const all = selected.size === items.length;
  return (
    <>
      <CategorySuggestionsCard ids={items.map(t => t.id)} />
      <View style={styles.bulkBar}>
        <Button
          label={all ? 'Clear selection' : 'Select all'}
          size="sm"
          variant="ghost"
          onPress={() =>
            setSelected(all ? new Set() : new Set(items.map(t => t.id)))
          }
        />
        <Button
          label={`Categorise ${selected.size || ''}`.trim()}
          size="sm"
          disabled={!selected.size}
          onPress={() => setPicking(true)}
        />
      </View>
      <Card padded={false} style={styles.listCard}>
        {items.map(t => {
          const sel = selected.has(t.id);
          return (
            <View key={t.id} style={styles.selRow}>
              <Pressable
                onPress={() => toggle(t.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: sel }}
                accessibilityLabel={`Select ${formatPaise(t.amount_paise)} to ${
                  t.counterparty_raw ?? 'unknown'
                }`}
                style={styles.checkHit}
              >
                <View
                  style={[
                    styles.check,
                    {
                      borderColor: sel ? colors.gold : colors.borderStrong,
                      backgroundColor: sel ? colors.gold : 'transparent',
                    },
                  ]}
                >
                  {sel ? (
                    <Icon name="check" size={12} color={colors.onGold} />
                  ) : null}
                </View>
              </Pressable>
              <View style={styles.flex}>
                <TxnRow
                  t={t}
                  showDate={formatDateTime(t.occurred_at)}
                  onPress={() => nav.push('TransactionDetail', { id: t.id })}
                />
              </View>
            </View>
          );
        })}
      </Card>
      <CategoryPickerSheet
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={async c => {
          setPicking(false);
          if (!c) {
            return;
          }
          const ids = [...selected];
          await mutate(
            async api => {
              for (const id of ids) {
                const t = items.find(x => x.id === id)!;
                await api.updateTransaction(id, {
                  category_id: c.id,
                  kind:
                    t.kind === 'unclassified'
                      ? t.direction === 'out'
                        ? 'expense'
                        : 'income'
                      : t.kind,
                  needs_review: false,
                });
              }
            },
            {
              success: `${ids.length} payment${
                ids.length === 1 ? '' : 's'
              } set to ${c.name}`,
            },
          );
          setSelected(new Set());
        }}
      />
    </>
  );
}

function UncertainPerson({ list }: { list: Transaction[] }) {
  const mutate = useMutate();
  const { colors } = useTheme();
  const [target, setTarget] = useState<Transaction | null>(null);
  if (!list.length) {
    return <AllClear what="payments with an unknown person" />;
  }
  return (
    <>
      {list.map(t => (
        <Card key={t.id} style={styles.mb}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={[type.label, { color: colors.textMuted }]}>
                Payee shows as
              </Text>
              <Text style={[type.heading, { color: colors.text }]}>
                {t.counterparty_raw}
              </Text>
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {formatDateTime(t.occurred_at)} ·{' '}
                {t.app_source
                  ? APP_LABELS[t.app_source]
                  : SOURCE_LABELS[t.source]}
              </Text>
            </View>
            <AmountText paise={t.amount_paise} direction={t.direction} />
          </View>
          <View style={[styles.row, styles.mt]}>
            <Button
              label="Who is this?"
              size="sm"
              style={styles.flex}
              onPress={() => setTarget(t)}
            />
            <View style={styles.gap} />
            <Button
              label="Not a person"
              size="sm"
              variant="ghost"
              style={styles.flex}
              onPress={() =>
                mutate(
                  api => api.updateTransaction(t.id, { needs_review: false }),
                  { success: 'Marked as merchant / not a person' },
                )
              }
            />
          </View>
        </Card>
      ))}
      <PersonPickerSheet
        visible={!!target}
        title={`Who is "${target?.counterparty_raw ?? ''}"?`}
        onClose={() => setTarget(null)}
        onPick={async p => {
          const t = target!;
          setTarget(null);
          await mutate(
            async api => {
              const updated = await api.updateTransaction(t.id, {
                ...(p.id
                  ? { person_id: p.id }
                  : { person_name: p.display_name }),
                needs_review: false,
              });
              if (updated.person_id && t.counterparty_raw) {
                await api.addAlias(updated.person_id, {
                  alias_type: t.counterparty_raw.includes('@')
                    ? 'upi_id'
                    : 'name',
                  value: t.counterparty_raw,
                  confirmed: true,
                });
              }
            },
            {
              success: `Linked to ${p.display_name} — future payments will match`,
            },
          );
        }}
      />
    </>
  );
}

function Duplicates({ list }: { list: DuplicateCandidate[] }) {
  const mutate = useMutate();
  const { colors } = useTheme();
  if (!list.length) {
    return <AllClear what="possible duplicates" />;
  }
  const field = (label: string, a: string, b: string) => (
    <View style={styles.cmpRow} key={label}>
      <Text style={[type.label, styles.cmpLabel, { color: colors.textMuted }]}>
        {label}
      </Text>
      <View style={styles.cmpCols}>
        <Text style={[type.small, styles.cmpCell, { color: colors.text }]}>
          {a}
        </Text>
        <Text
          style={[
            type.small,
            styles.cmpCell,
            { color: a === b ? colors.text : colors.warning },
          ]}
        >
          {b}
          {a !== b ? ' •' : ''}
        </Text>
      </View>
    </View>
  );
  return (
    <>
      {list.map(({ a, b, reason }) => (
        <Card key={`${a.id}-${b.id}`} style={styles.mb} variant="gold">
          <Badge label="Possible duplicate" tone="warning" />
          <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
            {reason}
          </Text>
          <View style={[styles.cmpCols, styles.mt]}>
            <Text style={[type.label, styles.cmpCell, { color: colors.gold }]}>
              Record A
            </Text>
            <Text style={[type.label, styles.cmpCell, { color: colors.gold }]}>
              Record B
            </Text>
          </View>
          {field(
            'Amount',
            formatPaise(a.amount_paise),
            formatPaise(b.amount_paise),
          )}
          {field(
            'Direction',
            a.direction === 'in' ? '↓ Received' : '↑ Sent',
            b.direction === 'in' ? '↓ Received' : '↑ Sent',
          )}
          {field(
            'When',
            formatDateTime(a.occurred_at),
            formatDateTime(b.occurred_at),
          )}
          {field('Payee', a.counterparty_raw ?? '—', b.counterparty_raw ?? '—')}
          {field('Source', SOURCE_LABELS[a.source], SOURCE_LABELS[b.source])}
          {field(
            'App',
            a.app_source ? APP_LABELS[a.app_source] : '—',
            b.app_source ? APP_LABELS[b.app_source] : '—',
          )}
          {field('Reference', a.reference ?? '—', b.reference ?? '—')}
          {field('Kind', KIND_LABELS[a.kind], KIND_LABELS[b.kind])}
          <View style={[styles.row, styles.mt]}>
            <Button
              label="Merge"
              size="sm"
              style={styles.flex}
              onPress={() =>
                mutate(api => api.mergeTransactions(a.id, b.id), {
                  success: 'Merged — counted once',
                })
              }
              accessibilityHint="Keep record A and fold record B into it"
            />
            <View style={styles.gap} />
            <Button
              label="Keep both"
              size="sm"
              variant="outline"
              style={styles.flex}
              onPress={() =>
                mutate(
                  async api => {
                    await api.updateTransaction(a.id, { needs_review: false });
                    await api.updateTransaction(b.id, { needs_review: false });
                  },
                  { success: 'Kept both as separate payments' },
                )
              }
            />
          </View>
        </Card>
      ))}
    </>
  );
}

function Refunds({ inbox }: { inbox: ReviewInbox }) {
  const mutate = useMutate();
  const nav = useNav();
  const { colors } = useTheme();
  if (!inbox.unmatched_refunds.length) {
    return <AllClear what="refunds waiting" />;
  }
  return (
    <>
      {inbox.unmatched_refunds.map(r => (
        <Card key={r.id} style={styles.mb}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={[type.body, { color: colors.text }]}>
                {r.note || 'Expected refund'}
              </Text>
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {r.state === 'partial'
                  ? 'Partly received'
                  : 'Waiting for money back'}
              </Text>
            </View>
            <AmountText paise={r.expected_paise} direction="in" />
          </View>
          <View style={[styles.row, styles.mt]}>
            <Button
              label="Received"
              size="sm"
              style={styles.flex}
              onPress={() =>
                mutate(api => api.updateRefund(r.id, { state: 'received' }), {
                  success: 'Refund marked received',
                })
              }
            />
            <View style={styles.gap} />
            <Button
              label="Lost"
              size="sm"
              variant="outline"
              style={styles.flex}
              onPress={() =>
                mutate(api => api.updateRefund(r.id, { state: 'lost' }), {
                  success: 'Marked as lost',
                })
              }
            />
            <View style={styles.gap} />
            <Button
              label="Original"
              size="sm"
              variant="ghost"
              onPress={() =>
                nav.push('TransactionDetail', { id: r.original_transaction_id })
              }
            />
          </View>
        </Card>
      ))}
    </>
  );
}

function Pending({ list }: { list: Transaction[] }) {
  const mutate = useMutate();
  const nav = useNav();
  if (!list.length) {
    return <AllClear what="payments stuck in pending" />;
  }
  return (
    <>
      {list.map(t => (
        <Card key={t.id} style={styles.mb} padded={false}>
          <View style={styles.pad}>
            <TxnRow
              t={t}
              showDate={formatDateTime(t.occurred_at)}
              onPress={() => nav.push('TransactionDetail', { id: t.id })}
            />
            <View style={[styles.row, styles.mtSm]}>
              <Button
                label={`✓ ${STATUS_LABELS.success}`}
                size="sm"
                style={styles.flex}
                onPress={() =>
                  mutate(
                    api => api.updateTransaction(t.id, { status: 'success' }),
                    { success: 'Marked completed' },
                  )
                }
              />
              <View style={styles.gap} />
              <Button
                label="✕ Failed"
                size="sm"
                variant="outline"
                style={styles.flex}
                onPress={() =>
                  mutate(
                    api => api.updateTransaction(t.id, { status: 'failed' }),
                    { success: 'Marked failed' },
                  )
                }
              />
            </View>
          </View>
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabs: { marginBottom: spacing.md, flexGrow: 0 },
  bulkBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  listCard: { paddingHorizontal: spacing.sm },
  selRow: { flexDirection: 'row', alignItems: 'center' },
  checkHit: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: radii.sm / 2,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  gap: { width: spacing.sm },
  mb: { marginBottom: spacing.md },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  pad: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  cmpRow: {
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(128,128,128,0.15)',
  },
  cmpLabel: { marginBottom: 2 },
  cmpCols: { flexDirection: 'row' },
  cmpCell: { flex: 1, paddingRight: spacing.sm },
});
