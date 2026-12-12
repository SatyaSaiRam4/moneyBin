import React from 'react';
import { ActionTile } from '../../components';
import { useNav } from '../../navigation/NavContext';
import { cartTotals } from '../../services/cartStore';
import { useLocalCarts } from '../../services/useCartSync';
import { usePrefs } from '../../state/PrefsContext';
import { useMoney } from './CartWidgets';

/** Home tile: start a shopping trip, or carry on with the one in progress. */
export function HomeCartCard() {
  const { t } = usePrefs();
  const nav = useNav();
  const money = useMoney();
  const active = useLocalCarts().filter(c => c.status === 'active');
  const sub =
    active.length === 1
      ? t('cart.home.active.one', {
          amount: money(cartTotals(active[0]).total_paise, active[0].currency),
        })
      : active.length > 1
      ? t('cart.home.active.other', { n: active.length })
      : t('cart.home.sub');
  return (
    <ActionTile
      glyph="🛒"
      title={t('cart.home.title')}
      subtitle={sub}
      highlight={active.length > 0}
      onPress={() =>
        active.length === 1
          ? nav.push('CartSession', { id: active[0].id })
          : nav.push('SmartCart')
      }
      accessibilityHint={t('cart.home.hint')}
      testID="home-tile-cart"
    />
  );
}
