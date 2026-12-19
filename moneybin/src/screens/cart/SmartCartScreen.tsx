import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Cart } from '../../api/cartTypes';
import {
  ActionTile,
  Badge,
  BigActionButton,
  Card,
  Chip,
  ErrorState,
  InfoNote,
  ListRow,
  LoadingSkeleton,
  MoreOptions,
  PlainEmptyState,
  Screen,
  SectionHeader,
  Sheet,
  StepButtons,
  StepHeader,
  TextField,
  TileGrid,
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
      guide={{
        key: 'cart',
        autoOpen: true,
        title: t('cart.guide.title'),
        steps: [
          { glyph: '📷', text: t('cart.guide.1') },
          { glyph: '🧮', text: t('cart.guide.2') },
          { glyph: '✅', text: t('cart.guide.3') },
        ],
      }}
      refreshing={history.refreshing}
      onRefresh={history.refetch}
    >
      <SectionHeader title={t('shop.modes.title')} />
      <TileGrid>
        <ActionTile
          glyph="📷"
          title={t('shop.mode.scan')}
          subtitle={t('shop.mode.scanSub')}
          onPress={() => setCreating(true)}
          testID="cart-start"
        />
        <ActionTile
          glyph="🧮"
          title={t('shop.mode.calc')}
          subtitle={t('shop.mode.calcSub')}
          onPress={() => nav.push('ShopCalc')}
          testID="shop-mode-calc"
        />
        <ActionTile
          glyph="🎙"
          title={t('shop.mode.voice')}
          subtitle={t('shop.mode.voiceSub')}
          onPress={() => nav.push('ShopVoice')}
          testID="shop-mode-voice"
        />
        <ActionTile
          glyph="🧾"
          title={t('shop.mode.bill')}
          subtitle={t('shop.mode.billSub')}
          onPress={() => nav.push('ShopBill')}
          testID="shop-mode-bill"
        />
      </TileGrid>
      <View style={styles.mb} />
      <InfoNote text={t('cart.notSpending')} />

      {active.length ? (
        <>
          <SectionHeader title={t('cart.active')} />
          {active.map(c => (
            <ActiveCard key={c.id} cart={c} onOpen={() => nav.push('CartSession', { id: c.id })} />
          ))}
        </>
      ) : null}

      {/* Price history is reached from an item's "Past prices" link (kept as a route, not in the main menu). */}
      <SectionHeader title={t('cart.history')} />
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
        <PlainEmptyState
          glyph="🧾"
          title={t('cart.historyEmptyTitle')}
          body={t('cart.historyEmptyBody')}
        />
      )}

      <NewCartSheet
        visible={creating}
        onClose={() => setCreating(false)}
        onCreate={c => {
          setCreating(false);
          nav.push('CartSession', { id: c.id, startScan: true });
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
      {cart.dirty || cart.dirtyItems.length ? (
        <Text style={[styles.muted, styles.mtSm]}>{t('cart.unsynced')}</Text>
      ) : null}
      <BigActionButton
        label={t('cart.resume')}
        glyph="🛒"
        onPress={onOpen}
        style={styles.mtSm}
        testID={`cart-resume-${cart.id}`}
      />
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

/** New shopping trip in two plain steps: which shop → how much to spend (currency & warning in "More options"). */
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
  const [step, setStep] = useState(0);
  const [store, setStore] = useState('');
  const [budget, setBudget] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [warn, setWarn] = useState<number>(80);
  const [err, setErr] = useState<string | null>(null);
  const symbol = CURRENCIES.find(c => c.code === currency)?.symbol ?? currency;

  useEffect(() => {
    if (visible) {
      setStep(0);
    }
  }, [visible]);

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
      footer={
        step === 0 ? (
          <StepButtons
            onNext={() => setStep(1)}
            nextGlyph="👉"
            nextTestID="cart-new-next"
          />
        ) : (
          <StepButtons
            onBack={() => setStep(0)}
            onNext={start}
            nextLabel={t('cart.new.start')}
            nextGlyph="🛒"
            nextTestID="cart-new-start"
          />
        )
      }
    >
      {step === 0 ? (
        <>
          <StepHeader
            step={1}
            total={2}
            title={t('cart.new.storeQ')}
            subtitle={t('cart.new.storeHint')}
          />
          <TextField
            label={t('cart.new.store')}
            value={store}
            onChangeText={setStore}
            placeholder={t('cart.new.storePh')}
            autoCapitalize="words"
            maxLength={80}
            testID="cart-new-store"
          />
        </>
      ) : (
        <>
          <StepHeader
            step={2}
            total={2}
            title={t('cart.new.budgetQ')}
            subtitle={t('cart.new.budgetHint')}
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
          <MoreOptions initiallyOpen={currency !== 'INR' || warn !== 80}>
            <Text style={styles.label}>{t('cart.new.warnAt')}</Text>
            <View style={styles.chips}>
              {WARN_CHOICES.map(w => (
                <Chip
                  key={w}
                  label={`${w}%`}
                  selected={warn === w}
                  onPress={() => setWarn(w)}
                  accessibilityLabel={t('cart.new.warnA11y', { pct: w })}
                />
              ))}
            </View>
            <Text style={styles.label}>{t('cart.new.currency')}</Text>
            <View style={styles.chips}>
              {CURRENCIES.map(c => (
                <Chip
                  key={c.code}
                  label={`${c.symbol} ${c.code}`}
                  selected={currency === c.code}
                  onPress={() => setCurrency(c.code)}
                />
              ))}
            </View>
            {currency !== 'INR' ? (
              <InfoNote text={t('cart.new.currencyNote', { code: currency })} />
            ) : null}
          </MoreOptions>
        </>
      )}
    </Sheet>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    mb: { marginBottom: spacing.md },
    mtSm: { marginTop: spacing.sm },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    cardTitle: { ...type.bodyStrong, fontSize: 19, color: c.text },
    muted: { ...type.small, color: c.textMuted, marginTop: 2 },
    label: { ...type.label, color: c.textMuted, marginTop: spacing.md, marginBottom: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  });
