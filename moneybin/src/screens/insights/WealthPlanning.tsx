/**
 * D15 emergency fund & irregular-income budgeting, D17 net worth,
 * D05 salary cycle / planning settings + C05 learned category rules.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NetWorthLine } from '../../api/types';
import {
  AmountText,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InfoNote,
  ListRow,
  LoadingSkeleton,
  ProgressRing,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  SwitchRow,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { formatDayKey, monthLabel } from '../../utils/date';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { ConfirmSheet } from '../shared/Pickers';
import { AssumptionsCard, useMaskedText } from './widgets';

// =====================================================================
// D15 Emergency fund + irregular income
// =====================================================================
export function EmergencyFundScreen() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mutate = useMutate();
  const q = useQuery(api => api.getEmergencyFund(), []);
  const settings = useQuery(api => api.getPlanningSettings(), []);
  const baseline = useQuery(api => api.getIncomeBaseline(), []);
  const [saved, setSaved] = useState('');
  const savedPaise = parseRupeesToPaise(saved);
  const irregular = settings.data?.income_mode === 'irregular';

  return (
    <Screen
      back
      title="Emergency fund"
      eyebrow="A cushion for the unexpected"
      refreshing={q.refreshing}
      onRefresh={() => {
        q.refetch();
        baseline.refetch();
      }}
    >
      <QueryView query={q}>
        {e => (
          <>
            <Card variant="gold" style={styles.heroRow}>
              <ProgressRing
                size={116}
                thickness={7}
                progress={e.progress}
                accessibilityLabel={`Emergency fund ${Math.round(
                  e.progress * 100,
                )} percent of target`}
              >
                <Text style={[type.heading, { color: colors.text }]}>
                  {Math.round(e.progress * 100)}%
                </Text>
              </ProgressRing>
              <View style={[styles.flex, styles.mlL]}>
                <Text style={styles.label}>Saved</Text>
                <AmountText
                  paise={e.saved_paise}
                  size="large"
                  decimals="never"
                />
                <Text style={[styles.label, styles.mtSm]}>Target</Text>
                <AmountText
                  paise={e.target_paise}
                  size="md"
                  color={colors.gold}
                  decimals="never"
                />
                <Text style={[type.caption, { color: colors.textMuted }]}>
                  {e.months_covered === null
                    ? 'Covers — months'
                    : `Covers ${e.months_covered} month${
                        e.months_covered === 1 ? '' : 's'
                      } of essentials`}
                </Text>
              </View>
            </Card>

            <SectionHeader title="How many months?" />
            <SegmentedControl
              accessibilityLabel="Months of essential spending"
              options={[
                { value: '3', label: '3' },
                { value: '6', label: '6 · suggested' },
                { value: '9', label: '9' },
                { value: '12', label: '12' },
              ]}
              value={String(e.months) as '3' | '6' | '9' | '12'}
              onChange={v =>
                mutate(api => api.setEmergencyFund({ months: Number(v) }), {
                  success: `Target set to ${v} months`,
                })
              }
            />
            <Card style={styles.mtL}>
              <Text style={styles.label}>Essential spending a month</Text>
              <AmountText
                paise={e.essential_monthly_paise}
                size="large"
                decimals="never"
              />
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {e.essential_basis === 'essential_categories'
                  ? `Average of ${e.essential_categories.join(', ')}`
                  : e.essential_basis === 'all_spending'
                  ? 'All spending (no essential categories found)'
                  : 'Not enough history yet'}
              </Text>
              {e.history.map(h => (
                <View key={h.month} style={[styles.rowBetween, styles.mtSm]}>
                  <Text style={[type.small, { color: colors.textMuted }]}>
                    {monthLabel(h.month, false)}
                  </Text>
                  <AmountText
                    paise={h.amount_paise}
                    size="sm"
                    decimals="never"
                  />
                </View>
              ))}
            </Card>

            <SectionHeader
              title={e.goal_id ? 'Update saved amount' : 'Start the fund'}
            />
            <Card>
              <TextField
                label="Total set aside so far"
                value={saved}
                onChangeText={setSaved}
                keyboardType="decimal-pad"
                prefix="₹"
                placeholder={e.saved_paise ? paiseToInput(e.saved_paise) : '0'}
              />
              <Button
                label={e.goal_id ? 'Save' : 'Create Emergency fund goal'}
                disabled={saved.trim() !== '' && savedPaise === null}
                onPress={async () => {
                  const r = await mutate(
                    api =>
                      api.setEmergencyFund({
                        months: e.months,
                        ...(savedPaise !== null
                          ? { saved_paise: savedPaise }
                          : {}),
                      }),
                    { success: 'Emergency fund updated' },
                  );
                  if (r) {
                    setSaved('');
                  }
                }}
              />
              <Text
                style={[type.caption, styles.mtSm, { color: colors.textFaint }]}
              >
                Tracked as a goal — no money is moved.
              </Text>
            </Card>
            <AssumptionsCard items={e.assumptions} />
          </>
        )}
      </QueryView>

      <SectionHeader title="Irregular income" />
      <Card padded={false} style={styles.listCard}>
        <SwitchRow
          title="My income varies month to month"
          subtitle="Budget on your lowest recent month instead of the average"
          value={irregular}
          onValueChange={v =>
            mutate(
              api =>
                api.updatePlanningSettings({
                  income_mode: v ? 'irregular' : 'regular',
                }),
              {
                success: v ? 'Irregular-income mode on' : 'Regular income mode',
              },
            )
          }
          disabled={!settings.data}
        />
      </Card>
      {irregular ? (
        baseline.loading ? (
          <LoadingSkeleton hero={false} rows={2} />
        ) : baseline.error && !baseline.data ? (
          <ErrorState
            error={baseline.error}
            onRetry={baseline.reload}
            compact
          />
        ) : baseline.data ? (
          <Card style={styles.mtL}>
            <Text style={styles.label}>Safe monthly spending budget</Text>
            <AmountText
              paise={baseline.data.suggested_spending_budget_paise}
              size="large"
              color={colors.gold}
              decimals="never"
            />
            <Text style={[type.caption, { color: colors.textMuted }]}>
              Lowest income month minus bills & EMIs
            </Text>
            {baseline.data.months.map(m => (
              <View key={m.month} style={[styles.rowBetween, styles.mtSm]}>
                <Text style={[type.small, { color: colors.textMuted }]}>
                  {monthLabel(m.month, false)}
                  {m.amount_paise === baseline.data!.lowest_income_paise
                    ? ' · lowest'
                    : ''}
                </Text>
                <AmountText
                  paise={m.amount_paise}
                  direction="in"
                  size="sm"
                  decimals="never"
                />
              </View>
            ))}
            <View style={[styles.rowBetween, styles.mtSm]}>
              <Text style={[type.small, { color: colors.textMuted }]}>
                Bills & EMIs a month
              </Text>
              <AmountText
                paise={baseline.data.commitments_monthly_paise}
                direction="out"
                size="sm"
                decimals="never"
              />
            </View>
            <AssumptionsCard items={baseline.data.assumptions} />
          </Card>
        ) : null
      ) : null}
    </Screen>
  );
}

// =====================================================================
// D17 Net worth
// =====================================================================
export function NetWorthScreen() {
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const q = useQuery(api => api.getNetWorth(), []);
  const [editing, setEditing] = useState<NetWorthLine | null>(null);
  return (
    <Screen
      back
      title="Net worth"
      eyebrow="What you own minus what you owe"
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <QueryView query={q}>
        {n => (
          <>
            <Card variant="gold">
              <Text style={[type.label, { color: colors.gold }]}>
                Net worth
              </Text>
              <AmountText
                paise={n.net_worth_paise}
                size="hero"
                arrow={false}
                decimals="never"
                color={n.net_worth_paise < 0 ? colors.moneyOut : colors.text}
              />
              <View style={[styles.rowBetween, styles.mtL]}>
                <View>
                  <Text style={styles.label}>Assets</Text>
                  <AmountText
                    paise={n.total_assets_paise}
                    direction="in"
                    arrow={false}
                    decimals="never"
                  />
                </View>
                <View style={styles.alignEnd}>
                  <Text style={styles.label}>Liabilities</Text>
                  <AmountText
                    paise={n.total_liabilities_paise}
                    direction="out"
                    arrow={false}
                    decimals="never"
                  />
                </View>
              </View>
            </Card>
            {n.assets.length + n.liabilities.length === 0 ? (
              <EmptyState
                title="Nothing to add up yet"
                body="Add your bank accounts, wallets and cards with their balances."
                actionLabel="Add accounts"
                onAction={() => nav.pushInTab('settings', 'Accounts')}
              />
            ) : null}
            {n.assets.length ? (
              <>
                <SectionHeader title="Assets" />
                <Card padded={false} style={styles.listCard}>
                  {n.assets.map((a, i) => (
                    <WorthRow
                      key={`${a.kind}-${a.label}-${i}`}
                      line={a}
                      last={i === n.assets.length - 1}
                      onPress={
                        a.kind === 'account' ? () => setEditing(a) : undefined
                      }
                    />
                  ))}
                </Card>
              </>
            ) : null}
            {n.liabilities.length ? (
              <>
                <SectionHeader title="Liabilities" />
                <Card padded={false} style={styles.listCard}>
                  {n.liabilities.map((a, i) => (
                    <WorthRow
                      key={`${a.kind}-${a.label}-${i}`}
                      line={a}
                      last={i === n.liabilities.length - 1}
                      onPress={
                        a.kind === 'credit_card'
                          ? () => setEditing(a)
                          : undefined
                      }
                    />
                  ))}
                </Card>
              </>
            ) : null}
            <Text
              style={[type.caption, styles.mtSm, { color: colors.textFaint }]}
            >
              Tap an account or card to enter its real balance.
            </Text>
            <AssumptionsCard items={n.assumptions} title="What's counted" />
          </>
        )}
      </QueryView>
      <BalanceSheet line={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

function WorthRow({
  line,
  last,
  onPress,
}: {
  line: NetWorthLine;
  last: boolean;
  onPress?: () => void;
}) {
  const styles = useStyles(makeStyles);
  const mask = useMaskedText();
  const liability = ['credit_card', 'payable', 'emi'].includes(line.kind);
  const sub = [
    line.basis === 'manual'
      ? `Entered by you${line.as_of ? ` · ${formatDayKey(line.as_of)}` : ''}`
      : 'Calculated',
    line.note ? mask(line.note) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <ListRow
      title={line.label}
      subtitle={sub}
      right={
        <View style={styles.alignEnd}>
          <AmountText
            paise={line.amount_paise}
            size="sm"
            decimals="never"
            direction={liability ? 'out' : undefined}
            arrow={false}
          />
          <Badge
            label={line.basis === 'manual' ? 'Manual' : 'Calculated'}
            tone={line.basis === 'manual' ? 'gold' : 'neutral'}
          />
        </View>
      }
      onPress={onPress}
      chevron={!!onPress}
      divider={!last}
      accessibilityLabel={`${line.label}, ${line.basis}${
        onPress ? '. Tap to enter balance' : ''
      }`}
    />
  );
}

function BalanceSheet({
  line,
  onClose,
}: {
  line: NetWorthLine | null;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const styles = useStyles(makeStyles);
  const [value, setValue] = useState('');
  useEffect(() => {
    if (line) {
      setValue(line.basis === 'manual' ? paiseToInput(line.amount_paise) : '');
    }
  }, [line]);
  const p = parseRupeesToPaise(value);
  const card = line?.kind === 'credit_card';
  return (
    <Sheet
      visible={!!line}
      onClose={onClose}
      title={line?.label ?? ''}
      subtitle={
        card
          ? 'How much do you owe on this card right now?'
          : 'What is the balance right now? Check your bank app.'
      }
    >
      <TextField
        label={card ? 'Amount owed' : 'Current balance'}
        value={value}
        onChangeText={setValue}
        keyboardType="decimal-pad"
        prefix="₹"
        autoFocus
      />
      <Button
        label="Save balance"
        disabled={p === null}
        onPress={async () => {
          const r = await mutate(
            api =>
              api.setAccountBalance(line!.ref_id!, {
                current_balance_paise: p!,
              }),
            { success: 'Balance saved' },
          );
          if (r) {
            onClose();
          }
        }}
      />
      {line?.basis === 'manual' ? (
        <Button
          label="Use calculated balance instead"
          variant="ghost"
          style={styles.mtSm}
          onPress={async () => {
            await mutate(
              api =>
                api.setAccountBalance(line.ref_id!, {
                  current_balance_paise: null,
                }),
              { success: 'Switched to calculated' },
            );
            onClose();
          }}
        />
      ) : null}
    </Sheet>
  );
}

// =====================================================================
// D05 Planning settings (salary cycle) + C05 learned rules
// =====================================================================
export function PlanningSettingsScreen() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mutate = useMutate();
  const mask = useMaskedText();
  const q = useQuery(api => api.getPlanningSettings(), []);
  const rules = useQuery(api => api.listCategoryRules(), []);
  const [day, setDay] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  useEffect(() => {
    if (q.data) {
      setDay(q.data.salary_day ? String(q.data.salary_day) : '');
    }
  }, [q.data]);
  const dayNum = Number(day);
  const dayErr =
    day && (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31)
      ? 'Use a day from 1 to 31'
      : null;
  return (
    <Screen
      back
      title="Planning settings"
      eyebrow="Salary cycle & learning"
      refreshing={q.refreshing || rules.refreshing}
      onRefresh={() => {
        q.refetch();
        rules.refetch();
      }}
    >
      <QueryView query={q}>
        {s => (
          <>
            {s.detected_salary ? (
              <Card variant="gold">
                <View style={styles.rowBetween}>
                  <Text style={[type.label, { color: colors.gold }]}>
                    Salary detected
                  </Text>
                  <Badge
                    label={`${Math.round(
                      s.detected_salary.confidence * 100,
                    )}% sure`}
                    tone="gold"
                  />
                </View>
                <Text style={[type.small, styles.mtSm, { color: colors.text }]}>
                  {mask(s.detected_salary.note)}
                </Text>
                {s.salary_day !== s.detected_salary.typical_day ? (
                  <Button
                    label={`Use day ${s.detected_salary.typical_day}`}
                    size="sm"
                    variant="outline"
                    style={styles.mtMd}
                    onPress={() =>
                      mutate(
                        api =>
                          api.updatePlanningSettings({
                            salary_day: s.detected_salary!.typical_day,
                          }),
                        { success: 'Salary day saved' },
                      )
                    }
                  />
                ) : null}
              </Card>
            ) : (
              <InfoNote text="No regular salary credit detected yet. You can still set your salary day." />
            )}

            <SectionHeader title="Salary day" />
            <Card>
              <TextField
                label="Day of the month your salary arrives"
                value={day}
                onChangeText={setDay}
                keyboardType="number-pad"
                maxLength={2}
                error={dayErr}
                hint="Months shorter than this day use their last day"
              />
              <Button
                label="Save salary day"
                disabled={!!dayErr || (day === '' && s.salary_day === null)}
                onPress={() =>
                  mutate(
                    api =>
                      api.updatePlanningSettings({
                        salary_day: day === '' ? null : dayNum,
                        ...(day === '' ? { use_salary_cycle: false } : {}),
                      }),
                    { success: 'Salary day saved' },
                  )
                }
              />
            </Card>
            <Card padded={false} style={[styles.listCard, styles.mtL]}>
              <SwitchRow
                title="Plan by salary cycle"
                subtitle={
                  s.salary_day
                    ? `Forecasts and comparisons run ${formatDayKey(
                        s.current_period.from,
                      )} → ${formatDayKey(s.current_period.to)}`
                    : 'Set your salary day first'
                }
                value={s.use_salary_cycle}
                disabled={!s.salary_day}
                onValueChange={v =>
                  mutate(
                    api => api.updatePlanningSettings({ use_salary_cycle: v }),
                    {
                      success: v
                        ? 'Using salary cycle'
                        : 'Using calendar month',
                    },
                  )
                }
              />
            </Card>
          </>
        )}
      </QueryView>

      <SectionHeader title="Learned categories" />
      <Text style={[type.caption, styles.mbSm, { color: colors.textMuted }]}>
        When you set a category, MoneyTrack remembers it for that payee and
        suggests it next time. Remove anything that's wrong.
      </Text>
      {rules.loading ? (
        <LoadingSkeleton hero={false} rows={3} />
      ) : rules.error && !rules.data ? (
        <ErrorState error={rules.error} onRetry={rules.reload} compact />
      ) : (rules.data ?? []).length === 0 ? (
        <EmptyState
          compact
          title="Nothing learned yet"
          body="Set a category on a payment and it will appear here."
        />
      ) : (
        <Card padded={false} style={styles.listCard}>
          {(rules.data ?? []).map((r, i, arr) => (
            <ListRow
              key={r.id}
              title={r.label}
              subtitle={`→ ${r.category_name ?? 'Category'} · ${
                r.confirmations
              } confirmation${r.confirmations === 1 ? '' : 's'}`}
              right={
                <Button
                  label="Forget"
                  size="sm"
                  variant="ghost"
                  onPress={() => setDeleting(r.id)}
                />
              }
              divider={i < arr.length - 1}
            />
          ))}
        </Card>
      )}
      <ConfirmSheet
        visible={!!deleting}
        danger
        onClose={() => setDeleting(null)}
        title="Forget this rule?"
        body="Past payments keep their category. New payments from this payee won't get a suggestion."
        confirmLabel="Forget"
        onConfirm={async () => {
          const id = deleting!;
          setDeleting(null);
          await mutate(api => api.deleteCategoryRule(id), {
            success: 'Rule removed',
          });
        }}
      />
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    alignEnd: { alignItems: 'flex-end', gap: 4 },
    heroRow: { flexDirection: 'row', alignItems: 'center' },
    mlL: { marginLeft: spacing.xl },
    mtSm: { marginTop: spacing.sm },
    mtMd: { marginTop: spacing.md },
    mtL: { marginTop: spacing.lg },
    mbSm: { marginBottom: spacing.sm },
    label: { ...type.label, color: c.textMuted, marginBottom: 2 },
    listCard: { paddingHorizontal: spacing.lg },
  });
