import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TransferSuggestion } from '../../api/accuracyTypes';
import {
  Badge,
  BigActionButton,
  Card,
  ListRow,
  PlainEmptyState,
  QueryView,
  TxnList,
  TxnRow,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDate, formatDayKey } from '../../utils/date';

/** A17 — "Possible self-transfer" tab: suggestions the user confirms or dismisses. */
export function TransfersTab() {
  const q = useQuery(api => api.listTransferSuggestions(), []);
  const muted = useMuted();
  const t = useT();
  return (
    <QueryView query={q}>
      {list =>
        list.length ? (
          <>
            <Text style={[type.body, styles.intro, muted]}>
              {t('review.transfers.intro')}
            </Text>
            {list.map(s => (
              <SuggestionCard key={s.id} s={s} />
            ))}
          </>
        ) : (
          <PlainEmptyState
            glyph="checkCircle"
            title={t('review.clearTitle')}
            body={t('review.clear.transfers')}
          />
        )
      }
    </QueryView>
  );
}

function useMuted() {
  const { colors } = useTheme();
  return { color: colors.textMuted };
}

function SuggestionCard({ s }: { s: TransferSuggestion }) {
  const nav = useNav();
  const mutate = useMutate();
  const t = useT();
  const { colors } = useTheme();
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const ids = s.transactions.map(x => x.id);
  const card = s.suggested_kind === 'card_payment';
  return (
    <Card style={styles.mb}>
      <View style={styles.rowBetween}>
        <Badge
          label={t(`review.rule.${s.rule}` as StringKey)}
          tone="gold"
        />
        <Badge
          label={s.confidence === 'high' ? t('review.likely') : t('review.possible')}
          tone={s.confidence === 'high' ? 'in' : 'neutral'}
        />
      </View>
      <Text style={[type.body, styles.mtSm, { color: colors.textMuted }]}>
        {s.reason}
      </Text>
      <TxnList style={styles.mtSm}>
        {s.transactions.map(x => (
          <TxnRow
            key={x.id}
            t={x}
            showDate={formatDate(x.occurred_at)}
            onPress={() => nav.push('TransactionDetail', { id: x.id })}
          />
        ))}
      </TxnList>
      <BigActionButton
        label={card ? t('review.yesCard') : t('review.yesTransfer')}
        style={styles.mt}
        loading={busy === 'yes'}
        accessibilityHint={
          ids.length === 1 ? t('review.yesHintOne') : t('review.yesHintBoth')
        }
        onPress={async () => {
          setBusy('yes');
          await mutate(api => api.confirmTransfer(ids, s.suggested_kind), {
            success: card ? t('review.markedCard') : t('review.markedTransfer'),
          });
          setBusy(null);
        }}
      />
      <BigActionButton
        variant="secondary"
        label={t('review.notTransfer')}
        style={styles.mtSm}
        loading={busy === 'no'}
        onPress={async () => {
          setBusy('no');
          await mutate(api => api.dismissTransfer(ids), {
            success: t('review.wontSuggest'),
          });
          setBusy(null);
        }}
      />
    </Card>
  );
}

/** A09 — "Statement gaps": recent imports with their reconciliation result. */
export function StatementsTab() {
  const nav = useNav();
  const t = useT();
  const muted = useMuted();
  const q = useQuery(api => api.listStatementReconciliations(), []);
  return (
    <QueryView query={q}>
      {list =>
        list.length ? (
          <>
            <Text style={[type.body, styles.intro, muted]}>
              {t('review.st.intro')}
            </Text>
            <Card padded={false} style={styles.list}>
              {list.map((r, i) => (
                <ListRow
                  key={r.import_id}
                  title={r.filename}
                  subtitle={
                    r.period
                      ? t('review.st.period', {
                          from: formatDayKey(r.period.from),
                          to: formatDayKey(r.period.to),
                          rows: r.summary.statement_rows,
                          matched: r.summary.matched,
                        })
                      : t('review.st.noRows')
                  }
                  chevron
                  divider={i < list.length - 1}
                  accessibilityLabel={
                    r.gap_count
                      ? t('review.st.a11yGaps', {
                          name: r.filename,
                          n: r.gap_count,
                        })
                      : t('review.st.a11yOk', { name: r.filename })
                  }
                  onPress={() =>
                    nav.push('StatementRecon', { importId: r.import_id })
                  }
                  right={
                    <Badge
                      label={
                        r.gap_count
                          ? t('review.st.gaps', { n: r.gap_count })
                          : t('review.st.ok')
                      }
                      tone={r.gap_count ? 'warning' : 'in'}
                    />
                  }
                />
              ))}
            </Card>
          </>
        ) : (
          <PlainEmptyState
            glyph="bank"
            title={t('review.st.none')}
            body={t('review.st.noneBody')}
            actionGlyph="receipt"
            actionLabel={t('review.st.add')}
            onAction={() => nav.push('Import')}
          />
        )
      }
    </QueryView>
  );
}

const styles = StyleSheet.create({
  intro: { marginBottom: spacing.md },
  mb: { marginBottom: spacing.md },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  list: { paddingHorizontal: spacing.lg },
});
