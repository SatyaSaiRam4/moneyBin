import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Cart } from '../../api/cartTypes';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  InfoNote,
  ListRow,
  LoadingSkeleton,
  Screen,
  SectionHeader,
  Sheet,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { cartStore, cartTotals, type LocalCart } from '../../services/cartStore';
import { useLocalCarts } from '../../services/useCartSync';
import { usePrefs } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useStyles } from '../../theme';
import type { Palette } from '../../theme';
import { WARN_CHOICES } from '../../utils/cartMath';
import { formatDate } from '../../utils/date';
import { parseRupeesToPaise } from '../../utils/money';
import { BudgetBar, CURRENCIES, CartAmount, useMoney } from './CartWidgets';

function itemsLabel(t: ReturnType<typeof usePrefs>['t'], n: number): string {
  return n === 1 ? t('cart.items.one', { n }) : t('cart.items.other', { n });
}

/** Smart Cart dashboard: carts in progress (on this phone), start a trip, shopping history. */
export function SmartCartScreen() {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const nav = useNav();
  const carts = useLocalCarts();
  const active = carts.filter(c => c.status === 'active');
  const history = useQuery(a => a.listCarts({ limit: 50 }), []);
  const [creating, setCreating] = useState(false);
  const past = (history.data?.items ?? []).filter(
    c => c.status !== 'active' && !carts.some(l => l.id === c.id && l.status === 'active'),
  );

  return (
    <Screen
      back
      title={t('cart.title')}
      eyebrow={t('cart.eyebrow')}
      subtitle={t('cart.intro')}
      refreshing={history.refreshing}
      onRefresh={history.refetch}
    >
      <Button
        label={t('cart.start')}
        icon="plus"
        onPress={() => setCreating(true)}
        testID="cart-start"
        style={styles.mb}
      />

      {active.length ? (
        <>
          <SectionHeader title={t('cart.active')} />
          {active.map(c => (
            <ActiveCard key={c.id} cart={c} onOpen={() => nav.push('CartSession', { id: c.id })} />
          ))}
        </>
      ) : null}

      <SectionHeader
        title={t('cart.history')}
        actionLabel={t('cart.priceHistory')}
        onAction={() => nav.push('CartPrices')}
      />
      {history.loading ? (
        <LoadingSkeleton rows={3} />
      ) : history.error && !history.data ? (
        <ErrorState error={history.error} onRetry={history.reload} compact />
      ) : past.length ? (
        <Card padded={false}>
          {past.map((c, i) => (
            <HistoryRow
              key={c.id}
              cart={c}
              divider={i < past.length - 1}
              onOpen={() => nav.push('CartSession', { id: c.id })}
            />
          ))}
        </Card>
      ) : (
        <EmptyState
          icon="inbox"
          title={t('cart.historyEmptyTitle')}
          body={t('cart.historyEmptyBody')}
          compact
        />
      )}

      <Card style={styles.mtLg} onPress={() => nav.push('CartPrices')}>
        <Text style={styles.cardTitle}>{t('cart.priceHistory')}</Text>
        <Text style={styles.muted}>{t('cart.priceHistorySub')}</Text>
      </Card>

      <NewCartSheet
        visible={creating}
        onClose={() => setCreating(false)}
        onCreate={c => {
          setCreating(false);
          nav.push('CartSession', { id: c.id });
        }}
      />
    </Screen>
  );
}

function ActiveCard({ cart, onOpen }: { cart: LocalCart; onOpen: () => void }) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const money = useMoney();
  const totals = cartTotals(cart);
  const items = itemsLabel(t, totals.line_count);
  const store = cart.store_name ?? t('cart.noStore');
  return (
    <Card
      variant="gold"
      style={styles.mb}
      onPress={onOpen}
      accessibilityLabel={t('cart.openA11y', {
        store,
        items,
        amount: money(totals.total_paise, cart.currency),
      })}
    >
      <View style={styles.rowBetween}>
        <View style={styles.flex}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {store}
          </Text>
          <Text style={styles.muted}>
            {items} · {formatDate(cart.started_at)}
          </Text>
        </View>
        <CartAmount paise={totals.total_paise} currency={cart.currency} style={type.amount} />
      </View>
      <BudgetBar totals={totals} warnPercent={cart.warn_percent} currency={cart.currency} />
      <View style={[styles.rowBetween, styles.mtSm]}>
        <Text style={styles.muted}>
          {cart.dirty || cart.dirtyItems.length ? t('cart.unsynced') : ' '}
        </Text>
        <Button label={t('cart.resume')} size="sm" variant="outline" onPress={onOpen} />
      </View>
    </Card>
  );
}

function HistoryRow({
  cart,
  divider,
  onOpen,
}: {
  cart: Cart;
  divider: boolean;
  onOpen: () => void;
}) {
  const { t } = usePrefs();
  const money = useMoney();
  const store = cart.store_name ?? t('cart.noStore');
  const sub = [
    formatDate(cart.completed_at ?? cart.cancelled_at ?? cart.started_at),
    itemsLabel(t, cart.item_count),
    `${t('cart.estimate')} ${money(cart.estimated_total_paise, cart.currency)}`,
  ].join(' · ');
  return (
    <ListRow
      title={store}
      subtitle={sub}
      onPress={onOpen}
      divider={divider}
      chevron
      right={
        cart.status === 'cancelled' ? (
          <Badge label={t('cart.status.cancelled')} />
        ) : cart.payment ? (
          <CartAmount paise={cart.payment.amount_paise} currency={cart.currency} />
        ) : (
          <Badge tone="warning" label={t('cart.notLinked')} />
        )
      }
    />
  );
}

export function NewCartSheet({
  visible,
  onClose,
  onCreate,
}: {
  visible: boolean;
  onClose: () => void;
  onCreate: (c: LocalCart) => void;
}) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const [store, setStore] = useState('');
  const [budget, setBudget] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [warn, setWarn] = useState<number>(80);
  const [err, setErr] = useState<string | null>(null);
  const symbol = CURRENCIES.find(c => c.code === currency)?.symbol ?? currency;

  const start = () => {
    let budgetPaise: number | null = null;
    if (budget.trim()) {
      budgetPaise = parseRupeesToPaise(budget);
      if (budgetPaise === null || budgetPaise <= 0) {
        setErr(t('cart.new.badBudget'));
        return;
      }
    }
    const c = cartStore.createCart({
      store_name: store,
      currency,
      budget_paise: budgetPaise,
      warn_percent: warn,
    });
    setStore('');
    setBudget('');
    setErr(null);
    onCreate(c);
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('cart.new.title')}
      footer={<Button label={t('cart.new.start')} onPress={start} testID="cart-new-start" />}
    >
      <TextField
        label={t('cart.new.store')}
        value={store}
        onChangeText={setStore}
        placeholder={t('cart.new.storePh')}
        autoCapitalize="words"
        maxLength={80}
        testID="cart-new-store"
      />
      <TextField
        label={t('cart.new.budget')}
        value={budget}
        onChangeText={v => {
          setBudget(v);
          setErr(null);
        }}
        keyboardType="decimal-pad"
        prefix={symbol}
        error={err}
        maxLength={12}
        testID="cart-new-budget"
      />
      <Text style={styles.label}>{t('cart.new.currency')}</Text>
      <View style={styles.chips}>
        {CURRENCIES.map(c => (
          <Chip
            key={c.code}
            label={`${c.symbol} ${c.code}`}
            selected={currency === c.code}
            onPress={() => setCurrency(c.code)}
            compact
          />
        ))}
      </View>
      {currency !== 'INR' ? (
        <InfoNote text={t('cart.new.currencyNote', { code: currency })} />
      ) : null}
      <Text style={styles.label}>{t('cart.new.warnAt')}</Text>
      <View style={styles.chips}>
        {WARN_CHOICES.map(w => (
          <Chip
            key={w}
            label={`${w}%`}
            selected={warn === w}
            onPress={() => setWarn(w)}
            accessibilityLabel={t('cart.new.warnA11y', { pct: w })}
            compact
          />
        ))}
      </View>
    </Sheet>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    mb: { marginBottom: spacing.md },
    mtSm: { marginTop: spacing.sm },
    mtLg: { marginTop: spacing.xl },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    cardTitle: { ...type.bodyStrong, color: c.text },
    muted: { ...type.caption, color: c.textMuted, marginTop: 2 },
    label: { ...type.label, color: c.textMuted, marginTop: spacing.md, marginBottom: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  });
