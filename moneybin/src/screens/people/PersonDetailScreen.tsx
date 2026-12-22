import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import type {
  Obligation,
  PersonSummary,
  PersonTimelineRow,
  Transaction,
} from '../../api/types';
import {
  Avatar,
  Badge,
  BreakdownList,
  Button,
  Card,
  Chip,
  ErrorState,
  Icon,
  IconTile,
  InfoNote,
  ListRow,
  LoadingSkeleton,
  EmptyState,
  Screen,
  SearchBar,
  SectionHeader,
  SegmentedControl,
  Section,
  Row,
  Sheet,
  PrimaryButton,
  TextField,
} from '../../components';
import { SCREEN_PAD } from '../../theme/tokens';
import { TAB_BAR_SPACE } from '../../components/Screen';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useData } from '../../state/DataContext';
import { useT } from '../../state/PrefsContext';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { istDayKey } from '../../utils/date';
import { KIND_LABELS } from '../../utils/labels';
import { ShareLedgerButton } from '../groups/ShareLedgerButton';
import { useMoneyText } from '../insights/widgets';
import { ConfirmSheet, PersonPickerSheet } from '../shared/Pickers';
import { useContactPick } from '../shared/ContactPick';
import {
  AliasSheet,
  ObligationCard,
  ObligationSheet,
} from './PersonDetailParts';
import { AddMoneySheet } from './MoneyScreen';
import { HowThisWorks } from './DuesExplainer';
import { PersonAccuracySection } from './PersonAccuracy';
import { PersonProfileExtras } from './PersonProfileExtras';
import {
  ActionButton,
  DayHeader,
  MonthHeader,
  PeriodSheet,
  TimelineRow,
  YearHeader,
} from './PersonTimelineParts';
import {
  balanceOf,
  buildEntries,
  periodRange,
  PERIOD_CHIPS,
  type Entry,
  type PeriodSel,
} from './personTimeline';

/** A person's page. With only a name (a payment not linked to anyone yet) it shows the draft page. */
export function PersonDetailScreen({ params }: ScreenProps<'PersonDetail'>) {
  if (params?.id) {
    return <PersonPage id={params.id} />;
  }
  return <DraftPerson name={params?.name ?? ''} txId={params?.txId} />;
}

const PAGE = 40;

type SheetState =
  | null
  | 'edit'
  | 'more'
  | 'merge'
  | 'period'
  | 'alias'
  | 'dueKind'
  | 'dueGet'
  | 'dueGive'
  | { ob: Obligation };

function PersonPage({ id }: { id: string }) {
  const t = useT();
  const nav = useNav();
  const api = useApi();
  const mutate = useMutate();
  const money = useMoneyText();
  const { show } = useToast();
  const { colors } = useTheme();
  const { hiddenIds } = useData();
  const [view, setView] = useState<'payments' | 'details'>('payments');
  const [period, setPeriod] = useState<PeriodSel>({ key: 'all' });
  const [dir, setDir] = useState<'all' | 'in' | 'out'>('all');
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [sheet, setSheet] = useState<SheetState>(null);
  const [mergeTarget, setMergeTarget] = useState<{
    id: string;
    display_name: string;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exporting, setExporting] = useState(false);
  const today = istDayKey(new Date());
  const range = useMemo(() => periodRange(period, today), [period, today]);

  useEffect(() => {
    const h = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(h);
  }, [q]);

  const summary = useQuery(a => a.getPersonSummary(id), [id]);
  const first = useQuery(
    a =>
      a.getPersonTimeline(id, {
        ...range,
        direction: dir === 'all' ? undefined : dir,
        q: dq || undefined,
        limit: PAGE,
      }),
    [id, range.from, range.to, dir, dq],
  );
  const [extra, setExtra] = useState<PersonTimelineRow[]>([]);
  const [extraCursor, setExtraCursor] = useState<string | null | undefined>(
    undefined,
  );
  const [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => {
    setExtra([]);
    setExtraCursor(undefined);
  }, [first.data]);
  const cursor =
    extraCursor === undefined ? first.data?.next_cursor ?? null : extraCursor;
  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) {
      return;
    }
    setLoadingMore(true);
    try {
      const page = await api.getPersonTimeline(id, {
        ...range,
        direction: dir === 'all' ? undefined : dir,
        q: dq || undefined,
        limit: PAGE,
        cursor,
      });
      setExtra(e => [...e, ...page.items]);
      setExtraCursor(page.next_cursor);
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setLoadingMore(false);
    }
  }, [api, id, range, dir, dq, cursor, loadingMore, show]);

  const rows = useMemo(
    () => [...(first.data?.items ?? []), ...extra].filter(x => !hiddenIds.has(x.id)),
    [first.data, extra, hiddenIds],
  );
  const { entries } = useMemo(
    () => buildEntries(rows, first.data?.months ?? []),
    [rows, first.data],
  );

  const s = summary.data;
  if (view === 'details' && s) {
    return (
      <PersonDetails
        s={s}
        range={range}
        onBack={() => setView('payments')}
        onAlias={() => setSheet('alias')}
        sheet={sheet}
        setSheet={setSheet}
      />
    );
  }
  if (summary.loading || !s) {
    return (
      <Screen back>
        {summary.error ? (
          <ErrorState error={summary.error} onRetry={summary.reload} />
        ) : (
          <LoadingSkeleton hero={false} rows={5} />
        )}
      </Screen>
    );
  }

  const p = s.person;
  const name = p.display_name;
  const bal = balanceOf(s.receivable_outstanding_paise, s.payable_outstanding_paise);
  const sentence =
    bal.kind === 'get'
      ? t('up.p.owesYou', { n: name, a: money(bal.paise) })
      : bal.kind === 'give'
      ? t('up.p.youOwe', { n: name, a: money(bal.paise) })
      : t('up.p.clear', { n: name });
  const sentenceColor =
    bal.kind === 'get'
      ? colors.moneyIn
      : bal.kind === 'give'
      ? colors.moneyOut
      : colors.text;
  const totals = first.data?.totals;
  const owed = bal.kind !== 'clear';

  const exportReport = async () => {
    setExporting(true);
    try {
      const csv = await api.exportData({
        type: 'person',
        person_id: p.id,
        format: 'csv',
        ...range,
      });
      await Share.share({ title: t('person.exportTitle', { name }), message: csv });
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const pay = {
    paidBack: () =>
      nav.openAddPayment({
        direction: bal.kind === 'get' ? 'in' : 'out',
        kind: bal.kind === 'get' ? 'repayment_received' : 'repayment_made',
        person_id: p.id,
        person_name: name,
      }),
    add: () => nav.openAddPayment({ person_id: p.id, person_name: name }),
  };
  const remind = () =>
    Share.share({
      message: t('v5.p.requestMsg', { n: name, a: money(bal.paise) }),
    }).catch(() => undefined);

  const chipLabel = (k: PeriodSel['key']) =>
    t(
      k === 'month'
        ? 'v5.chip.month'
        : k === 'lastMonth'
        ? 'v5.chip.lastMonth'
        : k === 'year'
        ? 'v5.chip.year'
        : k === 'all'
        ? 'v5.chip.all'
        : 'v5.chip.pick',
    );

  const header = (
    <View>
      <Card style={styles.heroCard}>
      <View style={styles.hero}>
        <Pressable
          onPress={() => setSheet('edit')}
          accessibilityRole="button"
          accessibilityLabel={t('v5.a.edit')}
          testID="person-name"
          style={styles.heroTap}
        >
          <Avatar name={name} size={56} />
          <Text style={[type.title, styles.center, { color: colors.text }]} numberOfLines={2}>
            {name}
          </Text>
        </Pressable>
        <Text
          style={[type.bodyStrong, styles.center, { color: sentenceColor }]}
          testID={
            bal.kind === 'get'
              ? 'person-owes-you'
              : bal.kind === 'give'
              ? 'person-you-owe'
              : undefined
          }
        >
          {sentence}
        </Text>
        {totals ? (
          <Text style={[type.caption, styles.center, { color: colors.textMuted }]}>
            {t('v5.p.period', {
              g: money(totals.got_paise),
              p: money(totals.paid_paise),
            })}
          </Text>
        ) : null}
        <View style={styles.tones}>
          <View style={[styles.tone, { backgroundColor: colors.moneyInBg }]} testID="person-to-get">
            <IconTile icon="arrowIn" tone="in" />
            <Text style={[type.caption, { color: colors.moneyIn }]}>{t('v6s.tag.get.a')}</Text>
            <Text style={[type.bodyStrong, { color: colors.moneyIn }]}>
              {money(s.receivable_outstanding_paise)}
            </Text>
          </View>
          <View style={[styles.tone, { backgroundColor: colors.moneyOutBg }]} testID="person-to-give">
            <IconTile icon="arrowOut" tone="out" />
            <Text style={[type.caption, { color: colors.moneyOut }]}>{t('v6s.tag.give.a')}</Text>
            <Text style={[type.bodyStrong, { color: colors.moneyOut }]}>
              {money(s.payable_outstanding_paise)}
            </Text>
          </View>
        </View>
        <PrimaryButton
          icon="plus"
          variant="soft"
          label={t('v6s.due.add')}
          onPress={() => setSheet('dueKind')}
          style={styles.addDue}
          testID="person-add-due"
        />
        <HowThisWorks testID="person-dues-how" />
      </View>
      </Card>

      <View style={styles.actions}>
        <ActionButton
          icon="plus"
          label={t('v5.a.add')}
          onPress={pay.add}
          testID={owed ? 'person-add-payment' : 'person-main-action'}
        />
        {owed ? (
          <ActionButton
            icon="check"
            label={t('v5.a.paidBack')}
            onPress={pay.paidBack}
            testID="person-main-action"
          />
        ) : null}
        {bal.kind === 'get' ? (
          <ActionButton
            icon="share"
            label={t('v5.a.remind')}
            onPress={remind}
            testID="person-request"
          />
        ) : null}
        <ActionButton
          icon="edit"
          label={t('v5.a.edit')}
          onPress={() => setSheet('edit')}
          testID="person-edit"
        />
        <ActionButton
          icon="merge"
          label={t('v5.a.merge')}
          onPress={() => setSheet('merge')}
          testID="person-merge"
        />
        <ActionButton
          icon="dots"
          label={t('v5.a.more')}
          onPress={() => setSheet('more')}
          testID="person-more"
        />
      </View>

      {s.unclassified_count > 0 ? (
        <InfoNote
          tone="warning"
          text={t('person.unsorted', {
            amount: money(s.unclassified_paise),
            n: s.unclassified_count,
          })}
        />
      ) : null}

      <View style={styles.chips}>
        {PERIOD_CHIPS.map(k => (
          <Chip
            key={k}
            compact
            label={chipLabel(k)}
            selected={period.key === k}
            onPress={() => setPeriod({ key: k } as PeriodSel)}
          />
        ))}
        <Chip
          compact
          label={
            period.key === 'pick'
              ? period.month
                ? `${period.year}-${period.month}`
                : period.year
              : t('v5.chip.pick')
          }
          selected={period.key === 'pick'}
          onPress={() => setSheet('period')}
          accessibilityLabel={t('v5.chip.pick')}
        />
      </View>
      <View style={styles.filterRow}>
        <View style={styles.flex}>
          <SegmentedControl<'all' | 'in' | 'out'>
            accessibilityLabel={t('v5.f.tabs')}
            testIDPrefix="person-filter"
            value={dir}
            onChange={setDir}
            options={[
              { value: 'all', label: t('v5.f.all') },
              { value: 'in', label: t('v5.f.got') },
              { value: 'out', label: t('v5.f.paid') },
            ]}
          />
        </View>
        <Pressable
          onPress={() => {
            if (searching) {
              setQ('');
            }
            setSearching(!searching);
          }}
          accessibilityRole="button"
          accessibilityLabel={t('v5.search')}
          testID="person-search-toggle"
          style={styles.searchBtn}
        >
          <Icon name="search" size={22} color={colors.accent} />
        </Pressable>
      </View>
      {searching ? (
        <View style={styles.searchWrap}>
          <SearchBar
            value={q}
            onChangeText={setQ}
            placeholder={t('v5.search')}
            autoFocus
            testID="person-search"
          />
        </View>
      ) : null}
    </View>
  );

  const renderItem = ({ item }: { item: Entry }) => {
    switch (item.type) {
      case 'year':
        return <YearHeader year={item.year} />;
      case 'month':
        return <MonthHeader month={item.month} total={item.total} />;
      case 'day':
        return <DayHeader day={item.day} />;
      default:
        return (
          <TimelineRow
            tx={item.tx}
            onPress={() => nav.push('TransactionDetail', { id: item.tx.id })}
          />
        );
    }
  };

  return (
    <Screen back scroll={false}>
      <FlatList
        testID="person-chat"
        data={entries}
        keyExtractor={e => e.key}
        renderItem={renderItem}
        initialNumToRender={24}
        windowSize={9}
        onEndReachedThreshold={0.6}
        onEndReached={loadMore}
        refreshing={first.refreshing}
        onRefresh={() => {
          first.refetch();
          summary.refetch();
        }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        ListEmptyComponent={
          first.loading ? (
            <LoadingSkeleton hero={false} rows={4} />
          ) : first.error && !first.data ? (
            <ErrorState error={first.error} onRetry={first.reload} compact />
          ) : (
            <EmptyState
              icon="receipt"
              title={t(dq || dir !== 'all' ? 'v5.empty.found' : 'v5.empty')}
              actionLabel={t('v5.a.add')}
              onAction={pay.add}
            />
          )
        }
        ListFooterComponent={
          cursor ? (
            <Button
              label={t('v5.more.show')}
              variant="outline"
              loading={loadingMore}
              onPress={loadMore}
              testID="person-show-more"
              style={styles.mtSm}
            />
          ) : (
            <View />
          )
        }
      />

      <Sheet
        visible={sheet === 'dueKind'}
        onClose={() => setSheet(null)}
        title={t('v6s.due.add')}
      >
        <Section>
          <Row
            icon="arrowIn"
            tone="in"
            title={t('v6s.due.get')}
            onPress={() => setSheet('dueGet')}
            testID="person-due-get"
          />
          <Row
            icon="arrowOut"
            tone="out"
            title={t('v6s.due.give')}
            onPress={() => setSheet('dueGive')}
            testID="person-due-give"
          />
        </Section>
      </Sheet>
      <AddMoneySheet
        side="receive"
        visible={sheet === 'dueGet'}
        initialPersonId={p.id}
        onClose={() => setSheet(null)}
      />
      <AddMoneySheet
        side="pay"
        visible={sheet === 'dueGive'}
        initialPersonId={p.id}
        onClose={() => setSheet(null)}
      />
      <PeriodSheet
        visible={sheet === 'period'}
        onClose={() => setSheet(null)}
        value={period}
        onPick={setPeriod}
        today={today}
      />
      <EditNameSheet
        visible={sheet === 'edit'}
        s={s}
        onClose={() => setSheet(null)}
      />
      <Sheet
        visible={sheet === 'more'}
        onClose={() => setSheet(null)}
        title={t('v5.m.title')}
      >
        <Section>
          <Row
            icon="list"
          tone="slate"
            title={t('v5.m.details')}
            onPress={() => {
              setSheet(null);
              setView('details');
            }}
            testID="person-details"
          />
          <Row
            icon="share"
          tone="info"
            title={exporting ? '…' : t('v5.m.export')}
            onPress={() => {
              setSheet(null);
              exportReport();
            }}
            testID="person-export"
          />
          <Row
            icon="close"
            danger
            title={t('v5.m.delete')}
            onPress={() => {
              setSheet(null);
              setConfirmDelete(true);
            }}
            testID="person-delete"
          />
        </Section>
      </Sheet>
      <PersonPickerSheet
        visible={sheet === 'merge'}
        title={t('person.mergePick', { name })}
        excludeId={p.id}
        allowCreate={false}
        onClose={() => setSheet(null)}
        onPick={x => {
          setSheet(null);
          if (x.id) {
            setMergeTarget({ id: x.id, display_name: x.display_name });
          }
        }}
      />
      <ConfirmSheet
        visible={!!mergeTarget}
        onClose={() => setMergeTarget(null)}
        title={t('person.mergeQ', { other: mergeTarget?.display_name ?? '', name })}
        body={t('person.mergeBody', { other: mergeTarget?.display_name ?? '', name })}
        confirmLabel={t('person.mergeOk')}
        onConfirm={async () => {
          const target = mergeTarget;
          setMergeTarget(null);
          if (target) {
            await mutate(x => x.mergePersons(p.id, target.id), {
              success: t('person.merged', { other: target.display_name, name }),
            });
          }
        }}
      />
      <ConfirmSheet
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        danger
        title={t('person.deleteQ', { name })}
        body={t('person.deleteBody')}
        confirmLabel={t('person.deleteOk')}
        onConfirm={async () => {
          setConfirmDelete(false);
          await mutate(a => a.deletePerson(p.id), { success: t('person.deleted') });
          nav.pop();
        }}
      />
    </Screen>
  );
}

/** Rename by typing or from the phone's contacts (the phone number is saved so payments match later). */
function EditNameSheet({
  visible,
  s,
  onClose,
}: {
  visible: boolean;
  s: PersonSummary;
  onClose: () => void;
}) {
  const t = useT();
  const mutate = useMutate();
  const api = useApi();
  const { show } = useToast();
  const [name, setName] = useState(s.person.display_name);
  const [note, setNote] = useState(s.person.note ?? '');
  const [phone, setPhone] = useState<string | null>(null);
  useEffect(() => {
    if (visible) {
      setName(s.person.display_name);
      setNote(s.person.note ?? '');
      setPhone(null);
    }
  }, [visible, s.person.display_name, s.person.note]);
  const contact = useContactPick(c => {
    setName(c.name);
    setPhone(c.phone || null);
  });
  const save = async () => {
    const old = s.person.display_name;
    const next = name.trim();
    const res = await mutate(
      a =>
        a.updatePerson(s.person.id, { display_name: next, note: note.trim() || null }),
      { success: t('v5.e.nameSaved') },
    );
    if (!res) {
      return;
    }
    if (next !== old) {
      // keep the old name matching this person (payments often arrive under it)
      await api
        .addAlias(s.person.id, { alias_type: 'name', value: old, confirmed: true })
        .catch(() => undefined);
    }
    if (phone) {
      try {
        await api.addIdentity(s.person.id, { kind: 'phone', value: phone });
        show({ message: t('v5.e.phoneSaved') });
      } catch (e) {
        show({ message: errorMessage(e), tone: 'error' });
      }
    }
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t('v5.e.title')}>
      {contact.supported ? (
        <Section>
          <Row
            icon="contact"
          tone="info"
            title={t('v5.e.pick')}
            onPress={contact.busy ? undefined : contact.pick}
            testID="person-pick-contact"
          />
        </Section>
      ) : null}
      <TextField
        label={t('people.new.name')}
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        testID="person-edit-name"
      />
      <TextField
        label={t('people.new.note')}
        value={note}
        onChangeText={setNote}
        testID="person-edit-note"
      />
      <PrimaryButton
        label={t('person.editSheet.save')}
        disabled={!name.trim()}
        onPress={save}
        testID="person-edit-save"
        style={styles.mtSm}
      />
    </Sheet>
  );
}

/** Loans, payment details, groups and the rest, kept off the main view. */
function PersonDetails({
  s,
  range,
  onBack,
  onAlias,
  sheet,
  setSheet,
}: {
  s: PersonSummary;
  range: { from?: string; to?: string };
  onBack: () => void;
  onAlias: () => void;
  sheet: SheetState;
  setSheet: (x: SheetState) => void;
}) {
  const t = useT();
  const mutate = useMutate();
  const { colors } = useTheme();
  const p = s.person;
  const name = p.display_name;
  const kindLabel = (k: string) => {
    const key = `ui.kind.${k}`;
    const v = t(key as StringKey);
    return v === key ? KIND_LABELS[k as keyof typeof KIND_LABELS] ?? k : v;
  };
  const open = s.obligations.filter(o => o.state === 'open' || o.state === 'disputed');
  const closed = s.obligations.filter(o => !(o.state === 'open' || o.state === 'disputed'));
  return (
    <Screen back={onBack} title={name}>
      <Text style={[type.caption, { color: colors.textMuted }]}>
        {t(s.transaction_count === 1 ? 'person.count.one' : 'person.count.other', {
          n: s.transaction_count,
        })}
      </Text>

      <SectionHeader title={t('person.loans')} />
      {s.obligations.length === 0 ? (
        <Text style={[type.body, { color: colors.textMuted }]}>
          {t('person.loansNone')}
        </Text>
      ) : (
        [...open, ...closed].map(o => (
          <ObligationCard key={o.id} o={o} onPress={() => setSheet({ ob: o })} />
        ))
      )}

      {s.by_kind.length ? (
        <>
          <SectionHeader title={t('person.byKind')} />
          <Card>
            <BreakdownList
              rows={s.by_kind.map(k => ({
                key: `${k.kind}-${k.direction}`,
                label: `${k.direction === 'in' ? '↓' : '↑'} ${kindLabel(k.kind)}`,
                value: k.total_paise,
                sub: t(
                  k.count === 1 ? 'person.byKindCount.one' : 'person.byKindCount.other',
                  { n: k.count },
                ),
              }))}
              limit={10}
            />
          </Card>
        </>
      ) : null}

      <SectionHeader
        title={t('person.aliases')}
        actionLabel={t('common.add')}
        onAction={onAlias}
      />
      <Card padded={false} style={styles.listCard}>
        {p.aliases.length === 0 ? (
          <Text style={[type.body, styles.pad, { color: colors.textMuted }]}>
            {t('person.aliasNone')}
          </Text>
        ) : (
          p.aliases.map((a, i) => (
            <ListRow
              key={a.id}
              title={a.value}
              subtitle={t(`person.alias.${a.alias_type}` as StringKey)}
              divider={i < p.aliases.length - 1}
              right={
                a.confirmed ? (
                  <Badge label={t('person.alias.ok')} tone="in" />
                ) : (
                  <Button
                    label={t('person.alias.confirm')}
                    size="sm"
                    variant="outline"
                    onPress={() =>
                      mutate(
                        x =>
                          x.addAlias(p.id, {
                            alias_type: a.alias_type,
                            value: a.value,
                            confirmed: true,
                          }),
                        { success: t('person.alias.confirmed') },
                      )
                    }
                  />
                )
              }
            />
          ))
        )}
      </Card>

      <PersonAccuracySection person={p} range={range} />
      <PersonProfileExtras person={p} range={range} />
      <ShareLedgerButton personId={p.id} name={name} />

      <AliasSheet
        visible={sheet === 'alias'}
        personId={p.id}
        onClose={() => setSheet(null)}
      />
      {typeof sheet === 'object' && sheet && 'ob' in sheet ? (
        <ObligationSheet o={sheet.ob} onClose={() => setSheet(null)} />
      ) : null}
    </Screen>
  );
}

/** A payment name that is not in People yet: one clear button adds it and links every matching payment. */
function DraftPerson({ name, txId }: { name: string; txId?: string }) {
  const t = useT();
  const api = useApi();
  const nav = useNav();
  const mutate = useMutate();
  const money = useMoneyText();
  const { colors } = useTheme();
  const { show: toast } = useToast();
  const [adding, setAdding] = useState(false);
  const [personId, setPersonId] = useState<string | null>(null);
  const found = useQuery(async a => {
    const people = await a.listPersons(name);
    const key = name.trim().toLowerCase();
    const person = people.find(
      p =>
        p.display_name.trim().toLowerCase() === key ||
        p.aliases.some(x => x.value.trim().toLowerCase() === key),
    );
    const page = await a.listTransactions({ q: name, limit: 100 });
    const mine = page.items.filter(
      x =>
        x.id === txId ||
        (x.counterparty_raw ?? '').trim().toLowerCase() === key ||
        (x.person_name ?? '').trim().toLowerCase() === key,
    );
    return { person: person ?? null, mine };
  }, [name, txId]);
  const resolved = personId ?? found.data?.person?.id ?? null;
  if (resolved) {
    return <PersonPage id={resolved} />;
  }
  const mine: Transaction[] = found.data?.mine ?? [];
  const got = mine.filter(x => x.direction === 'in' && x.status === 'success');
  const paid = mine.filter(x => x.direction === 'out' && x.status === 'success');
  const sum = (l: Transaction[]) => l.reduce((n, x) => n + x.amount_paise, 0);

  const add = async () => {
    setAdding(true);
    try {
      const person = await mutate(a => a.createPerson({ display_name: name.trim() }));
      if (!person) {
        return;
      }
      const upis = new Set<string>();
      let linked = 0;
      for (const x of mine) {
        if (!x.person_id) {
          const r = await mutate(a => a.updateTransaction(x.id, { person_id: person.id }), {
            silentError: true,
          });
          if (r) {
            linked += 1;
          }
        }
        if (x.upi_id) {
          upis.add(x.upi_id);
        }
      }
      // remember who this is, so the next payment from the same name or UPI id links by itself
      await api
        .addIdentity(person.id, { kind: 'name_alias', value: name.trim() })
        .catch(() => undefined);
      for (const u of upis) {
        await api.addIdentity(person.id, { kind: 'upi_id', value: u }).catch(() => undefined);
      }
      const msg = t('v5.d.added', { n: name });
      toast({
        message: linked > 0 ? `${msg} · ${t('v5.d.linked', { c: linked })}` : msg,
      });
      setPersonId(person.id);
    } finally {
      setAdding(false);
    }
  };
  return (
    <Screen back>
      <View style={styles.hero}>
        <Avatar name={name} size={56} muted />
        <Text style={[type.title, styles.center, { color: colors.text }]} numberOfLines={2}>
          {name}
        </Text>
        <Text style={[type.caption, styles.center, { color: colors.textMuted }]}>
          {t('v5.d.sub')}
        </Text>
        {mine.length ? (
          <Text style={[type.caption, styles.center, { color: colors.textMuted }]}>
            {t('v5.p.period', { g: money(sum(got)), p: money(sum(paid)) })}
          </Text>
        ) : null}
      </View>
      <PrimaryButton
        label={t('v5.d.add')}
        icon="plus"
        loading={adding}
        onPress={add}
        testID="person-draft-add"
      />
      <View style={styles.mtSm} />
      {found.loading ? (
        <LoadingSkeleton hero={false} rows={3} />
      ) : (
        mine.map(x => (
          <TimelineRow
            key={x.id}
            tx={{ ...x, source_labels: [], account_label: null }}
            onPress={() => nav.push('TransactionDetail', { id: x.id })}
          />
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  heroCard: { marginBottom: spacing.lg },
  hero: { alignItems: 'center', gap: spacing.xs },
  tones: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md, alignSelf: 'stretch' },
  tone: { flex: 1, borderRadius: 16, padding: spacing.md, gap: spacing.xxs },
  addDue: { alignSelf: 'stretch', marginTop: spacing.md },
  heroTap: { alignItems: 'center', gap: spacing.sm },
  center: { textAlign: 'center' },
  actions: { flexDirection: 'row', marginBottom: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: spacing.xs },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  searchBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: { marginTop: spacing.sm },
  list: {
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: TAB_BAR_SPACE + spacing.xl,
  },
  mtSm: { marginTop: spacing.sm },
  listCard: { paddingHorizontal: spacing.lg },
  pad: { padding: spacing.lg },
});
