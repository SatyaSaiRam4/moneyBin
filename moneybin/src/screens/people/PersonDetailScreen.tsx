import React, { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import type { AliasType, Obligation, PersonSummary } from '../../api/types';
import {
  ActionTile,
  AmountText,
  Avatar,
  Badge,
  BigActionButton,
  BreakdownList,
  Button,
  Card,
  ErrorState,
  InfoNote,
  ListRow,
  LoadingSkeleton,
  MoreOptions,
  PlainEmptyState,
  ProgressBar,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  TextField,
  TileGrid,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useData } from '../../state/DataContext';
import { useT } from '../../state/PrefsContext';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import {
  addDaysToKey,
  dayHeading,
  formatDate,
  formatTime,
  formatDayKey,
  isDayKey,
  istDayKey,
} from '../../utils/date';
import { KIND_LABELS } from '../../utils/labels';
import { ShareLedgerButton } from '../groups/ShareLedgerButton';
import { useMoneyText } from '../insights/widgets';
import { ConfirmSheet, PersonPickerSheet } from '../shared/Pickers';
import { PersonAccuracySection } from './PersonAccuracy';
import { PersonProfileExtras } from './PersonProfileExtras';

type Range = 'all' | '30d' | '90d' | 'year';
const RANGES: Range[] = ['all', '30d', '90d', 'year'];

function rangeOf(r: Range): { from?: string; to?: string } {
  const today = istDayKey(new Date());
  if (r === '30d') {
    return { from: addDaysToKey(today, -29), to: today };
  }
  if (r === '90d') {
    return { from: addDaysToKey(today, -89), to: today };
  }
  if (r === 'year') {
    return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
  return {};
}

export function PersonDetailScreen({ params }: ScreenProps<'PersonDetail'>) {
  const t = useT();
  const [range, setRange] = useState<Range>('all');
  const r = useMemo(() => rangeOf(range), [range]);
  const summary = useQuery(
    api => api.getPersonSummary(params.id, r),
    [params.id, r.from, r.to],
  );
  const name = summary.data?.person.display_name;
  return (
    <Screen
      back
      title={name ?? t('person.title')}
      subtitle={name ? t('person.sub', { name }) : undefined}
      guide={{
        key: 'person',
        steps: [
          { glyph: '🤝', text: t('person.guide.1') },
          { glyph: '💰', text: t('person.guide.2') },
          { glyph: '📋', text: t('person.guide.3') },
        ],
      }}
      refreshing={summary.refreshing}
      onRefresh={summary.refetch}
    >
      <QueryView query={summary}>
        {s => <Body s={s} range={range} setRange={setRange} r={r} />}
      </QueryView>
    </Screen>
  );
}

function Body({
  s,
  range,
  setRange,
  r,
}: {
  s: PersonSummary;
  range: Range;
  setRange: (r: Range) => void;
  r: { from?: string; to?: string };
}) {
  const t = useT();
  const nav = useNav();
  const api = useApi();
  const mutate = useMutate();
  const money = useMoneyText();
  const { show } = useToast();
  const { colors } = useTheme();
  const { hiddenIds } = useData();
  const p = s.person;
  const name = p.display_name;
  const history = useQuery(
    a => a.listPersonTransactions(p.id, { ...r, limit: 100 }),
    [p.id, r.from, r.to],
  );
  const [sheet, setSheet] = useState<
    null | 'alias' | 'merge' | 'edit' | { ob: Obligation }
  >(null);
  const [mergeTarget, setMergeTarget] = useState<{
    id: string;
    display_name: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const kindLabel = (k: string) => {
    const key = `ui.kind.${k}`;
    const v = t(key as StringKey);
    return v === key ? KIND_LABELS[k as keyof typeof KIND_LABELS] ?? k : v;
  };
  const rangeLabel = (x: Range) => t(`person.range.${x}` as StringKey);

  const exportReport = async () => {
    setExporting(true);
    try {
      const csv = await api.exportData({
        type: 'person',
        person_id: p.id,
        format: 'csv',
        ...r,
      });
      await Share.share({
        title: t('person.exportTitle', { name }),
        message: csv,
      });
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const openObs = s.obligations.filter(
    o => o.state === 'open' || o.state === 'disputed',
  );
  const closedObs = s.obligations.filter(
    o => !(o.state === 'open' || o.state === 'disputed'),
  );
  const theyOwe = s.receivable_outstanding_paise;
  const iOwe = s.payable_outstanding_paise;

  const pay = {
    theyRepaid: () =>
      nav.openAddPayment({
        direction: 'in',
        kind: 'repayment_received',
        person_id: p.id,
        person_name: name,
      }),
    iRepaid: () =>
      nav.openAddPayment({
        direction: 'out',
        kind: 'repayment_made',
        person_id: p.id,
        person_name: name,
      }),
    lend: () =>
      nav.openAddPayment({
        direction: 'out',
        kind: 'loan_given',
        person_id: p.id,
        person_name: name,
      }),
    add: () => nav.openAddPayment({ person_id: p.id, person_name: name }),
  };
  const actions: {
    key: keyof typeof pay;
    glyph: string;
    label: string;
    hint: string;
    testID: string;
  }[] = [
    {
      key: 'theyRepaid',
      glyph: '💰',
      label: t('person.theyRepaid', { name }),
      hint: t('person.theyRepaidHint'),
      testID: 'person-they-repaid',
    },
    {
      key: 'iRepaid',
      glyph: '💸',
      label: t('person.iRepaid', { name }),
      hint: t('person.iRepaidHint'),
      testID: 'person-i-repaid',
    },
    {
      key: 'lend',
      glyph: '🤲',
      label: t('person.lend'),
      hint: t('person.lendHint'),
      testID: 'person-lend',
    },
    {
      key: 'add',
      glyph: '✍️',
      label: t('person.addPay'),
      hint: t('person.addPayHint'),
      testID: 'person-add-payment',
    },
  ];

  const net = theyOwe - iOwe;
  const sentence =
    net > 0
      ? t('up.p.owesYou', { n: name, a: money(net) })
      : net < 0
      ? t('up.p.youOwe', { n: name, a: money(-net) })
      : t('up.p.clear', { n: name });
  const sentenceColor =
    net > 0 ? colors.moneyIn : net < 0 ? colors.moneyOut : colors.text;
  const request = () =>
    Share.share({
      message: t('up.p.requestMsg', { n: name, a: money(Math.max(net, 0)) }),
    }).catch(() => undefined);
  const owed = net !== 0;
  const bigBtn = (
    glyph: string,
    label: string,
    onPress: () => void,
    testID: string,
  ) => (
    <Pressable
      key={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [
        styles.act,
        {
          backgroundColor: colors.surface2,
          borderColor: colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text style={type.heading}>{glyph}</Text>
      <Text
        style={[type.caption, styles.actText, { color: colors.text }]}
        maxFontSizeMultiplier={1.4}
      >
        {label}
      </Text>
    </Pressable>
  );
  const visibleTxns = (history.data?.items ?? []).filter(
    x => !hiddenIds.has(x.id),
  );
  const days: { key: string; items: typeof visibleTxns }[] = [];
  visibleTxns.forEach(x => {
    const key = istDayKey(x.occurred_at);
    const last = days[days.length - 1];
    if (last && last.key === key) {
      last.items.push(x);
    } else {
      days.push({ key, items: [x] });
    }
  });

  return (
    <>
      <View style={styles.hero}>
        <Avatar name={name} size={72} />
        {p.note ? (
          <Text style={[type.body, styles.center, { color: colors.textMuted }]}>
            {p.note}
          </Text>
        ) : null}
        <Text
          style={[type.title, styles.center, { color: sentenceColor }]}
          testID={
            net > 0 ? 'person-owes-you' : net < 0 ? 'person-you-owe' : undefined
          }
          accessibilityRole="header"
        >
          {sentence}
        </Text>
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {t(
            s.transaction_count === 1
              ? 'person.count.one'
              : 'person.count.other',
            { n: s.transaction_count },
          )}
        </Text>
      </View>
      <View style={styles.actRow}>
        {net > 0
          ? bigBtn('📩', t('up.p.request'), request, 'person-request')
          : null}
        {owed
          ? bigBtn(
              '✅',
              t('up.p.paidBack'),
              net > 0 ? pay.theyRepaid : pay.iRepaid,
              'person-main-action',
            )
          : null}
        {bigBtn(
          '✍️',
          t('up.p.addPayment'),
          pay.add,
          owed ? 'person-add-payment' : 'person-main-action',
        )}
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

      {history.loading ? (
        <LoadingSkeleton hero={false} rows={4} />
      ) : history.error && !history.data ? (
        <ErrorState error={history.error} onRetry={history.reload} compact />
      ) : visibleTxns.length === 0 ? (
        <PlainEmptyState
          glyph="📋"
          title={t('up.p.noChat')}
          actionLabel={t('up.p.addPayment')}
          actionGlyph="＋"
          onAction={pay.add}
        />
      ) : (
        <View testID="person-chat">
          {days.map(d => (
            <View key={d.key}>
              <Text
                style={[
                  type.caption,
                  styles.dayHead,
                  { color: colors.textMuted },
                ]}
              >
                {dayHeading(d.key)}
              </Text>
              {d.items.map(x => {
                const got = x.direction === 'in';
                return (
                  <View
                    key={x.id}
                    style={[styles.bubbleRow, got ? styles.left : styles.right]}
                  >
                    <Pressable
                      onPress={() =>
                        nav.push('TransactionDetail', { id: x.id })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`${t(
                        got ? 'up.p.gotBubble' : 'up.p.paidBubble',
                      )} ${money(x.amount_paise)}, ${formatDate(
                        x.occurred_at,
                      )}`}
                      style={[
                        styles.bubble,
                        {
                          backgroundColor: got
                            ? colors.moneyInBg
                            : colors.moneyOutBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          type.body,
                          {
                            color: got ? colors.moneyIn : colors.moneyOut,
                            fontWeight: '700',
                          },
                        ]}
                      >
                        {got ? '↓ ' : '↑ '}
                        {money(x.amount_paise)}
                      </Text>
                      {x.purpose || x.note || x.category_name ? (
                        <Text
                          style={[type.caption, { color: colors.text }]}
                          numberOfLines={2}
                        >
                          {x.purpose ?? x.note ?? x.category_name}
                        </Text>
                      ) : null}
                      <Text
                        style={[
                          type.caption,
                          styles.time,
                          { color: colors.textMuted },
                        ]}
                      >
                        {formatTime(x.occurred_at)}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      )}

      <View style={styles.mt}>
        <MoreOptions
          label={t('up.p.details')}
          openLabel={t('up.p.details')}
          testID="person-details"
        >
          <Button
            label={t('person.edit')}
            variant="outline"
            onPress={() => setSheet('edit')}
            testID="person-edit"
          />
          <Text style={[type.bodyStrong, styles.mt, { color: colors.text }]}>
            {t('person.otherActions')}
          </Text>
          <View style={styles.mtSm}>
            <TileGrid>
              {actions
                .filter(a => a.key !== 'add')
                .map(a => (
                  <ActionTile
                    key={a.key}
                    glyph={a.glyph}
                    title={a.label}
                    subtitle={a.hint}
                    onPress={pay[a.key]}
                    testID={a.testID}
                  />
                ))}
            </TileGrid>
          </View>

          <SectionHeader title={t('person.loans')} />
          {s.obligations.length === 0 ? (
            <Text style={[type.body, { color: colors.textMuted }]}>
              {t('person.loansNone')}
            </Text>
          ) : (
            <>
              {openObs.map(o => (
                <ObligationCard
                  key={o.id}
                  o={o}
                  onPress={() => setSheet({ ob: o })}
                />
              ))}
              {closedObs.map(o => (
                <ObligationCard
                  key={o.id}
                  o={o}
                  onPress={() => setSheet({ ob: o })}
                />
              ))}
            </>
          )}

          <SectionHeader title={t('person.totals', { name })} />
          <SegmentedControl
            options={RANGES.map(x => ({ value: x, label: rangeLabel(x) }))}
            value={range}
            onChange={setRange}
            accessibilityLabel={t('person.range')}
          />
          <Card style={styles.mt}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={[type.body, { color: colors.textMuted }]}>
                  {t('person.paidThem')}
                </Text>
                <AmountText
                  paise={s.total_sent_paise}
                  direction="out"
                  size="md"
                />
              </View>
              <View style={styles.flex}>
                <Text style={[type.body, { color: colors.textMuted }]}>
                  {t('person.gotFrom')}
                </Text>
                <AmountText
                  paise={s.total_received_paise}
                  direction="in"
                  size="md"
                />
              </View>
            </View>
            <View
              style={[styles.divider, { backgroundColor: colors.border }]}
            />
            <Text style={[type.body, { color: colors.textMuted }]}>
              {t('person.diff')}
            </Text>
            <AmountText
              paise={s.net_outgoing_paise}
              size="large"
              arrow={false}
              color={colors.text}
            />
            <Text
              style={[
                type.body,
                { color: colors.warning, marginTop: spacing.xs },
              ]}
            >
              {t('person.diffWarn')}
            </Text>
            <Text style={[type.caption, { color: colors.textMuted }]}>
              {t('person.diffWhy')}
            </Text>
          </Card>

          {s.by_kind.length ? (
            <>
              <SectionHeader title={t('person.byKind')} />
              <Card>
                <BreakdownList
                  rows={s.by_kind.map(k => ({
                    key: `${k.kind}-${k.direction}`,
                    label: `${k.direction === 'in' ? '↓' : '↑'} ${kindLabel(
                      k.kind,
                    )}`,
                    value: k.total_paise,
                    sub: t(
                      k.count === 1
                        ? 'person.byKindCount.one'
                        : 'person.byKindCount.other',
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
            onAction={() => setSheet('alias')}
          />
          <Text
            style={[type.caption, styles.mbSm, { color: colors.textMuted }]}
          >
            {t('person.aliasesHint')}
          </Text>
          <Card padded={false} style={styles.listCard}>
            {p.aliases.length === 0 ? (
              <Text
                style={[type.body, styles.pad, { color: colors.textMuted }]}
              >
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
                        accessibilityHint={t('person.alias.confirmHint', {
                          value: a.value,
                          name,
                        })}
                      />
                    )
                  }
                />
              ))
            )}
          </Card>

          <PersonAccuracySection person={p} range={r} />

          <PersonProfileExtras person={p} range={r} />

          <Button
            label={t('person.export')}
            variant="outline"
            onPress={exportReport}
            loading={exporting}
            testID="person-export"
            style={styles.mtSm}
          />
          <Text
            style={[type.caption, styles.mtSm, { color: colors.textMuted }]}
          >
            {t('person.exportNote')}
          </Text>
          <ShareLedgerButton personId={p.id} name={name} />
          <Button
            label={t('person.merge')}
            variant="outline"
            onPress={() => setSheet('merge')}
            style={styles.mtSm}
            testID="person-merge"
          />
        </MoreOptions>
      </View>

      <AliasSheet
        visible={sheet === 'alias'}
        personId={p.id}
        onClose={() => setSheet(null)}
      />
      <EditPersonSheet
        visible={sheet === 'edit'}
        s={s}
        onClose={() => setSheet(null)}
      />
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
        title={t('person.mergeQ', {
          other: mergeTarget?.display_name ?? '',
          name,
        })}
        body={t('person.mergeBody', {
          other: mergeTarget?.display_name ?? '',
          name,
        })}
        confirmLabel={t('person.mergeOk')}
        onConfirm={async () => {
          const target = mergeTarget;
          setMergeTarget(null);
          if (target) {
            await mutate(x => x.mergePersons(p.id, target.id), {
              success: t('person.merged', {
                other: target.display_name,
                name,
              }),
            });
          }
        }}
      />
      {typeof sheet === 'object' && sheet ? (
        <ObligationSheet o={sheet.ob} onClose={() => setSheet(null)} />
      ) : null}
    </>
  );
}

function ObligationCard({
  o,
  onPress,
}: {
  o: Obligation;
  onPress: () => void;
}) {
  const t = useT();
  const { colors } = useTheme();
  const money = useMoneyText();
  const receivable = o.direction === 'receivable';
  const today = istDayKey(new Date());
  const overdue = !!o.due_date && o.due_date < today && o.state === 'open';
  const stateLabel = t(`person.loan.state.${o.state}` as StringKey);
  const left = money(o.outstanding_paise);
  const total = money(o.principal_paise);
  return (
    <Card
      style={styles.obCard}
      onPress={onPress}
      accessibilityLabel={t(
        receivable ? 'person.loan.a11yIn' : 'person.loan.a11yOut',
        { left, total, state: stateLabel },
      )}
    >
      <View style={styles.rowBetween}>
        <Text style={[type.body, styles.flex, { color: colors.textMuted }]}>
          {t(receivable ? 'person.loan.lent' : 'person.loan.borrowed')}
        </Text>
        <Badge
          label={stateLabel}
          tone={
            o.state === 'settled'
              ? 'in'
              : o.state === 'open'
              ? overdue
                ? 'out'
                : 'gold'
              : 'neutral'
          }
        />
      </View>
      <Text style={[type.lead, styles.mtSm, { color: colors.text }]}>
        {t('person.loan.left', { left, total })}
      </Text>
      <View style={styles.mtSm}>
        <ProgressBar
          progress={
            o.principal_paise ? o.allocated_paise / o.principal_paise : 0
          }
          color={colors.moneyIn}
          accessibilityLabel={t('person.loan.repaidBar')}
        />
      </View>
      <Text style={[type.caption, styles.mtSm, { color: colors.textMuted }]}>
        {t('person.loan.repaid', { amount: money(o.allocated_paise) })}
        {' · '}
        {o.due_date
          ? t('person.loan.due', { date: formatDayKey(o.due_date, true) })
          : t('person.loan.noDue')}
        {o.note ? ` · ${o.note}` : ''}
      </Text>
      {overdue ? (
        <Text style={[type.body, styles.mtSm, { color: colors.moneyOut }]}>
          {t('person.loan.overdue')}
        </Text>
      ) : null}
      <Text style={[type.caption, styles.mtSm, { color: colors.gold }]}>
        {t('person.loan.tap')} ›
      </Text>
    </Card>
  );
}

function ObligationSheet({
  o,
  onClose,
}: {
  o: Obligation;
  onClose: () => void;
}) {
  const t = useT();
  const mutate = useMutate();
  const money = useMoneyText();
  const [due, setDue] = useState(o.due_date ?? '');
  const [forgive, setForgive] = useState(false);
  const dueErr = due && !isDayKey(due) ? t('person.loanSheet.dueBad') : null;
  const act = async (fn: Parameters<typeof mutate>[0], msg: string) => {
    const r = await mutate(fn, { success: msg });
    if (r) {
      onClose();
    }
  };
  return (
    <Sheet
      visible
      onClose={onClose}
      title={t(
        o.direction === 'receivable'
          ? 'person.loanSheet.lent'
          : 'person.loanSheet.borrowed',
      )}
      subtitle={t('person.loan.left', {
        left: money(o.outstanding_paise),
        total: money(o.principal_paise),
      })}
    >
      <TextField
        label={t('person.loanSheet.dueQ')}
        hint={t('person.loanSheet.dueHint')}
        value={due}
        onChangeText={setDue}
        placeholder="2026-12-31"
        error={dueErr}
        keyboardType="numbers-and-punctuation"
        testID="loan-due"
      />
      <BigActionButton
        glyph="📅"
        label={t('person.loanSheet.saveDue')}
        disabled={!!dueErr}
        onPress={() =>
          act(
            a => a.updateObligation(o.id, { due_date: due || null }),
            t('person.loanSheet.dueSaved'),
          )
        }
        testID="loan-save-due"
      />
      {o.state === 'open' ? (
        <>
          <Button
            label={t('person.loanSheet.dispute')}
            variant="outline"
            style={styles.mtSm}
            onPress={() =>
              act(
                a => a.updateObligation(o.id, { state: 'disputed' }),
                t('person.loanSheet.disputed'),
              )
            }
            testID="loan-dispute"
          />
          <Button
            label={t('person.loanSheet.forgive')}
            variant="danger"
            style={styles.mtSm}
            onPress={() => setForgive(true)}
            testID="loan-forgive"
          />
        </>
      ) : o.state !== 'settled' ? (
        <Button
          label={t('person.loanSheet.reopen')}
          variant="outline"
          style={styles.mtSm}
          onPress={() =>
            act(
              a => a.updateObligation(o.id, { state: 'open' }),
              t('person.loanSheet.reopened'),
            )
          }
          testID="loan-reopen"
        />
      ) : null}
      <ConfirmSheet
        visible={forgive}
        onClose={() => setForgive(false)}
        danger
        title={t('person.loanSheet.forgiveQ')}
        body={t('person.loanSheet.forgiveBody')}
        confirmLabel={t('person.loanSheet.forgive')}
        onConfirm={() => {
          setForgive(false);
          act(
            a => a.updateObligation(o.id, { state: 'written_off' }),
            t('person.loanSheet.forgiven'),
          );
        }}
      />
    </Sheet>
  );
}

function AliasSheet({
  visible,
  personId,
  onClose,
}: {
  visible: boolean;
  personId: string;
  onClose: () => void;
}) {
  const t = useT();
  const mutate = useMutate();
  const [kind, setKind] = useState<AliasType>('upi_id');
  const [value, setValue] = useState('');
  const err =
    kind === 'upi_id' && value && !/^[\w.-]+@[\w.-]+$/.test(value.trim())
      ? t('people.new.upiBad')
      : null;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('person.aliasSheet.title')}
    >
      <Text style={[type.body, styles.mbSm]}>
        {t('person.aliasSheet.typeQ')}
      </Text>
      <SegmentedControl
        options={[
          { value: 'upi_id', label: t('person.alias.upi_id') },
          { value: 'phone', label: t('person.alias.phone') },
          { value: 'name', label: t('person.alias.name') },
        ]}
        value={kind}
        onChange={v => setKind(v as AliasType)}
        accessibilityLabel={t('person.aliasSheet.typeQ')}
      />
      <TextField
        label={t(`person.alias.${kind}` as StringKey)}
        value={value}
        onChangeText={setValue}
        placeholder={
          kind === 'upi_id'
            ? 'name@okbank'
            : kind === 'phone'
            ? '98xxxxxx10'
            : t('person.aliasSheet.namePh')
        }
        autoCapitalize="none"
        error={err}
        style={styles.mt}
        testID="alias-value"
      />
      <BigActionButton
        glyph="✓"
        label={t('person.aliasSheet.save')}
        disabled={!value.trim() || !!err}
        testID="alias-save"
        onPress={async () => {
          const res = await mutate(
            a =>
              a.addAlias(personId, {
                alias_type: kind,
                value: value.trim(),
                confirmed: true,
              }),
            { success: t('person.aliasSheet.saved') },
          );
          if (res) {
            setValue('');
            onClose();
          }
        }}
      />
    </Sheet>
  );
}

function EditPersonSheet({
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
  const nav = useNav();
  const [name, setName] = useState(s.person.display_name);
  const [note, setNote] = useState(s.person.note ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('person.editSheet.title')}
    >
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
      <BigActionButton
        glyph="✓"
        label={t('person.editSheet.save')}
        disabled={!name.trim()}
        testID="person-edit-save"
        onPress={async () => {
          const res = await mutate(
            a =>
              a.updatePerson(s.person.id, {
                display_name: name.trim(),
                note: note.trim() || null,
              }),
            { success: t('person.editSheet.saved') },
          );
          if (res) {
            onClose();
          }
        }}
      />
      <Button
        label={t('person.editSheet.delete')}
        variant="danger"
        style={styles.mt}
        onPress={() => setConfirmDelete(true)}
        testID="person-delete"
      />
      <ConfirmSheet
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        danger
        title={t('person.deleteQ', { name: s.person.display_name })}
        body={t('person.deleteBody')}
        confirmLabel={t('person.deleteOk')}
        onConfirm={async () => {
          setConfirmDelete(false);
          onClose();
          await mutate(a => a.deletePerson(s.person.id), {
            success: t('person.deleted'),
          });
          nav.pop();
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'center', marginBottom: spacing.lg },
  center: { textAlign: 'center', marginTop: spacing.sm },
  actRow: { flexDirection: 'row', marginBottom: spacing.lg },
  act: {
    flex: 1,
    minHeight: 76,
    marginHorizontal: spacing.xs,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
  },
  actText: { textAlign: 'center', marginTop: 2 },
  dayHead: { textAlign: 'center', marginVertical: spacing.md },
  bubbleRow: { flexDirection: 'row', marginBottom: spacing.sm },
  left: { justifyContent: 'flex-start' },
  right: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '78%',
    minHeight: 56,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  time: { alignSelf: 'flex-end' },
  row: { flexDirection: 'row' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  mtXs: { marginTop: spacing.xs },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: spacing.lg },
  obCard: { marginBottom: spacing.md },
  listCard: { paddingHorizontal: spacing.lg },
  pad: { padding: spacing.lg },
  owe: { marginBottom: spacing.sm },
  mbSm: { marginBottom: spacing.sm },
});
