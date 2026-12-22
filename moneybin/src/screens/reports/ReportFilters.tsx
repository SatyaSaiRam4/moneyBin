import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { AccountFilter } from '../../api/reportsApi';
import type { Account } from '../../api/types';
import {
  BigActionButton,
  Chip,
  ListRow,
  Sheet,
  TextField,
} from '../../components';
import type { TFunction } from '../../i18n';
import { monthName as localMonth } from '../../i18n/format';
import { useT } from '../../state/PrefsContext';
import { spacing } from '../../theme';
import { showAccountChip } from '../../utils/accountChip';
import { formatDayKey, isDayKey } from '../../utils/date';
import {
  RANGE_KEYS,
  resolveRange,
  type RangeKey,
  type RangeSel,
} from './logic';

const KEY_LABEL: Record<RangeKey, Parameters<TFunction>[0]> = {
  today: 'rep.d.today',
  yesterday: 'rep.d.yesterday',
  week: 'rep.d.week',
  month: 'rep.d.month',
  lastMonth: 'rep.d.lastMonth',
  last3: 'rep.d.last3',
  last6: 'rep.d.last6',
  year: 'rep.d.year',
  lastYear: 'rep.d.lastYear',
  day: 'rep.d.day',
  custom: 'rep.d.custom',
};

export function rangeLabel(sel: RangeSel, t: TFunction): string {
  if (sel.key === 'month' && sel.month) {
    return localMonth(t, sel.month);
  }
  if (sel.key === 'day') {
    return formatDayKey(resolveRange(sel).from, true);
  }
  if (sel.key === 'custom') {
    const r = resolveRange(sel);
    return `${formatDayKey(r.from)} – ${formatDayKey(r.to, true)}`;
  }
  return t(KEY_LABEL[sel.key]);
}

export function accountName(a: Account): string {
  const base = a.nickname || a.bank_name || a.label;
  return a.masked_suffix ? `${base} ••${a.masked_suffix}` : base;
}

export function accountLabel(
  account: AccountFilter,
  accounts: Account[],
  t: TFunction,
): string {
  if (account === 'all') {
    return t('rep.a.all');
  }
  if (account === 'cash') {
    return t('rep.a.cash');
  }
  const a = accounts.find(x => x.id === account);
  return a ? accountName(a) : t('rep.a.all');
}

/** Two chips: dates and account. They drive both tabs. */
export function FilterBar({
  range,
  onRange,
  account,
  onAccount,
  accounts,
}: {
  range: RangeSel;
  onRange: (r: RangeSel) => void;
  account: AccountFilter;
  onAccount: (a: AccountFilter) => void;
  accounts: Account[];
}) {
  const t = useT();
  const [open, setOpen] = useState<null | 'date' | 'account'>(null);
  const dLabel = rangeLabel(range, t);
  const aLabel = accountLabel(account, accounts, t);
  return (
    <>
      <View style={styles.row}>
        <Chip
          icon="calendar" dropdown label={dLabel}
          onPress={() => setOpen('date')}
          accessibilityLabel={t('rep.f.dateA11y', { label: dLabel })}
        />
        {showAccountChip(accounts) ? (
          <Chip
            icon="bank" dropdown label={aLabel}
            onPress={() => setOpen('account')}
            accessibilityLabel={t('rep.f.accountA11y', { label: aLabel })}
          />
        ) : null}
      </View>
      <DateSheet
        visible={open === 'date'}
        value={range}
        onClose={() => setOpen(null)}
        onPick={r => {
          onRange(r);
          setOpen(null);
        }}
      />
      <Sheet
        visible={open === 'account'}
        onClose={() => setOpen(null)}
        title={t('rep.a.title')}
      >
        {(
          [
            { id: 'all', label: t('rep.a.all') },
            ...accounts
              .filter(a => a.type === 'bank' || a.type === 'wallet')
              .map(a => ({ id: a.id, label: accountName(a) })),
            { id: 'cash', label: t('rep.a.cash') },
          ] as { id: AccountFilter; label: string }[]
        ).map(o => (
          <ListRow
            key={o.id}
            title={`${account === o.id ? '✓ ' : ''}${o.label}`}
            onPress={() => {
              onAccount(o.id);
              setOpen(null);
            }}
            accessibilityLabel={o.label}
          />
        ))}
      </Sheet>
    </>
  );
}

function DateSheet({
  visible,
  value,
  onClose,
  onPick,
}: {
  visible: boolean;
  value: RangeSel;
  onClose: () => void;
  onPick: (r: RangeSel) => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<null | 'day' | 'custom'>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  useEffect(() => {
    if (visible) {
      setMode(null);
      setFrom(value.from ?? '');
      setTo(value.to ?? '');
    }
  }, [visible, value.from, value.to]);
  const ok = mode === 'day' ? isDayKey(from) : isDayKey(from) && isDayKey(to);
  const bad = mode !== null && from !== '' && !ok;
  return (
    <Sheet visible={visible} onClose={onClose} title={t('rep.d.title')} tall>
      <ScrollView>
        {RANGE_KEYS.map(k => {
          const sel = k === value.key && !(k === 'month' && value.month);
          const picking = k === 'day' || k === 'custom';
          return (
            <ListRow
              key={k}
              title={`${sel ? '✓ ' : ''}${t(KEY_LABEL[k])}`}
              chevron={picking}
              onPress={() => (picking ? setMode(k) : onPick({ key: k }))}
              accessibilityLabel={t(KEY_LABEL[k])}
            />
          );
        })}
        {mode ? (
          <View style={styles.form}>
            <TextField
              label={t(mode === 'day' ? 'rep.d.date' : 'rep.d.from')}
              value={from}
              onChangeText={setFrom}
              placeholder="2026-12-01"
              error={bad ? t('rep.d.bad') : undefined}
              testID="rep-date-from"
            />
            {mode === 'custom' ? (
              <TextField
                label={t('rep.d.to')}
                value={to}
                onChangeText={setTo}
                placeholder="2026-12-31"
                testID="rep-date-to"
              />
            ) : null}
            <BigActionButton
              glyph="check"
              label={t('rep.d.use')}
              disabled={!ok}
              onPress={() =>
                onPick({ key: mode, from, to: mode === 'day' ? from : to })
              }
              testID="rep-date-use"
            />
          </View>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  form: { marginTop: spacing.md },
});
