import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, Icon } from '../../components';
import { useNav } from '../../navigation/NavContext';
import { cartTotals } from '../../services/cartStore';
import { useLocalCarts } from '../../services/useCartSync';
import { usePrefs } from '../../state/PrefsContext';
import { spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { useMoney } from './CartWidgets';

/** Home entry point: start a trip, or resume the one in progress. */
export function HomeCartCard() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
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
    <Card
      style={styles.card}
      onPress={() =>
        active.length === 1
          ? nav.push('CartSession', { id: active[0].id })
          : nav.push('SmartCart')
      }
      accessibilityLabel={`${t('cart.home.title')}. ${sub}`}
    >
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text style={styles.title}>{t('cart.home.title')}</Text>
          <Text style={[styles.sub, active.length ? { color: colors.goldLight } : null]}>
            {sub}
          </Text>
        </View>
        <Icon name="chevronRight" size={16} color={colors.textMuted} />
      </View>
    </Card>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: { marginTop: spacing.md },
    row: { flexDirection: 'row', alignItems: 'center' },
    flex: { flex: 1 },
    title: { ...type.bodyStrong, color: c.text },
    sub: { ...type.caption, color: c.textMuted, marginTop: 2 },
  });
