import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { AliasType, Obligation } from '../../api/types';
import {
  Badge,
  BigActionButton,
  Button,
  Card,
  ProgressBar,
  SegmentedControl,
  Sheet,
  TextField,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useT } from '../../state/PrefsContext';
import { useMutate } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDayKey, isDayKey, istDayKey } from '../../utils/date';
import { useMoneyText } from '../insights/widgets';
import { ConfirmSheet } from '../shared/Pickers';

/** Loan card, loan sheet and "add a payment name" sheet of the person page (Details view). */
export function ObligationCard({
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

export function ObligationSheet({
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
        glyph="calendar"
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

export function AliasSheet({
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
        glyph="check"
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


const styles = StyleSheet.create({
  flex: { flex: 1 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  obCard: { marginBottom: spacing.md },
  mbSm: { marginBottom: spacing.sm },
});
