import React from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import { ProgressBar } from '../../components';
import { usePrefs } from '../../state/PrefsContext';
import { type, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import type { BudgetState, CartTotals } from '../../utils/cartMath';
import { formatPaise, groupIndian, MASK } from '../../utils/money';

export const CURRENCIES: { code: string; symbol: string }[] = [
  { code: 'INR', symbol: '₹' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
  { code: 'AED', symbol: 'AED ' },
];

/** Minor units (paise / cents) → "₹1,234.50". INR uses Indian grouping (same as the rest of the app). */
export function formatMoney(minor: number, currency = 'INR'): string {
  if (currency === 'INR') {
    return formatPaise(minor);
  }
  const sym = CURRENCIES.find(c => c.code === currency)?.symbol ?? `${currency} `;
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = abs % 100;
  return `${neg ? '-' : ''}${sym}${whole}${frac ? `.${String(frac).padStart(2, '0')}` : ''}`;
}

export { groupIndian };

/** Amount that respects privacy mode (masked) and the cart's currency. */
export function CartAmount({
  paise,
  currency = 'INR',
  style,
  muted,
  alwaysVisible,
}: {
  paise: number;
  currency?: string;
  style?: TextStyle | TextStyle[];
  muted?: boolean;
  alwaysVisible?: boolean;
}) {
  const { colors } = useTheme();
  const { prefs, t } = usePrefs();
  const hidden = prefs.privacyMode && !alwaysVisible;
  const text = formatMoney(paise, currency);
  return (
    <Text
      style={[
        type.bodyStrong,
        { color: muted ? colors.textMuted : colors.text, fontVariant: ['tabular-nums'] },
        style as TextStyle,
      ]}
      numberOfLines={1}
      accessibilityLabel={hidden ? t('ui.amountHidden') : text}
    >
      {hidden ? MASK : text}
    </Text>
  );
}

/** Text helper for strings that embed an amount (masked in privacy mode). */
export function useMoney() {
  const { prefs } = usePrefs();
  return (paise: number, currency = 'INR') =>
    prefs.privacyMode ? MASK : formatMoney(paise, currency);
}

export function budgetColor(c: Palette, state: BudgetState): string {
  switch (state) {
    case 'over':
      return c.moneyOut;
    case 'reached':
    case 'warning':
      return c.warning;
    default:
      return c.gold;
  }
}

/** Budget progress with a non-colour cue (text) at each threshold. */
export function BudgetBar({
  totals,
  warnPercent,
  currency,
  compact,
}: {
  totals: CartTotals;
  warnPercent: number;
  currency: string;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const money = useMoney();
  if (!totals.budget_paise) {
    return null;
  }
  const pct = Math.floor((totals.budget_used_bps ?? 0) / 100);
  const state = totals.budget_state;
  const note =
    state === 'over'
      ? t('cart.budget.over', { amount: money(-(totals.remaining_budget_paise ?? 0), currency) })
      : state === 'reached'
      ? t('cart.budget.reached')
      : state === 'warning'
      ? t('cart.budget.warning', { pct })
      : null;
  return (
    <View style={compact ? styles.compact : styles.wrap}>
      <ProgressBar
        progress={(totals.budget_used_bps ?? 0) / 10000}
        color={budgetColor(colors, state)}
        marker={warnPercent / 100}
        accessibilityLabel={t('cart.budgetA11y', { pct })}
      />
      {note ? (
        <Text
          style={[type.caption, styles.note, { color: budgetColor(colors, state) }]}
          accessibilityLiveRegion="polite"
          testID="cart-budget-note"
        >
          {state === 'warning' ? '▲ ' : '● '}
          {note}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 10 },
  compact: { marginTop: 6 },
  note: { marginTop: 4, fontWeight: '600' },
});
