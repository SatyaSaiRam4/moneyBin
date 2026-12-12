import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TransactionHealth } from '../../api/accuracyTypes';
import {
  Badge,
  BigActionButton,
  Card,
  ListRow,
  MoreOptions,
  PlainEmptyState,
  ProgressRing,
  QueryView,
  Screen,
  SectionHeader,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';

/** English grade words (Home uses these in its own sentence). */
export const GRADE_LABEL: Record<TransactionHealth['grade'], string> = {
  excellent: 'Excellent',
  good: 'Good',
  fair: 'Fair',
  needs_attention: 'Needs attention',
};

/** A18 — "Is everything written down?": score, plain reasons and links to fix each issue. */
export function HealthScreen() {
  const t = useT();
  const health = useQuery(api => api.getTransactionHealth(), []);
  return (
    <Screen
      back
      title={t('health.title')}
      subtitle={t('health.sub')}
      guide={{
        key: 'health',
        autoOpen: false,
        steps: [
          { glyph: '💯', text: t('health.guide.1') },
          { glyph: '📋', text: t('health.guide.2') },
          { glyph: '👆', text: t('health.guide.3') },
        ],
      }}
      refreshing={health.refreshing}
      onRefresh={health.refetch}
    >
      <QueryView query={health}>{h => <Body h={h} />}</QueryView>
    </Screen>
  );
}

function Body({ h }: { h: TransactionHealth }) {
  const { colors } = useTheme();
  const t = useT();
  const nav = useNav();
  const issues = h.items.filter(i => i.count > 0);
  const fine = h.items.filter(i => i.count === 0);
  const tone = h.score >= 75 ? colors.moneyIn : colors.warning;
  const grade = t(`health.grade.${h.grade}` as StringKey);
  return (
    <>
      <Card
        variant="gold"
        style={styles.hero}
        accessibilityLabel={`${t('health.scoreA11y', {
          score: h.score,
          grade,
        })} ${t('health.counted', { n: h.total_transactions })}`}
      >
        <ProgressRing
          progress={h.score / 100}
          size={92}
          color={tone}
          accessibilityLabel={t('health.scoreA11y', { score: h.score, grade })}
        >
          <Text style={[type.heading, { color: colors.text }]}>{h.score}</Text>
        </ProgressRing>
        <View style={styles.heroText}>
          <Text style={[type.caption, { color: colors.gold }]}>
            {t('health.scoreOf', { score: h.score })}
          </Text>
          <Text style={[type.title, { color: colors.text }]}>{grade}</Text>
          <Text style={[type.body, { color: colors.textMuted }]}>
            {t('health.counted', { n: h.total_transactions })}
          </Text>
        </View>
      </Card>

      {issues.length ? (
        <BigActionButton
          glyph="✅"
          label={t('health.checkNow')}
          hint={t('health.checkHint', { n: issues.length })}
          onPress={() => nav.push('Review', { tab: issues[0].link.tab })}
          style={styles.mtL}
          testID="health-fix"
        />
      ) : (
        <PlainEmptyState
          glyph="🎉"
          title={t('health.allGoodTitle')}
          body={t('health.allGoodBody')}
        />
      )}

      {issues.length ? (
        <>
          <SectionHeader title={t('health.toFix')} />
          <Card padded={false} style={styles.list}>
            {issues.map((i, idx) => (
              <ListRow
                key={i.key}
                title={i.label}
                subtitle={i.description}
                chevron
                divider={idx < issues.length - 1}
                accessibilityLabel={t('health.fixA11y', {
                  n: i.count,
                  label: i.label,
                  desc: i.description,
                  points: i.penalty,
                })}
                onPress={() => nav.push('Review', { tab: i.link.tab })}
                right={
                  <View style={styles.right}>
                    <Badge label={String(i.count)} tone="warning" />
                    <Text style={[type.caption, { color: colors.textMuted }]}>
                      {t('health.points', { n: i.penalty })}
                    </Text>
                  </View>
                }
              />
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title={t('health.why')} />
      <Card>
        {h.explanation.map((line, i) => (
          <Text
            key={i}
            style={[
              type.body,
              i ? styles.mtXs : null,
              { color: i ? colors.text : colors.textMuted },
            ]}
          >
            {line}
          </Text>
        ))}
      </Card>

      {fine.length ? (
        <>
          <SectionHeader title={t('health.fine')} />
          <Card padded={false} style={styles.list}>
            {fine.map((i, idx) => (
              <ListRow
                key={i.key}
                title={i.label}
                subtitle={t('health.nothing')}
                divider={idx < fine.length - 1}
                right={<Badge label="✓ 0" tone="in" />}
              />
            ))}
          </Card>
        </>
      ) : null}
      <MoreOptions label={t('health.how')} testID="health-how">
        <Text style={[type.body, { color: colors.textMuted }]}>
          {t('health.howBody')}
        </Text>
      </MoreOptions>
    </>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center' },
  heroText: { flex: 1, marginLeft: spacing.xl },
  list: { paddingHorizontal: spacing.lg },
  right: { alignItems: 'flex-end' },
  mtXs: { marginTop: spacing.xs },
  mtL: { marginTop: spacing.lg },
});
