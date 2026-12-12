import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePrefs } from '../state/PrefsContext';
import { spacing, type, useTheme } from '../theme';
import { formatCompact, formatPaise } from '../utils/money';
import { ProgressBar } from './Progress';

/** Vertical bar chart (e.g. daily spend). Bars are Views; crisp at any density. */
export function BarChart({
  data,
  height = 120,
  highlightKey,
  labelEvery = 5,
}: {
  data: { key: string; label: string; value: number }[];
  height?: number;
  highlightKey?: string;
  labelEvery?: number;
}) {
  const { colors } = useTheme();
  const { prefs, t } = usePrefs();
  const max = Math.max(1, ...data.map(d => d.value));
  const total = data.reduce((s, d) => s + d.value, 0);
  const peak = data.reduce(
    (a, b) => (b.value > a.value ? b : a),
    data[0] ?? { key: '', label: '', value: 0 },
  );
  return (
    <View
      accessible
      accessibilityLabel={
        prefs.privacyMode
          ? t('ui.chartHidden')
          : t('ui.chartA11y', {
              total: formatPaise(total),
              peak: formatPaise(peak.value),
              label: peak.label,
            })
      }
    >
      <View style={[styles.bars, { height }]}>
        {data.map(d => {
          const h = d.value > 0 ? Math.max(3, (d.value / max) * height) : 2;
          const hi = d.key === highlightKey;
          return (
            <View key={d.key} style={styles.barCol}>
              <View
                style={{
                  height: h,
                  width: '62%',
                  borderTopLeftRadius: 3,
                  borderTopRightRadius: 3,
                  backgroundColor: hi
                    ? colors.gold
                    : d.value > 0
                    ? colors.hairlineGold
                    : colors.surface3,
                }}
              />
            </View>
          );
        })}
      </View>
      <View style={[styles.axis, { borderTopColor: colors.border }]}>
        {data.map((d, i) => (
          <View key={d.key} style={styles.barCol}>
            {i % labelEvery === 0 || i === data.length - 1 ? (
              <Text
                style={[styles.tick, { color: colors.textFaint }]}
                numberOfLines={1}
              >
                {d.label}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {!prefs.privacyMode ? (
        <Text
          style={[
            type.caption,
            { color: colors.textMuted, marginTop: spacing.xs },
          ]}
        >
          Peak {formatCompact(peak.value)} · {peak.label}
        </Text>
      ) : null}
    </View>
  );
}

/** Horizontal breakdown bars with label + amount. */
export function BreakdownList({
  rows,
  limit = 6,
}: {
  rows: { key: string; label: string; value: number; sub?: string }[];
  limit?: number;
}) {
  const { colors } = useTheme();
  const { prefs } = usePrefs();
  const max = Math.max(1, ...rows.map(r => r.value));
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  return (
    <View>
      {rows.slice(0, limit).map(r => (
        <View
          key={r.key}
          style={styles.bRow}
          accessible
          accessibilityLabel={`${r.label}, ${
            prefs.privacyMode ? 'amount hidden' : formatPaise(r.value)
          }`}
        >
          <View style={styles.bHead}>
            <Text
              style={[type.small, { color: colors.text, flex: 1 }]}
              numberOfLines={1}
            >
              {r.label}
            </Text>
            <Text
              style={[
                type.small,
                { color: colors.textMuted, fontVariant: ['tabular-nums'] },
              ]}
            >
              {prefs.privacyMode
                ? '••••'
                : `${formatPaise(r.value, {
                    decimals: 'never',
                  })} · ${Math.round((r.value / total) * 100)}%`}
            </Text>
          </View>
          <ProgressBar progress={r.value / max} height={4} />
          {r.sub ? (
            <Text
              style={[type.caption, { color: colors.textFaint, marginTop: 2 }]}
            >
              {r.sub}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  barCol: { flex: 1, alignItems: 'center' },
  axis: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 4,
  },
  tick: { fontSize: 9, width: 28, textAlign: 'center' },
  bRow: { marginBottom: spacing.md },
  bHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
});
