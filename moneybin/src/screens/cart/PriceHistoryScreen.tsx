import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ProductHistoryRow } from '../../api/cartTypes';
import {
  Card,
  EmptyState,
  ErrorState,
  ListRow,
  LoadingSkeleton,
  Screen,
  SectionHeader,
  TextField,
} from '../../components';
import type { StringKey } from '../../i18n';
import type { ScreenProps } from '../../navigation/routes';
import { usePrefs } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { formatDate } from '../../utils/date';
import { useMoney } from './CartWidgets';

/** Item-wise purchase history: last / lowest / highest price per product, and every purchase. */
export function PriceHistoryScreen({ params }: ScreenProps<'CartPrices'>) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selected, setSelected] = useState<string | null>(params?.key ?? null);
  useEffect(() => {
    const h = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(h);
  }, [q]);
  const rows = useQuery(a => a.getProductHistory(debounced || undefined), [debounced]);
  const list = rows.data ?? [];
  const current = list.find(r => r.key === selected) ?? null;

  return (
    <Screen
      back
      title={t('cart.prices.title')}
      subtitle={t('cart.priceHistorySub')}
      refreshing={rows.refreshing}
      onRefresh={rows.refetch}
    >
      <TextField
        value={q}
        onChangeText={setQ}
        placeholder={t('cart.prices.search')}
        testID="cart-prices-search"
        maxLength={60}
      />
      {selected ? <Points rowKey={selected} row={current} /> : null}
      {rows.loading ? (
        <LoadingSkeleton rows={5} />
      ) : rows.error && !rows.data ? (
        <ErrorState error={rows.error} onRetry={rows.reload} compact />
      ) : list.length ? (
        <Card padded={false} style={styles.mt}>
          {list.map((r, i) => (
            <Row
              key={r.key}
              row={r}
              divider={i < list.length - 1}
              onPress={() => setSelected(r.key === selected ? null : r.key)}
            />
          ))}
        </Card>
      ) : (
        <EmptyState icon="inbox" title={t('cart.prices.emptyTitle')} body={t('cart.prices.empty')} />
      )}
    </Screen>
  );
}

function Change({ paise }: { paise: number }) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const money = useMoney();
  const text =
    paise > 0
      ? `▲ ${t('cart.prices.up', { amount: money(paise) })}`
      : paise < 0
      ? `▼ ${t('cart.prices.down', { amount: money(-paise) })}`
      : t('cart.prices.flat');
  return (
    <Text
      style={[
        type.caption,
        { color: paise > 0 ? colors.warning : paise < 0 ? colors.moneyIn : colors.textMuted },
      ]}
    >
      {text}
    </Text>
  );
}

function Row({
  row,
  divider,
  onPress,
}: {
  row: ProductHistoryRow;
  divider: boolean;
  onPress: () => void;
}) {
  const { t } = usePrefs();
  const money = useMoney();
  const per = row.unit === 'pc' ? '' : t(`cart.per.${row.unit}` as StringKey);
  return (
    <ListRow
      title={row.name}
      subtitle={`${t('cart.prices.last', {
        amount: money(row.last_price_paise) + per,
        store: row.last_store ?? t('cart.noStore'),
      })}\n${t('cart.prices.range', {
        min: money(row.min_price_paise),
        max: money(row.max_price_paise),
        n: row.times,
      })}`}
      right={<Change paise={row.change_paise} />}
      onPress={onPress}
      divider={divider}
    />
  );
}

function Points({ rowKey, row }: { rowKey: string; row: ProductHistoryRow | null }) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const money = useMoney();
  const q = useQuery(a => a.getPriceHistory(rowKey), [rowKey]);
  return (
    <View style={styles.mt}>
      <SectionHeader title={row ? row.name : t('cart.prices.points')} />
      {q.loading ? (
        <LoadingSkeleton rows={2} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={q.reload} compact />
      ) : (
        <Card padded={false}>
          {(q.data ?? []).map((p, i, arr) => (
            <ListRow
              key={`${p.observed_at}-${i}`}
              title={`${money(p.unit_price_paise)}${
                p.unit === 'pc' ? '' : t(`cart.per.${p.unit}` as StringKey)
              }`}
              subtitle={`${formatDate(p.observed_at, true)} · ${p.store_name ?? t('cart.noStore')}`}
              divider={i < arr.length - 1}
            />
          ))}
        </Card>
      )}
    </View>
  );
}

const makeStyles = (_c: Palette) =>
  StyleSheet.create({
    mt: { marginTop: spacing.md },
  });
