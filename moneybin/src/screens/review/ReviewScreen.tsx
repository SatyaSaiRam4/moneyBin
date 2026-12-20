import { BRAND } from '../../theme/brand';
import type { IconName } from '../../components/Icon';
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
  BigActionButton,
  Card,
  Chip,
  Icon,
  ListRow,
  PlainEmptyState,
  QueryView,
  Screen,
  Sheet,
  TxnRow,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useT } from '../../state/PrefsContext';
import { useNav } from '../../navigation/NavContext';
import { CategorySuggestionsCard, useMoneyText } from '../insights/widgets';
import type { ReviewTab, ScreenProps } from '../../navigation/routes';
import { useData } from '../../state/DataContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { MIN_TOUCH, radii, spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import { APP_LABELS } from '../../utils/labels';
import {
  CategoryPickerSheet,
  ConfirmSheet,
  PersonPickerSheet,
} from '../shared/Pickers';
import { StatementsTab, TransfersTab } from './AccuracyTabs';

type Tr = ReturnType<typeof useT>;

/** Tabs counted from the review inbox. */
const TABS: { key: ReviewTab; field: keyof ReviewInbox; glyph: IconName }[] = [
  { key: 'missing', field: 'missing_purpose', glyph: 'edit' },
  { key: 'person', field: 'uncertain_person', glyph: 'user' },
  { key: 'duplicates', field: 'duplicate_candidates', glyph: 'group' },
  { key: 'refunds', field: 'unmatched_refunds', glyph: 'undo' },
  { key: 'pending', field: 'pending_too_long', glyph: 'clock' },
];
/** Tabs with their own data source (accuracy features). */
const EXTRA_TABS: { key: ReviewTab; glyph: IconName }[] = [
  { key: 'transfers', glyph: 'repeat' },
  { key: 'statements', glyph: 'bank' },
];
/** The common checks stay visible; the rest sit behind "More to check". */
const VISIBLE: ReviewTab[] = ['missing', 'person', 'duplicates'];

const tabLabel = (t: Tr, key: ReviewTab) =>
  t(`review.tab.${key}` as StringKey);

export function ReviewScreen({ params }: ScreenProps<'Review'>) {
  const t = useT();
  const [tab, setTab] = useState<ReviewTab>(params?.tab ?? 'missing');
  const [moreOpen, setMoreOpen] = useState(false);
  const inbox = useQuery(api => api.getReconciliation(), []);
  const count = (field: keyof ReviewInbox) =>
    inbox.data ? (inbox.data[field] as unknown[]).length : undefined;
  const shown = TABS.filter(x => VISIBLE.includes(x.key) || x.key === tab);
  const hidden = TABS.filter(x => !shown.includes(x));
  const extraShown = EXTRA_TABS.filter(x => x.key === tab);
  const hiddenCount = hidden.reduce((s, x) => s + (count(x.field) ?? 0), 0);
  const choose = (k: ReviewTab) => {
    setTab(k);
    setMoreOpen(false);
  };
  return (
    <Screen
      back
      title={t('review.title')}
      refreshing={inbox.refreshing}
      onRefresh={inbox.refetch}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabs}
      >
        {shown.map(x => {
          const n = count(x.field);
          const label = tabLabel(t, x.key);
          return (
            <Chip
              key={x.key}
              icon={x.glyph}
              label={
                n !== undefined ? t('review.tabCount', { label, n }) : label
              }
              selected={tab === x.key}
              onPress={() => choose(x.key)}
              accessibilityLabel={
                n !== undefined ? t('review.tabA11y', { label, n }) : label
              }
            />
          );
        })}
        {extraShown.map(x => (
          <Chip
            key={x.key}
            icon={x.glyph}
            label={tabLabel(t, x.key)}
            selected
            onPress={() => choose(x.key)}
          />
        ))}
        <Chip
          icon="list"
          label={
            hiddenCount
              ? t('review.moreTabsN', { n: hiddenCount })
              : t('review.moreTabs')
          }
          onPress={() => setMoreOpen(true)}
          accessibilityLabel={
            hiddenCount
              ? t('review.moreTabsN', { n: hiddenCount })
              : t('review.moreTabs')
          }
        />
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
      <Sheet
        visible={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={t('review.moreTabsTitle')}
      >
        {TABS.map(x => {
          const n = count(x.field);
          const label = tabLabel(t, x.key);
          return (
            <ListRow
              key={x.key}
              icon={x.glyph}
              title={label}
              right={
                n !== undefined ? (
                  <Badge label={String(n)} tone={n ? 'warning' : 'in'} />
                ) : undefined
              }
              chevron
              onPress={() => choose(x.key)}
              accessibilityLabel={
                n !== undefined ? t('review.tabA11y', { label, n }) : label
              }
            />
          );
        })}
        {EXTRA_TABS.map(x => (
          <ListRow
            key={x.key}
            icon={x.glyph}
            title={tabLabel(t, x.key)}
            chevron
            onPress={() => choose(x.key)}
            accessibilityLabel={tabLabel(t, x.key)}
          />
        ))}
      </Sheet>
    </Screen>
  );
}

function Intro({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <Text style={[type.body, styles.intro, { color: colors.textMuted }]}>
      {text}
    </Text>
  );
}

function AllClear({ body }: { body: string }) {
  const t = useT();
  return <PlainEmptyState glyph="checkCircle" title={t('review.clearTitle')} body={body} />;
}

function MissingPurpose({ list }: { list: Transaction[] }) {
  const nav = useNav();
  const t = useT();
  const money = useMoneyText();
  const mutate = useMutate();
  const { colors } = useTheme();
  const { hiddenIds } = useData();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [picking, setPicking] = useState(false);
  const items = list.filter(x => !hiddenIds.has(x.id));
  if (!items.length) {
    return <AllClear body={t('review.clear.missing')} />;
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
      <Intro text={t('review.intro.missing')} />
      <CategorySuggestionsCard ids={items.map(x => x.id)} />
      <BigActionButton
        glyph="tag"
        label={
          selected.size
            ? t('review.setTypeN', { n: selected.size })
            : t('review.setType')
        }
        disabled={!selected.size}
        onPress={() => setPicking(true)}
        testID="review-set-type"
        style={styles.mb}
      />
      <View style={styles.bulkBar}>
        <Chip
          icon={all ? 'checkbox' : 'checkboxOn'}
          label={all ? t('review.clearSelection') : t('review.selectAll')}
          onPress={() =>
            setSelected(all ? new Set() : new Set(items.map(x => x.id)))
          }
        />
      </View>
      <Card padded={false} style={styles.listCard}>
        {items.map(x => {
          const sel = selected.has(x.id);
          return (
            <View key={x.id} style={styles.selRow}>
              <Pressable
                onPress={() => toggle(x.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: sel }}
                accessibilityLabel={t('review.selectA11y', {
                  amount: money(x.amount_paise),
                  name: x.counterparty_raw ?? t('review.unknown'),
                })}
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
                    <Icon name="check" size={14} color={colors.onGold} />
                  ) : null}
                </View>
              </Pressable>
              <View style={styles.flex}>
                <TxnRow
                  t={x}
                  showDate={formatDateTime(x.occurred_at)}
                  onPress={() => nav.push('TransactionDetail', { id: x.id })}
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
                const x = items.find(y => y.id === id)!;
                await api.updateTransaction(id, {
                  category_id: c.id,
                  kind:
                    x.kind === 'unclassified'
                      ? x.direction === 'out'
                        ? 'expense'
                        : 'income'
                      : x.kind,
                  needs_review: false,
                });
              }
            },
            { success: t('review.typeSet', { n: ids.length, name: c.name }) },
          );
          setSelected(new Set());
        }}
      />
    </>
  );
}

function UncertainPerson({ list }: { list: Transaction[] }) {
  const mutate = useMutate();
  const t = useT();
  const { colors } = useTheme();
  const [target, setTarget] = useState<Transaction | null>(null);
  if (!list.length) {
    return <AllClear body={t('review.clear.person')} />;
  }
  return (
    <>
      <Intro text={t('review.intro.person')} />
      {list.map(x => (
        <Card key={x.id} style={styles.mb}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {t('review.payeeShows')}
              </Text>
              <Text style={[type.heading, { color: colors.text }]}>
                {x.counterparty_raw}
              </Text>
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {formatDateTime(x.occurred_at)} ·{' '}
                {x.app_source
                  ? APP_LABELS[x.app_source]
                  : t(`ui.source.${x.source}` as StringKey)}
              </Text>
            </View>
            <AmountText paise={x.amount_paise} direction={x.direction} />
          </View>
          <BigActionButton
            label={t('review.whoIsThis')}
            onPress={() => setTarget(x)}
            style={styles.mt}
          />
          <BigActionButton
            variant="secondary"
            label={t('review.notPerson')}
            style={styles.mtSm}
            onPress={() =>
              mutate(
                api => api.updateTransaction(x.id, { needs_review: false }),
                { success: t('review.notPersonDone') },
              )
            }
          />
        </Card>
      ))}
      <PersonPickerSheet
        visible={!!target}
        title={t('review.whoTitle', { name: target?.counterparty_raw ?? '' })}
        onClose={() => setTarget(null)}
        onPick={async p => {
          const x = target!;
          setTarget(null);
          await mutate(
            async api => {
              const updated = await api.updateTransaction(x.id, {
                ...(p.id
                  ? { person_id: p.id }
                  : { person_name: p.display_name }),
                needs_review: false,
              });
              if (updated.person_id && x.counterparty_raw) {
                await api.addAlias(updated.person_id, {
                  alias_type: x.counterparty_raw.includes('@')
                    ? 'upi_id'
                    : 'name',
                  value: x.counterparty_raw,
                  confirmed: true,
                });
              }
            },
            { success: t('review.linked', { name: p.display_name }) },
          );
        }}
      />
    </>
  );
}

function Duplicates({ list }: { list: DuplicateCandidate[] }) {
  const mutate = useMutate();
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  const [joining, setJoining] = useState<DuplicateCandidate | null>(null);
  if (!list.length) {
    return <AllClear body={t('review.clear.duplicates')} />;
  }
  const dir = (d: Transaction['direction']) =>
    d === 'in' ? `↓ ${t('ui.received')}` : `↑ ${t('ui.sent')}`;
  const field = (label: string, a: string, b: string) => (
    <View
      style={styles.cmpRow}
      key={label}
      accessible
      accessibilityLabel={`${label}: ${t('review.payment1')} ${a}. ${t(
        'review.payment2',
      )} ${b}.`}
    >
      <Text style={[type.caption, styles.cmpLabel, { color: colors.textMuted }]}>
        {label}
      </Text>
      <View style={styles.cmpCols}>
        <Text style={[type.body, styles.cmpCell, { color: colors.text }]}>
          {a}
        </Text>
        <Text
          style={[
            type.body,
            styles.cmpCell,
            { color: a === b ? colors.text : colors.warning },
          ]}
        >
          {b}
          {a !== b ? ' ·' : ''}
        </Text>
      </View>
    </View>
  );
  return (
    <>
      <Intro text={t('review.intro.duplicates')} />
      {list.map(d => {
        const { a, b, reason } = d;
        return (
          <Card key={`${a.id}-${b.id}`} style={styles.mb}>
            <Badge label={t('review.dupBadge')} tone="warning" />
            <Text style={[type.body, styles.mtSm, { color: colors.textMuted }]}>
              {reason}
            </Text>
            <View style={[styles.cmpCols, styles.mt]}>
              <Text
                style={[type.bodyStrong, styles.cmpCell, { color: colors.gold }]}
              >
                {t('review.payment1')}
              </Text>
              <Text
                style={[type.bodyStrong, styles.cmpCell, { color: colors.gold }]}
              >
                {t('review.payment2')}
              </Text>
            </View>
            {field(
              t('review.f.amount'),
              money(a.amount_paise),
              money(b.amount_paise),
            )}
            {field(t('review.f.direction'), dir(a.direction), dir(b.direction))}
            {field(
              t('review.f.when'),
              formatDateTime(a.occurred_at),
              formatDateTime(b.occurred_at),
            )}
            {field(
              t('review.f.payee'),
              a.counterparty_raw ?? '—',
              b.counterparty_raw ?? '—',
            )}
            {field(
              t('review.f.source'),
              t(`ui.source.${a.source}` as StringKey),
              t(`ui.source.${b.source}` as StringKey),
            )}
            {field(
              t('review.f.app'),
              a.app_source ? APP_LABELS[a.app_source] : '—',
              b.app_source ? APP_LABELS[b.app_source] : '—',
            )}
            {field(t('review.f.reference'), a.reference ?? '—', b.reference ?? '—')}
            {field(
              t('review.f.kind'),
              t(`ui.kind.${a.kind}` as StringKey),
              t(`ui.kind.${b.kind}` as StringKey),
            )}
            <Text style={[type.caption, styles.mtSm, { color: colors.textMuted }]}>
              {t('review.diffNote')}
            </Text>
            <BigActionButton
              label={t('review.join')}
              accessibilityHint={t('review.joinHint')}
              onPress={() => setJoining(d)}
              style={styles.mt}
              testID="review-join"
            />
            <BigActionButton
              variant="secondary"
              label={t('review.keepBoth')}
              style={styles.mtSm}
              onPress={() =>
                mutate(
                  async api => {
                    await api.updateTransaction(a.id, { needs_review: false });
                    await api.updateTransaction(b.id, { needs_review: false });
                  },
                  { success: t('review.keptBoth') },
                )
              }
            />
          </Card>
        );
      })}
      <ConfirmSheet
        visible={!!joining}
        onClose={() => setJoining(null)}
        title={t('review.joinTitle')}
        body={t('review.joinBody')}
        confirmLabel={t('review.join')}
        onConfirm={() => {
          const d = joining;
          setJoining(null);
          if (d) {
            mutate(api => api.mergeTransactions(d.a.id, d.b.id), {
              success: t('review.joined'),
            });
          }
        }}
      />
    </>
  );
}

function Refunds({ inbox }: { inbox: ReviewInbox }) {
  const mutate = useMutate();
  const nav = useNav();
  const t = useT();
  const { colors } = useTheme();
  if (!inbox.unmatched_refunds.length) {
    return <AllClear body={t('review.clear.refunds')} />;
  }
  return (
    <>
      <Intro text={t('review.intro.refunds')} />
      {inbox.unmatched_refunds.map(r => (
        <Card key={r.id} style={styles.mb}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={[type.body, { color: colors.text }]}>
                {r.note || t('review.refundExpected')}
              </Text>
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {r.state === 'partial'
                  ? t('review.refundPartly')
                  : t('review.refundWaiting')}
              </Text>
            </View>
            <AmountText paise={r.expected_paise} direction="in" />
          </View>
          <BigActionButton
            label={t('review.refundGot')}
            style={styles.mt}
            onPress={() =>
              mutate(api => api.updateRefund(r.id, { state: 'received' }), {
                success: t('review.refundGotDone'),
              })
            }
          />
          <BigActionButton
            variant="secondary"
            label={t('review.refundLost')}
            style={styles.mtSm}
            onPress={() =>
              mutate(api => api.updateRefund(r.id, { state: 'lost' }), {
                success: t('review.refundLostDone'),
              })
            }
          />
          <BigActionButton
            variant="secondary"
            label={t('review.refundOriginal')}
            glyph="receipt"
            style={styles.mtSm}
            onPress={() =>
              nav.push('TransactionDetail', { id: r.original_transaction_id })
            }
          />
        </Card>
      ))}
    </>
  );
}

function Pending({ list }: { list: Transaction[] }) {
  const mutate = useMutate();
  const nav = useNav();
  const t = useT();
  if (!list.length) {
    return <AllClear body={t('review.clear.pending')} />;
  }
  return (
    <>
      <Intro text={t('review.intro.pending')} />
      {list.map(x => (
        <Card key={x.id} style={styles.mb} padded={false}>
          <View style={styles.pad}>
            <TxnRow
              t={x}
              showDate={formatDateTime(x.occurred_at)}
              onPress={() => nav.push('TransactionDetail', { id: x.id })}
            />
            <BigActionButton
              label={t('review.wentThrough')}
              style={styles.mtSm}
              onPress={() =>
                mutate(
                  api => api.updateTransaction(x.id, { status: 'success' }),
                  { success: t('review.wentThroughDone') },
                )
              }
            />
            <BigActionButton
              variant="secondary"
              label={t('review.failed')}
              style={styles.mtSm}
              onPress={() =>
                mutate(
                  api => api.updateTransaction(x.id, { status: 'failed' }),
                  { success: t('review.failedDone') },
                )
              }
            />
          </View>
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabs: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  intro: { marginBottom: spacing.md },
  bulkBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  listCard: { paddingHorizontal: spacing.sm },
  selRow: { flexDirection: 'row', alignItems: 'center' },
  checkHit: {
    width: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    width: 26,
    height: 26,
    borderRadius: radii.sm / 2,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  mb: { marginBottom: spacing.md },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  pad: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  cmpRow: {
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BRAND.softLine,
  },
  cmpLabel: { marginBottom: 2 },
  cmpCols: { flexDirection: 'row' },
  cmpCell: { flex: 1, paddingRight: spacing.sm },
});
