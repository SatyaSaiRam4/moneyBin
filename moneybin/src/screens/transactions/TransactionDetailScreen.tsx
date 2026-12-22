import React, { useEffect, useState } from 'react';
import { personRefOf, useOpenPerson } from '../people/openPerson';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Category, Transaction, TxnStatus } from '../../api/types';
import {
  AmountText,
  Avatar,
  ActionBar,
  BigActionButton,
  Button,
  Card,
  EmptyState,
  InfoNote,
  KeyValue,
  ListRow,
  QueryView,
  Screen,
  SectionHeader,
  Sheet,
  StatusBadge,
  TextField,
  TxnRow,
  Tag,
  txnSourceTag,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { CategorySuggestionChip } from '../insights/widgets';
import type { ScreenProps } from '../../navigation/routes';
import { useData } from '../../state/DataContext';
import { useT } from '../../state/PrefsContext';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import {
  addDaysToKey,
  formatDate,
  formatDateTime,
  formatTime,
  istDayKey,
} from '../../utils/date';
import { STATUS_LABELS, txnTitle } from '../../utils/labels';
import {
  formatPaise,
  paiseToInput,
  parseRupeesToPaise,
} from '../../utils/money';
import { useCategories } from '../shared/hooks';
import {
  CategoryPickerSheet,
  ConfirmSheet,
  KindPickerSheet,
  PersonPickerSheet,
} from '../shared/Pickers';
import { OptionSheet, useAppLabel } from './TransactionsScreen';
import { AttachmentsSection } from '../attachments/AttachmentsSection';
import { SourcesSection } from './SourcesSection';

type SheetName =
  | null
  | 'person'
  | 'category'
  | 'kind'
  | 'status'
  | 'split'
  | 'merge'
  | 'refund'
  | 'delete';

export function TransactionDetailScreen({
  params,
}: ScreenProps<'TransactionDetail'>) {
  const tr = useT();
  const query = useQuery(api => api.getTransaction(params.id), [params.id]);
  const t = query.data;
  return (
    <Screen
      back
      title={t ? txnTitle(t) : tr('detail.title')}
      tabBarSpace
    >
      <QueryView query={query}>{x => <Detail t={x} />}</QueryView>
    </Screen>
  );
}

const FROM_LINE: Record<string, StringKey> = {
  sms: 'd6.detail.fromSms',
  email: 'd6.detail.fromEmail',
  notification: 'd6.detail.fromApp',
  receipt: 'd6.detail.fromReceipt',
  csv_import: 'd6.detail.fromImport',
  pdf_import: 'd6.detail.fromImport',
  manual: 'd6.detail.fromManual',
};

function Detail({ t }: { t: Transaction }) {
  const nav = useNav();
  const openPerson = useOpenPerson();
  const api = useApi();
  const tr = useT();
  const mutate = useMutate();
  const { colors } = useTheme();
  const { show } = useToast();
  const { hide, unhide, invalidate } = useData();
  const appLabel = useAppLabel();
  const [sheet, setSheet] = useState<SheetName>(null);
  const [more, setMore] = useState(false);
  const shownNote = t.note ?? t.purpose ?? '';
  const [note, setNote] = useState(shownNote);
  useEffect(() => setNote(shownNote), [shownNote]);

  const patch = (
    p: Parameters<typeof api.updateTransaction>[1],
    msg = tr('detail.saved'),
  ) => mutate(a => a.updateTransaction(t.id, p), { success: msg });

  const onDelete = () => {
    setSheet(null);
    hide(t.id);
    nav.pop();
    show({
      message: tr('detail.deleted'),
      actionLabel: tr('shell.undo'),
      onAction: () => unhide(t.id),
      onTimeout: () => {
        api
          .deleteTransaction(t.id)
          .then(() => invalidate())
          .catch(() => {
            unhide(t.id);
            show({ message: tr('detail.deleteFailed'), tone: 'error' });
          });
      },
    });
  };

  const ref = personRefOf(t);
  const estimated = t.status === 'pending' || t.needs_review;
  const name = t.person_name ?? t.counterparty_raw ?? tr('detail.unknown');
  const sourceTag = txnSourceTag(t, tr);
  const kindLabel = tr(`ui.kind.${t.kind}`);
  const statusLabel = tr(`ui.status.${t.status}`);

  return (
    <>
      <Card style={styles.hero}>
        <Text style={[type.label, { color: colors.textMuted }]}>
          {t.direction === 'in'
            ? tr('detail.receivedFrom')
            : tr('detail.sentTo')}
        </Text>
        <Text
          style={[
            type.heading,
            { color: colors.text, marginBottom: spacing.sm },
          ]}
        >
          {name}
        </Text>
        <AmountText
          paise={t.amount_paise}
          direction={t.direction}
          size="hero"
          strike={t.status === 'failed'}
        />
        <View style={styles.tagRow}>
          <Tag
            label={t.direction === 'in' ? tr('h3.got') : tr('h3.paid')}
            tone={t.direction === 'in' ? 'in' : 'out'}
            icon={t.direction === 'in' ? 'arrowIn' : 'arrowOut'}
            testID="detail-dir-tag"
          />
          <Tag
            label={formatTime(t.occurred_at)}
            tone="info"
            icon="clock"
            testID="detail-time-tag"
          />
          {sourceTag ? (
            <Tag
              label={sourceTag.label}
              tone={sourceTag.tone}
              testID="detail-source-tag"
            />
          ) : null}
        </View>
        {estimated || t.status !== 'success' ? (
          <View style={styles.badges}>
            <StatusBadge status={t.status} estimated={estimated} />
          </View>
        ) : null}
        {t.status !== 'success' ? (
          <InfoNote
            tone="warning"
            text={tr('detail.notCounted', { status: statusLabel })}
          />
        ) : null}
      </Card>

      {t.merged_into_id ? (
        <InfoNote tone="warning" text={tr('detail.mergedNote')} />
      ) : null}

      <SectionHeader title={tr('d6.detail.name')} />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title={t.person_name ?? tr('d6.detail.nameEmpty')}
          subtitle={
            t.person_name
              ? tr('detail.who')
              : t.counterparty_raw
              ? tr('detail.payeeShows', { name: t.counterparty_raw })
              : tr('detail.whoAsk')
          }
          left={
            <Avatar
              name={t.person_name ?? '?'}
              size={40}
              muted={!t.person_name}
            />
          }
          right={
            ref.id || ref.name ? (
              <Pressable
                onPress={() => setSheet('person')}
                accessibilityRole="button"
                accessibilityLabel={tr('v5.t.change')}
                hitSlop={10}
                testID="detail-change-person"
              >
                <Text style={[type.label, { color: colors.accent }]}>
                  {tr('v5.t.change')}
                </Text>
              </Pressable>
            ) : undefined
          }
          chevron
          onPress={() => (ref.id || ref.name ? openPerson(ref) : setSheet('person'))}
          accessibilityLabel={tr('detail.personA11y', {
            name: t.person_name ?? tr('detail.notSet'),
          })}
        />
        <ListRow
          title={t.category_name ?? tr('detail.addCategory')}
          subtitle={tr('detail.category')}
          chevron
          onPress={() => setSheet('category')}
          accessibilityLabel={tr('detail.categoryA11y', {
            name: t.category_name ?? tr('detail.notSet'),
          })}
        />
        <CategorySuggestionChip t={t} />
      </Card>

      <SectionHeader title={tr('d6.detail.whatFor')} />
      <TextField
        value={note}
        onChangeText={setNote}
        placeholder={tr('detail.purposePh')}
        multiline
        right={undefined}
        testID="detail-note"
      />
      {note !== shownNote ? (
        <BigActionButton
          label={tr('detail.savePurpose')}
          glyph="check"
          onPress={() =>
            patch({ note: note.trim() || null }, tr('detail.purposeSaved'))
          }
          testID="detail-save-note"
        />
      ) : null}

      <SectionHeader title={tr('d6.detail.when')} />
      <Card style={styles.whenCard}>
        <Tag label={formatTime(t.occurred_at)} tone="info" icon="clock" />
        <Text style={[type.body, { color: colors.textMuted }]}>
          {formatDate(t.occurred_at, true)}
        </Text>
      </Card>

      <SectionHeader title={tr('d6.detail.from')} />
      <Card>
        <View style={styles.tagRow}>
          {sourceTag ? (
            <Tag label={sourceTag.label} tone={sourceTag.tone} />
          ) : null}
          <Tag label={tr(`ui.source.${t.source}`)} tone="neutral" />
        </View>
        <Text
          style={[type.small, { color: colors.textMuted, marginTop: spacing.sm }]}
          testID="detail-from-line"
        >
          {tr(FROM_LINE[t.source] ?? 'd6.detail.fromManual')}
        </Text>
      </Card>

      <AttachmentsSection t={t} />

      <ActionBar
        items={[
          {
            key: 'maya',
            icon: 'maya',
            tone: 'teal',
            label: tr('set5.ask'),
            accessibilityLabel: tr('maya.payment.ask'),
            onPress: () =>
              nav.push('Maya', { transactionId: t.id, source: 'payment' }),
            testID: 'detail-ask-maya',
          },
          {
            key: 'split',
            icon: 'calculator',
            tone: 'gold',
            label: tr('set5.split'),
            accessibilityLabel: t.splits.length ? tr('detail.splits') : tr('detail.split'),
            onPress: () => setSheet('split'),
            testID: 'detail-split',
          },
          {
            key: 'more',
            icon: 'dots',
            tone: 'slate',
            label: tr('set5.more'),
            accessibilityLabel: tr('detail.more'),
            onPress: () => setMore(true),
            testID: 'detail-more',
          },
        ]}
      />

      <SourcesSection t={t} />

      <Sheet visible={more} onClose={() => setMore(false)} title={tr('detail.more')}>
        <Card padded={false} style={styles.listCard}>
          <ListRow
            title={kindLabel}
            subtitle={tr('detail.kind')}
            chevron
            onPress={() => {
              setMore(false);
              setSheet('kind');
            }}
            accessibilityLabel={tr('detail.kindA11y', { name: kindLabel })}
          />
          <ListRow
            title={statusLabel}
            subtitle={tr('detail.status')}
            chevron
            onPress={() => {
              setMore(false);
              setSheet('status');
            }}
            accessibilityLabel={tr('detail.statusA11y', { name: statusLabel })}
          />
        </Card>

        <SectionHeader
          title={tr('detail.splits')}
          actionLabel={t.splits.length ? tr('common.edit') : tr('detail.split')}
          onAction={() => {
            setMore(false);
            setSheet('split');
          }}
        />
        <SplitsView t={t} />

        <SectionHeader title={tr('detail.source')} />
        <Card>
          <KeyValue
            label={tr('detail.capturedFrom')}
            value={tr(`ui.source.${t.source}`)}
          />
          <KeyValue
            label={tr('detail.app')}
            value={t.app_source ? appLabel(t.app_source) : '—'}
          />
          <KeyValue
            label={tr('detail.payeeAsShown')}
            value={t.counterparty_raw}
          />
          <KeyValue label={tr('detail.reference')} value={t.reference} />
          {t.source_memo ? (
            <KeyValue label={tr('detail.sourceNotes')} value={t.source_memo} />
          ) : null}
          <KeyValue
            label={tr('detail.recorded')}
            value={`${formatDateTime(t.created_at)} IST`}
          />
        </Card>

        <SectionHeader title={tr('detail.tidy')} />
        <View style={styles.actions}>
          {t.merged_into_id ? (
            <BigActionButton
              label={tr('detail.unmerge')}
              glyph="swap"
              variant="secondary"
              onPress={() =>
                mutate(a => a.unmergeTransaction(t.id), {
                  success: tr('detail.unmerged'),
                })
              }
            />
          ) : (
            <BigActionButton
              label={tr('detail.merge')}
              hint={tr('detail.mergeHint')}
              glyph="copy"
              variant="secondary"
              onPress={() => {
              setMore(false);
              setSheet('merge');
            }}
              testID="detail-merge"
            />
          )}
          {t.direction === 'out' ? (
            <BigActionButton
              label={tr('detail.refund')}
              hint={tr('detail.refundHint')}
              glyph="undo"
              variant="secondary"
              onPress={() => {
              setMore(false);
              setSheet('refund');
            }}
              style={styles.mt}
              testID="detail-refund"
            />
          ) : null}
          <BigActionButton
            label={tr('detail.report')}
            glyph="flag"
            variant="secondary"
            onPress={() =>
              nav.pushInTab('settings', 'Help', { type: 'missing_payment' })
            }
            style={styles.mt}
          />
        </View>
        <BigActionButton
          label={tr('detail.delete')}
          glyph="trash"
          variant="danger"
          onPress={() => {
            setMore(false);
            setSheet('delete');
          }}
          style={styles.mt}
          testID="detail-delete"
        />
      </Sheet>

      <ConfirmSheet
        visible={sheet === 'delete'}
        onClose={() => setSheet(null)}
        title={tr('detail.deleteTitle')}
        body={tr('detail.deleteBody')}
        confirmLabel={tr('detail.deleteYes')}
        danger
        onConfirm={onDelete}
      />
      <PersonPickerSheet
        visible={sheet === 'person'}
        onClose={() => setSheet(null)}
        onPick={p => {
          setSheet(null);
          patch(
            p.id ? { person_id: p.id } : { person_name: p.display_name },
            tr('detail.linkedTo', { name: p.display_name }),
          );
        }}
      />
      <CategoryPickerSheet
        visible={sheet === 'category'}
        allowNone
        onClose={() => setSheet(null)}
        onPick={(c: Category | null) => {
          setSheet(null);
          patch({ category_id: c?.id ?? null }, tr('detail.categorySaved'));
        }}
      />
      <KindPickerSheet
        visible={sheet === 'kind'}
        direction={t.direction}
        value={t.kind}
        onClose={() => setSheet(null)}
        onPick={k => {
          setSheet(null);
          patch(
            { kind: k },
            tr('detail.markedAs', { name: tr(`ui.kind.${k}`) }),
          );
        }}
      />
      <OptionSheet
        visible={sheet === 'status'}
        title={tr('detail.status')}
        options={(Object.keys(STATUS_LABELS) as TxnStatus[]).map(s => ({
          value: s,
          label: tr(`ui.status.${s}`),
        }))}
        value={t.status}
        onClose={() => setSheet(null)}
        onPick={s => {
          setSheet(null);
          if (s) {
            patch(
              { status: s },
              tr('detail.statusSaved', { name: tr(`ui.status.${s}`) }),
            );
          }
        }}
      />
      <SplitSheet
        t={t}
        visible={sheet === 'split'}
        onClose={() => setSheet(null)}
      />
      <MergeSheet
        t={t}
        visible={sheet === 'merge'}
        onClose={() => setSheet(null)}
      />
      <RefundSheet
        t={t}
        visible={sheet === 'refund'}
        onClose={() => setSheet(null)}
      />
    </>
  );
}

function SplitsView({ t }: { t: Transaction }) {
  const cats = useCategories();
  const tr = useT();
  const { colors } = useTheme();
  if (!t.splits.length) {
    return (
      <Text style={[type.body, { color: colors.textMuted }]}>
        {tr('detail.notSplit')}
      </Text>
    );
  }
  return (
    <Card padded={false} style={styles.listCard}>
      {t.splits.map((s, i) => (
        <ListRow
          key={s.id}
          title={
            cats.data?.find(c => c.id === s.category_id)?.name ??
            s.note ??
            tr('detail.category')
          }
          subtitle={s.note}
          right={<AmountText paise={s.amount_paise} size="sm" />}
          divider={i < t.splits.length - 1}
        />
      ))}
    </Card>
  );
}

function SplitSheet({
  t,
  visible,
  onClose,
}: {
  t: Transaction;
  visible: boolean;
  onClose: () => void;
}) {
  const cats = useCategories();
  const mutate = useMutate();
  const tr = useT();
  const { colors } = useTheme();
  const [rows, setRows] = useState<{ category_id: string; amount: string }[]>(
    [],
  );
  const [picking, setPicking] = useState<number | null>(null);
  useEffect(() => {
    if (visible) {
      setRows(
        t.splits.length
          ? t.splits.map(s => ({
              category_id: s.category_id,
              amount: paiseToInput(s.amount_paise),
            }))
          : [
              {
                category_id: t.category_id ?? '',
                amount: paiseToInput(t.amount_paise),
              },
              { category_id: '', amount: '' },
            ],
      );
    }
  }, [visible, t]);
  const parsed = rows.map(r => parseRupeesToPaise(r.amount) ?? 0);
  const sum = parsed.reduce((s, x) => s + x, 0);
  const diff = t.amount_paise - sum;
  const valid =
    diff === 0 && rows.every((r, i) => r.category_id && parsed[i] > 0);
  const catName = (id: string) =>
    cats.data?.find(c => c.id === id)?.name ?? tr('detail.chooseCategory');
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={tr('detail.splitTitle')}
      subtitle={tr('detail.splitSub', { amount: formatPaise(t.amount_paise) })}
      tall
      footer={
        <>
          <Text
            style={[
              type.body,
              {
                color: diff === 0 ? colors.moneyIn : colors.warning,
                marginBottom: spacing.sm,
              },
            ]}
          >
            {diff === 0
              ? `✓ ${tr('detail.splitExact')}`
              : diff > 0
              ? tr('detail.splitLeft', { amount: formatPaise(diff) })
              : tr('detail.splitTooMuch', { amount: formatPaise(-diff) })}
          </Text>
          <Button
            label={tr('detail.splitSave')}
            disabled={!valid}
            onPress={async () => {
              const r = await mutate(
                a =>
                  a.setSplits(
                    t.id,
                    rows.map((x, i) => ({
                      category_id: x.category_id,
                      amount_paise: parsed[i],
                    })),
                  ),
                { success: tr('detail.splitSaved') },
              );
              if (r) {
                onClose();
              }
            }}
          />
          {t.splits.length ? (
            <Button
              label={tr('detail.splitRemove')}
              variant="ghost"
              onPress={async () => {
                await mutate(a => a.setSplits(t.id, []), {
                  success: tr('detail.splitRemoved'),
                });
                onClose();
              }}
            />
          ) : null}
        </>
      }
    >
      {rows.map((r, i) => (
        <View key={i} style={styles.splitRow}>
          <Button
            label={catName(r.category_id)}
            variant="outline"
            size="sm"
            onPress={() => setPicking(i)}
            style={styles.flex}
          />
          <TextField
            value={r.amount}
            onChangeText={v =>
              setRows(rs =>
                rs.map((x, j) => (j === i ? { ...x, amount: v } : x)),
              )
            }
            keyboardType="decimal-pad"
            prefix="₹"
            placeholder="0"
            style={styles.splitAmt}
          />
        </View>
      ))}
      <Button
        label={tr('detail.splitAdd')}
        variant="ghost"
        icon="plus"
        onPress={() =>
          setRows(rs => [
            ...rs,
            { category_id: '', amount: diff > 0 ? paiseToInput(diff) : '' },
          ])
        }
      />
      <CategoryPickerSheet
        visible={picking !== null}
        onClose={() => setPicking(null)}
        onPick={c => {
          setRows(rs =>
            rs.map((x, j) =>
              j === picking ? { ...x, category_id: c?.id ?? '' } : x,
            ),
          );
          setPicking(null);
        }}
      />
    </Sheet>
  );
}

function MergeSheet({
  t,
  visible,
  onClose,
}: {
  t: Transaction;
  visible: boolean;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const api = useApi();
  const tr = useT();
  const { show } = useToast();
  const { invalidate } = useData();
  const day = istDayKey(t.occurred_at);
  const candidates = useQuery(
    a =>
      visible
        ? a.listTransactions({
            min_paise: t.amount_paise,
            max_paise: t.amount_paise,
            direction: t.direction,
            from: addDaysToKey(day, -3),
            to: addDaysToKey(day, 3),
          })
        : Promise.resolve(null),
    [visible, t.id],
  );
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={tr('detail.mergeTitle')}
      subtitle={tr('detail.mergeSub')}
      tall
    >
      <QueryView query={candidates}>
        {page => {
          const list = (page?.items ?? []).filter(x => x.id !== t.id);
          if (!list.length) {
            return (
              <EmptyState
                compact
                icon="swap"
                title={tr('detail.mergeNone')}
                body={tr('detail.mergeNoneBody')}
              />
            );
          }
          return (
            <>
              {list.map(x => (
                <TxnRow
                  key={x.id}
                  t={x}
                  showDate={formatDateTime(x.occurred_at)}
                  onPress={async () => {
                    const r = await mutate(a =>
                      a.mergeTransactions(t.id, x.id),
                    );
                    if (r) {
                      onClose();
                      show({
                        message: tr('detail.merged'),
                        actionLabel: tr('shell.undo'),
                        onAction: () => {
                          api
                            .unmergeTransaction(x.id)
                            .then(invalidate)
                            .catch(() => undefined);
                        },
                      });
                    }
                  }}
                />
              ))}
            </>
          );
        }}
      </QueryView>
    </Sheet>
  );
}

function RefundSheet({
  t,
  visible,
  onClose,
}: {
  t: Transaction;
  visible: boolean;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const tr = useT();
  const [amount, setAmount] = useState(paiseToInput(t.amount_paise));
  const [note, setNote] = useState('');
  const paise = parseRupeesToPaise(amount);
  const err =
    paise === null || paise <= 0
      ? tr('detail.refundErrAmount')
      : paise > t.amount_paise
      ? tr('detail.refundErrTooMuch')
      : null;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={tr('detail.refund')}
      subtitle={tr('detail.refundSub')}
    >
      <TextField
        label={tr('detail.refundAmount')}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        prefix="₹"
        error={amount ? err : null}
      />
      <TextField
        label={tr('add.kv.note')}
        value={note}
        onChangeText={setNote}
        placeholder={tr('detail.refundNotePh')}
      />
      <Button
        label={tr('detail.refundTrack')}
        disabled={!!err}
        onPress={async () => {
          const r = await mutate(
            a =>
              a.createRefund({
                original_transaction_id: t.id,
                expected_paise: paise!,
                note,
              }),
            { success: tr('detail.refundTracked') },
          );
          if (r) {
            onClose();
          }
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'flex-start' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  whenCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  badges: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.md },
  sp: { width: spacing.sm },
  listCard: { paddingHorizontal: spacing.lg },
  actions: { marginBottom: spacing.md },
  mt: { marginTop: spacing.sm },
  delete: { marginTop: spacing.xl, marginBottom: spacing.lg },
  splitRow: { flexDirection: 'row', alignItems: 'flex-start' },
  splitAmt: { width: 140, marginLeft: spacing.sm },
});
