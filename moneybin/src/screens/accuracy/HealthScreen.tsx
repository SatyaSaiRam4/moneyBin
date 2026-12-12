import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TransactionHealth } from '../../api/accuracyTypes';
import {
  Badge,
  Card,
  ListRow,
  ProgressRing,
  QueryView,
  Screen,
  SectionHeader,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';

export const GRADE_LABEL: Record<TransactionHealth['grade'], string> = {
  excellent: 'Excellent',
  good: 'Good',
  fair: 'Fair',
  needs_attention: 'Needs attention',
};

/** A18 — transaction health: score, explanation and links to fix each issue. */
export function HealthScreen() {
  const health = useQuery(api => api.getTransactionHealth(), []);
  return (
    <Screen
      back
      title="Record health"
      eyebrow="How complete are your records?"
      refreshing={health.refreshing}
      onRefresh={health.refetch}
    >
      <QueryView query={health}>{h => <Body h={h} />}</QueryView>
    </Screen>
  );
}

function Body({ h }: { h: TransactionHealth }) {
  const { colors } = useTheme();
  const nav = useNav();
  const issues = h.items.filter(i => i.count > 0);
  const fine = h.items.filter(i => i.count === 0);
  const tone = h.score >= 75 ? colors.moneyIn : colors.warning;
  return (
    <>
      <Card variant="gold" style={styles.hero}>
        <ProgressRing
          progress={h.score / 100}
          size={92}
          color={tone}
          accessibilityLabel={`Health score ${h.score} out of 100, ${
            GRADE_LABEL[h.grade]
          }`}
        >
          <Text style={[type.heading, { color: colors.text }]}>{h.score}</Text>
        </ProgressRing>
        <View style={styles.heroText}>
          <Text style={[type.label, { color: colors.gold }]}>HEALTH SCORE</Text>
          <Text style={[type.title, { color: colors.text }]}>
            {GRADE_LABEL[h.grade]}
          </Text>
          <Text style={[type.small, { color: colors.textMuted }]}>
            {h.total_transactions} counted payment
            {h.total_transactions === 1 ? '' : 's'}
          </Text>
        </View>
      </Card>

      <SectionHeader title="Why this score" />
      <Card>
        {h.explanation.map((line, i) => (
          <Text
            key={i}
            style={[
              type.small,
              i ? styles.mtXs : null,
              { color: i ? colors.text : colors.textMuted },
            ]}
          >
            {line}
          </Text>
        ))}
      </Card>

      {issues.length ? (
        <>
          <SectionHeader title="To fix" />
          <Card padded={false} style={styles.list}>
            {issues.map((i, idx) => (
              <ListRow
                key={i.key}
                title={i.label}
                subtitle={i.description}
                chevron
                divider={idx < issues.length - 1}
                accessibilityLabel={`${i.count} ${i.label}. ${i.description}. Costs ${i.penalty} points. Open to fix.`}
                onPress={() => nav.push('Review', { tab: i.link.tab })}
                right={
                  <View style={styles.right}>
                    <Badge label={String(i.count)} tone="warning" />
                    <Text style={[type.caption, { color: colors.textFaint }]}>
                      −{i.penalty}
                    </Text>
                  </View>
                }
              />
            ))}
          </Card>
        </>
      ) : null}

      {fine.length ? (
        <>
          <SectionHeader title="Looking good" />
          <Card padded={false} style={styles.list}>
            {fine.map((i, idx) => (
              <ListRow
                key={i.key}
                title={i.label}
                subtitle="Nothing to do"
                divider={idx < fine.length - 1}
                right={<Badge label="✓ 0" tone="in" />}
              />
            ))}
          </Card>
        </>
      ) : null}
      <Text style={[type.caption, styles.mtL, { color: colors.textFaint }]}>
        The score starts at 100 and loses points for each kind of issue (capped
        per kind). Spending without a category and payments without a note count
        by their share of all payments.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center' },
  heroText: { flex: 1, marginLeft: spacing.xl },
  list: { paddingHorizontal: spacing.lg },
  right: { alignItems: 'flex-end' },
  mtXs: { marginTop: spacing.xs },
  mtL: { marginTop: spacing.xl },
});
