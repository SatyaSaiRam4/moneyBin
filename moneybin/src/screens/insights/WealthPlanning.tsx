/**
 * D15 emergency fund & irregular-income budgeting, D17 net worth,
 * D05 salary cycle / planning settings + C05 learned category rules.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NetWorthLine } from '../../api/types';
import {
  AmountText,
  Badge,
  Button,
  Card,
  BigActionButton,
  PlainEmptyState,
  StepButtons,
  StepHeader,
  SuccessPanel,
  ErrorState,
  InfoNote,
  ListRow,
  LoadingSkeleton,
  ProgressRing,
  QueryView,
  Screen,
  SectionHeader,
  Sheet,
  SwitchRow,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { formatDayKey, monthLabel } from '../../utils/date';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { ConfirmSheet } from '../shared/Pickers';
import { CheckLine } from '../plan/BudgetsGoals';
import { AssumptionsCard, useMaskedText, useMoneyText } from './widgets';

// =====================================================================
// D15 Emergency fund + irregular income
// =====================================================================
export function EmergencyFundScreen() {
  const t = useT();
  const money = useMoneyText();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mutate = useMutate();
  const q = useQuery(api => api.getEmergencyFund(), []);
  const settings = useQuery(api => api.getPlanningSettings(), []);
  const baseline = useQuery(api => api.getIncomeBaseline(), []);
  const [flow, setFlow] = useState(false);
  const irregular = settings.data?.income_mode === 'irregular';

  return (
    <Screen
      back
      title={t('ins.ef.title')}
      subtitle={t('ins.ef.sub')}
      guide={{
        key: 'emergency',
        steps: [
          { glyph: 'calendar', text: t('ins.ef.guide.1') },
          { glyph: 'cash', text: t('ins.ef.guide.2') },
          { glyph: 'repeat', text: t('ins.ef.guide.3') },
        ],
      }}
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
                accessibilityLabel={t('ins.ef.ringA11y', {
                  pct: Math.round(e.progress * 100),
                })}
              >
                <Text style={[type.heading, { color: colors.text }]}>
                  {Math.round(e.progress * 100)}%
                </Text>
              </ProgressRing>
              <View style={[styles.flex, styles.mlL]}>
                <Text style={styles.label}>{t('ins.ef.saved')}</Text>
                <AmountText
                  paise={e.saved_paise}
                  size="large"
                  decimals="never"
                />
                <Text style={[styles.label, styles.mtSm]}>
                  {t('ins.ef.target')}
                </Text>
                <AmountText
                  paise={e.target_paise}
                  size="md"
                  color={colors.gold}
                  decimals="never"
                />
                <Text style={[type.caption, { color: colors.textMuted }]}>
                  {e.months_covered === null
                    ? t('ins.ef.coversNone')
                    : t(
                        e.months_covered === 1
                          ? 'ins.ef.covers.one'
                          : 'ins.ef.covers.other',
                        { n: e.months_covered },
                      )}
                </Text>
              </View>
            </Card>

            <Text style={[type.lead, styles.mtL, { color: colors.text }]}>
              {t('ins.ef.sentence', {
                saved: money(e.saved_paise),
                target: money(e.target_paise),
              })}
            </Text>
            <Text style={[type.body, { color: colors.textMuted }]}>
              {t('ins.ef.monthsNow', { n: e.months })}
            </Text>
            <BigActionButton
              glyph="health"
              label={t(e.goal_id ? 'ins.ef.update' : 'ins.ef.start')}
              hint={t('ins.ef.flowHint')}
              onPress={() => setFlow(true)}
              testID="ef-start"
              style={styles.mtL}
            />
            <Card style={styles.mtL}>
              <Text style={styles.label}>{t('ins.ef.needs')}</Text>
              <AmountText
                paise={e.essential_monthly_paise}
                size="large"
                decimals="never"
              />
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {e.essential_basis === 'essential_categories'
                  ? t('ins.ef.basisCats', {
                      list: e.essential_categories.join(', '),
                    })
                  : e.essential_basis === 'all_spending'
                  ? t('ins.ef.basisAll')
                  : t('ins.ef.basisNone')}
              </Text>
              {e.history.map(h => (
                <View key={h.month} style={[styles.rowBetween, styles.mtSm]}>
                  <Text style={[type.body, { color: colors.textMuted }]}>
                    {monthLabel(h.month, false)}
                  </Text>
                  <AmountText
                    paise={h.amount_paise}
                    size="sm"
                    decimals="never"
                  />
                </View>
              ))}
              <Text
                style={[type.caption, styles.mtSm, { color: colors.textMuted }]}
              >
                {t('ins.ef.noMove')}
              </Text>
            </Card>
            <AssumptionsCard items={e.assumptions} />
          </>
        )}
      </QueryView>

      {q.data ? (
        <EmergencySheet
          visible={flow}
          onClose={() => setFlow(false)}
          months={q.data.months}
          savedPaise={q.data.saved_paise}
        />
      ) : null}
      <SectionHeader title={t('ins.ef.irrTitle')} />
      <Card padded={false} style={styles.listCard}>
        <SwitchRow
          title={t('ins.ef.irregular')}
          subtitle={t('ins.ef.irregularSub')}
          value={irregular}
          onValueChange={v =>
            mutate(
              api =>
                api.updatePlanningSettings({
                  income_mode: v ? 'irregular' : 'regular',
                }),
              {
                success: t(v ? 'ins.ef.irrOn' : 'ins.ef.irrOff'),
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
            <Text style={styles.label}>{t('ins.ef.safe')}</Text>
            <AmountText
              paise={baseline.data.suggested_spending_budget_paise}
              size="large"
              color={colors.gold}
              decimals="never"
            />
            <Text style={[type.caption, { color: colors.textMuted }]}>
              {t('ins.ef.safeHow')}
            </Text>
            <Text style={[type.lead, { color: colors.text }]}>
              {t('ins.ef.safeSentence', {
                amount: money(baseline.data.suggested_spending_budget_paise),
              })}
            </Text>
            {baseline.data.months.map(m => (
              <View key={m.month} style={[styles.rowBetween, styles.mtSm]}>
                <Text style={[type.small, { color: colors.textMuted }]}>
                  {monthLabel(m.month, false)}
                  {m.amount_paise === baseline.data!.lowest_income_paise
                    ? t('ins.ef.lowest')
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
                {t('ins.ef.billsMonth')}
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

const EF_MONTHS = [3, 6, 9, 12];

/** Emergency money in 2 quick steps: months to keep aside → saved so far → check → done. */
function EmergencySheet({
  visible,
  onClose,
  months: initialMonths,
  savedPaise: initialSaved,
}: {
  visible: boolean;
  onClose: () => void;
  months: number;
  savedPaise: number;
}) {
  const t = useT();
  const money = useMoneyText();
  const styles = useStyles(makeStyles);
  const mutate = useMutate();
  const [step, setStep] = useState(0);
  const [months, setMonths] = useState(initialMonths);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // Reset only when the sheet opens (the target changes after saving; keep the done screen).
  const initial = useRef(initialMonths);
  initial.current = initialMonths;
  useEffect(() => {
    if (visible) {
      setStep(0);
      setMonths(initial.current);
      setSaved('');
      setDone(false);
    }
  }, [visible]);
  const savedPaise = parseRupeesToPaise(saved);
  const savedBad = saved.trim() !== '' && savedPaise === null;
  const save = async () => {
    setBusy(true);
    const r = await mutate(
      api =>
        api.setEmergencyFund({
          months,
          ...(savedPaise !== null ? { saved_paise: savedPaise } : {}),
        }),
      { success: t('ins.ef.updated') },
    );
    setBusy(false);
    if (r) {
      setDone(true);
    }
  };
  const footer = done ? undefined : step === 0 ? (
    <StepButtons onNext={() => setStep(1)} nextTestID="ef-next" />
  ) : step === 1 ? (
    <StepButtons
      onBack={() => setStep(0)}
      onNext={() => setStep(2)}
      nextDisabled={savedBad}
      nextTestID="ef-next"
    />
  ) : (
    <StepButtons
      onBack={() => setStep(1)}
      onNext={save}
      nextLabel={t('ins.ef.save')}
      nextGlyph="check"
      nextLoading={busy}
      nextTestID="ef-save"
    />
  );
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('ins.ef.title')}
      footer={footer}
    >
      {done ? (
        <SuccessPanel
          title={t('ins.ef.done')}
          sentence={t('ins.ef.doneSentence', {
            n: months,
            saved: money(savedPaise ?? initialSaved),
          })}
        >
          <BigActionButton
            label={t('common.done')}
            onPress={onClose}
            testID="ef-done"
          />
        </SuccessPanel>
      ) : step === 0 ? (
        <>
          <StepHeader
            step={1}
            total={3}
            title={t('ins.ef.q1')}
            subtitle={t('ins.ef.q1Hint')}
          />
          {EF_MONTHS.map(m => (
            <BigActionButton
              key={m}
              glyph="calendar"
              label={
                m === 6
                  ? t('ins.ef.suggested', { n: m })
                  : t('ins.ef.months', { n: m })
              }
              variant={months === m ? 'primary' : 'secondary'}
              onPress={() => {
                setMonths(m);
                setStep(1);
              }}
              testID={`ef-months-${m}`}
              style={styles.mbSm}
            />
          ))}
        </>
      ) : step === 1 ? (
        <>
          <StepHeader
            step={2}
            total={3}
            title={t('ins.ef.q2')}
            subtitle={t('ins.ef.q2Hint')}
          />
          <TextField
            label={t('ins.ef.savedLabel')}
            value={saved}
            onChangeText={setSaved}
            keyboardType="decimal-pad"
            prefix="₹"
            placeholder={initialSaved ? paiseToInput(initialSaved) : '0'}
            error={savedBad ? t('plan.badAmount') : null}
            testID="ef-saved"
          />
        </>
      ) : (
        <>
          <StepHeader
            step={3}
            total={3}
            title={t('ins.ef.check')}
            subtitle={t('ins.ef.checkHint')}
          />
          <Card padded={false} style={styles.listPad}>
            <CheckLine
              label={t('ins.ef.rowMonths')}
              value={t('ins.ef.months', { n: months })}
              onPress={() => setStep(0)}
            />
            <CheckLine
              label={t('ins.ef.rowSaved')}
              value={
                savedPaise !== null ? money(savedPaise) : t('ins.ef.unchanged')
              }
              onPress={() => setStep(1)}
              last
            />
          </Card>
        </>
      )}
    </Sheet>
  );
}

// =====================================================================
// D17 Net worth
// =====================================================================
export function NetWorthScreen() {
  const t = useT();
  const money = useMoneyText();
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const q = useQuery(api => api.getNetWorth(), []);
  const [editing, setEditing] = useState<NetWorthLine | null>(null);
  return (
    <Screen
      back
      title={t('ins.nw.title')}
      subtitle={t('ins.nw.sub')}
      guide={{
        key: 'networth',
        steps: [
          { glyph: 'bank', text: t('ins.nw.guide.1') },
          { glyph: 'edit', text: t('ins.nw.guide.2') },
          { glyph: 'swap', text: t('ins.nw.guide.3') },
        ],
      }}
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <QueryView query={q}>
        {n => (
          <>
            <Card variant="gold">
              <Text style={[type.body, { color: colors.gold }]}>
                {t('ins.nw.hero')}
              </Text>
              <AmountText
                paise={n.net_worth_paise}
                size="hero"
                arrow={false}
                decimals="never"
                color={n.net_worth_paise < 0 ? colors.moneyOut : colors.text}
              />
              <Text style={[type.lead, { color: colors.text }]}>
                {n.net_worth_paise >= 0
                  ? t('ins.nw.sentencePos', {
                      amount: money(n.net_worth_paise),
                    })
                  : t('ins.nw.sentenceNeg', {
                      amount: money(-n.net_worth_paise),
                    })}
              </Text>
              <View style={[styles.rowBetween, styles.mtL]}>
                <View>
                  <Text style={styles.label}>{t('ins.nw.own')}</Text>
                  <AmountText
                    paise={n.total_assets_paise}
                    direction="in"
                    arrow={false}
                    decimals="never"
                  />
                </View>
                <View style={styles.alignEnd}>
                  <Text style={styles.label}>{t('ins.nw.owe')}</Text>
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
              <PlainEmptyState
                glyph="bank"
                title={t('ins.nw.empty')}
                body={t('ins.nw.emptyBody')}
                actionLabel={t('ins.nw.emptyAction')}
                onAction={() => nav.pushInTab('settings', 'Accounts')}
              />
            ) : null}
            {n.assets.length ? (
              <>
                <SectionHeader title={t('ins.nw.ownList')} />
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
                <SectionHeader title={t('ins.nw.oweList')} />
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
              style={[type.caption, styles.mtSm, { color: colors.textMuted }]}
            >
              {t('ins.nw.tapHint')}
            </Text>
            <AssumptionsCard
              items={n.assumptions}
              title={t('ins.nw.counted')}
            />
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
  const t = useT();
  const money = useMoneyText();
  const styles = useStyles(makeStyles);
  const mask = useMaskedText();
  const liability = ['credit_card', 'payable', 'emi'].includes(line.kind);
  const sub = [
    line.basis === 'manual'
      ? line.as_of
        ? t('ins.nw.manualOn', { date: formatDayKey(line.as_of) })
        : t('ins.nw.manual')
      : t('ins.nw.calc'),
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
            label={t(
              line.basis === 'manual'
                ? 'ins.nw.badgeManual'
                : 'ins.nw.badgeCalc',
            )}
            tone={line.basis === 'manual' ? 'gold' : 'neutral'}
          />
        </View>
      }
      onPress={onPress}
      chevron={!!onPress}
      divider={!last}
      accessibilityLabel={`${t('ins.nw.rowA11y', {
        label: line.label,
        amount: money(line.amount_paise),
        basis: t(line.basis === 'manual' ? 'ins.nw.manual' : 'ins.nw.calc'),
      })}${onPress ? `. ${t('ins.nw.rowTap')}` : ''}`}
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
  const t = useT();
  const money = useMoneyText();
  const mutate = useMutate();
  const styles = useStyles(makeStyles);
  const [value, setValue] = useState('');
  const [done, setDone] = useState(false);
  const [useCalc, setUseCalc] = useState(false);
  useEffect(() => {
    if (line) {
      setDone(false);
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
      subtitle={done ? undefined : t(card ? 'ins.nw.cardQ' : 'ins.nw.accQ')}
    >
      {done ? (
        <SuccessPanel
          title={t('ins.nw.saved')}
          sentence={t('ins.nw.doneSentence', {
            name: line?.label ?? '',
            amount: money(p ?? 0),
          })}
        >
          <BigActionButton
            label={t('common.done')}
            onPress={onClose}
            testID="nw-done"
          />
        </SuccessPanel>
      ) : (
        <>
          <TextField
            label={t(card ? 'ins.nw.owedLabel' : 'ins.nw.balLabel')}
            value={value}
            onChangeText={setValue}
            keyboardType="decimal-pad"
            prefix="₹"
            autoFocus
            testID="nw-balance"
          />
          <BigActionButton
            glyph="check"
            label={t('ins.nw.save')}
            disabled={p === null}
            testID="nw-save"
            onPress={async () => {
              const r = await mutate(
                api =>
                  api.setAccountBalance(line!.ref_id!, {
                    current_balance_paise: p!,
                  }),
                { success: t('ins.nw.saved') },
              );
              if (r) {
                setDone(true);
              }
            }}
          />
          {line?.basis === 'manual' ? (
            <Button
              label={t('ins.nw.useCalc')}
              variant="ghost"
              style={styles.mtSm}
              onPress={() => setUseCalc(true)}
            />
          ) : null}
        </>
      )}
      <ConfirmSheet
        visible={useCalc}
        onClose={() => setUseCalc(false)}
        title={t('ins.nw.calcQ')}
        body={t('ins.nw.calcBody', { name: line?.label ?? '' })}
        confirmLabel={t('ins.nw.calcYes')}
        onConfirm={async () => {
          setUseCalc(false);
          await mutate(
            api =>
              api.setAccountBalance(line!.ref_id!, {
                current_balance_paise: null,
              }),
            { success: t('ins.nw.switched') },
          );
          onClose();
        }}
      />
    </Sheet>
  );
}

// =====================================================================
// D05 Planning settings (salary cycle) + C05 learned rules
// =====================================================================
export function PlanningSettingsScreen() {
  const t = useT();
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
      ? t('ins.ps.dayErr')
      : null;
  return (
    <Screen
      back
      title={t('ins.ps.title')}
      subtitle={t('ins.ps.sub')}
      guide={{
        key: 'planSettings',
        steps: [
          { glyph: 'calendar', text: t('ins.ps.guide.1') },
          { glyph: 'repeat', text: t('ins.ps.guide.2') },
          { glyph: 'sparkle', text: t('ins.ps.guide.3') },
        ],
      }}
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
                  <Text style={[type.body, { color: colors.gold }]}>
                    {t('ins.ps.detected')}
                  </Text>
                  <Badge
                    label={t('ins.ps.sure', {
                      pct: Math.round(s.detected_salary.confidence * 100),
                    })}
                    tone="gold"
                  />
                </View>
                <Text style={[type.small, styles.mtSm, { color: colors.text }]}>
                  {mask(s.detected_salary.note)}
                </Text>
                {s.salary_day !== s.detected_salary.typical_day ? (
                  <Button
                    label={t('ins.ps.useDay', {
                      n: s.detected_salary.typical_day,
                    })}
                    variant="outline"
                    style={styles.mtMd}
                    onPress={() =>
                      mutate(
                        api =>
                          api.updatePlanningSettings({
                            salary_day: s.detected_salary!.typical_day,
                          }),
                        { success: t('ins.ps.saved') },
                      )
                    }
                  />
                ) : null}
              </Card>
            ) : (
              <InfoNote text={t('ins.ps.noDetect')} />
            )}

            <SectionHeader title={t('ins.ps.dayTitle')} />
            <Card>
              <TextField
                label={t('ins.ps.dayLabel')}
                value={day}
                onChangeText={setDay}
                keyboardType="number-pad"
                maxLength={2}
                error={dayErr}
                hint={t('ins.ps.dayHint')}
                testID="ps-day"
              />
              <BigActionButton
                glyph="calendar"
                label={t('ins.ps.save')}
                testID="ps-save"
                disabled={!!dayErr || (day === '' && s.salary_day === null)}
                onPress={() =>
                  mutate(
                    api =>
                      api.updatePlanningSettings({
                        salary_day: day === '' ? null : dayNum,
                        ...(day === '' ? { use_salary_cycle: false } : {}),
                      }),
                    { success: t('ins.ps.saved') },
                  )
                }
              />
            </Card>
            <Card padded={false} style={[styles.listCard, styles.mtL]}>
              <SwitchRow
                title={t('ins.ps.cycle')}
                subtitle={
                  s.salary_day
                    ? t('ins.ps.cycleSub', {
                        from: formatDayKey(s.current_period.from),
                        to: formatDayKey(s.current_period.to),
                      })
                    : t('ins.ps.cycleNeedDay')
                }
                value={s.use_salary_cycle}
                disabled={!s.salary_day}
                onValueChange={v =>
                  mutate(
                    api => api.updatePlanningSettings({ use_salary_cycle: v }),
                    {
                      success: t(v ? 'ins.ps.cycleOn' : 'ins.ps.cycleOff'),
                    },
                  )
                }
              />
            </Card>
          </>
        )}
      </QueryView>

      <SectionHeader title={t('ins.ps.learned')} />
      <Text style={[type.body, styles.mbSm, { color: colors.textMuted }]}>
        {t('ins.ps.learnedHelp')}
      </Text>
      {rules.loading ? (
        <LoadingSkeleton hero={false} rows={3} />
      ) : rules.error && !rules.data ? (
        <ErrorState error={rules.error} onRetry={rules.reload} compact />
      ) : (rules.data ?? []).length === 0 ? (
        <PlainEmptyState
          glyph="sparkle"
          title={t('ins.ps.none')}
          body={t('ins.ps.noneBody')}
        />
      ) : (
        <Card padded={false} style={styles.listCard}>
          {(rules.data ?? []).map((r, i, arr) => (
            <ListRow
              key={r.id}
              title={r.label}
              subtitle={t(
                r.confirmations === 1
                  ? 'ins.ps.ruleSub.one'
                  : 'ins.ps.ruleSub.other',
                {
                  cat: r.category_name ?? t('ins.ps.typeFallback'),
                  n: r.confirmations,
                },
              )}
              right={
                <Button
                  label={t('ins.ps.forget')}
                  size="sm"
                  variant="ghost"
                  onPress={() => setDeleting(r.id)}
                  accessibilityHint={t('ins.ps.forgetA11y', { name: r.label })}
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
        title={t('ins.ps.forgetQ')}
        body={t('ins.ps.forgetBody')}
        confirmLabel={t('ins.ps.forgetYes')}
        onConfirm={async () => {
          const id = deleting!;
          setDeleting(null);
          await mutate(api => api.deleteCategoryRule(id), {
            success: t('ins.ps.removed'),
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
    listPad: { paddingHorizontal: spacing.lg },
  });
