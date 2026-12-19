import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppNotification, Question } from '../../api/peopleTypes';
import {
  Badge,
  BigActionButton,
  Card,
  PlainEmptyState,
  QueryView,
  Screen,
  Sheet,
} from '../../components';
import { relTime } from '../../i18n/format';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';
import { useMoneyText } from '../insights/widgets';
import { notificationText } from './notifText';
import { QuestionAnswer } from './QuestionAnswer';

export function NotificationsScreen() {
  const t = useT();
  const nav = useNav();
  const mutate = useMutate();
  const list = useQuery(api => api.listNotifications(), []);
  const questions = useQuery(api => api.listQuestions().catch(() => []), []);
  const [sheet, setSheet] = useState<Question | null>(null);
  const pendingQ = questions.data?.length ?? 0;

  return (
    <Screen
      back
      title={t('nc.title')}
      subtitle={t('nc.sub')}
      guide={{
        key: 'alerts',
        steps: [
          { glyph: '📩', text: t('nc.guide.1') },
          { glyph: '👆', text: t('nc.guide.2') },
          { glyph: '✅', text: t('nc.guide.3') },
        ],
      }}
      refreshing={list.refreshing}
      onRefresh={list.refetch}
    >
      {pendingQ > 0 ? (
        <BigActionButton
          glyph="❓"
          label={t('nc.needsAnswer', { n: pendingQ })}
          onPress={() => nav.push('NeedsAnswer')}
          testID="nc-needs-answer"
        />
      ) : null}
      <QueryView query={list}>
        {d =>
          d.items.length === 0 ? (
            <PlainEmptyState
              glyph="🔔"
              title={t('nc.empty.title')}
              body={t('nc.empty.body')}
            />
          ) : (
            <>
              {d.unread_count > 0 ? (
                <BigActionButton
                  glyph="✅"
                  label={t('nc.markAll')}
                  variant="secondary"
                  onPress={() => mutate(api => api.markAllNotificationsRead())}
                  style={styles.mt}
                  testID="nc-mark-all"
                />
              ) : null}
              {d.items.map(n => (
                <NotificationCard
                  key={n.id}
                  n={n}
                  onAnswer={async () => {
                    const qs = await mutate(api => api.listQuestions(), {
                      silentError: true,
                    });
                    const q = qs?.find(x => x.id === n.entity_id);
                    if (q) {
                      setSheet(q);
                    } else {
                      nav.push('NeedsAnswer');
                    }
                  }}
                />
              ))}
            </>
          )
        }
      </QueryView>
      <BigActionButton
        glyph="⚙️"
        label={t('nc.choose')}
        variant="secondary"
        onPress={() => nav.push('NotificationTypes')}
        style={styles.mt}
        testID="nc-choose"
      />
      <Sheet
        visible={!!sheet}
        onClose={() => setSheet(null)}
        title={t('na.title')}
        tall
      >
        {sheet ? (
          <QuestionAnswer
            q={sheet}
            onSkip={async () => {
              await mutate(api => api.skipQuestion(sheet.id));
              setSheet(null);
            }}
            onSubmit={async a => {
              const nid = list.data?.items.find(
                x => x.entity_id === sheet.id,
              )?.id;
              if (nid) {
                await mutate(api =>
                  api.notificationAction(nid, { action: 'answer', ...a }),
                );
              } else {
                await mutate(api => api.answerQuestion(sheet.id, a));
              }
              setSheet(null);
            }}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

function NotificationCard({
  n,
  onAnswer,
}: {
  n: AppNotification;
  onAnswer: () => void;
}) {
  const t = useT();
  const nav = useNav();
  const money = useMoneyText();
  const { colors } = useTheme();
  const { show } = useToast();
  const mutate = useMutate();
  const text = notificationText(n, t, money);
  const unread = !n.read_at;
  const needs = n.action_state === 'needed';
  const isQuestion = n.entity_type === 'question';
  const isMatch = n.entity_type === 'repayment_match';

  const open = () => {
    mutate(api => api.markNotificationRead(n.id), { silentError: true });
    switch (n.entity_type) {
      case 'transaction':
        nav.pushInTab('transactions', 'TransactionDetail', { id: n.entity_id! });
        break;
      case 'obligation':
      case 'repayment_match':
        nav.push('Money');
        break;
      case 'recurring':
        nav.push('Money', { tab: 'regular' });
        break;
      case 'account':
        nav.push('BankAccounts');
        break;
      case 'device':
        nav.push('TrackingCheck');
        break;
      default:
        break;
    }
  };

  const act = async (action: 'confirm' | 'reject') => {
    const r = await mutate(api => api.notificationAction(n.id, { action }));
    if (r) {
      show({ message: t(action === 'confirm' ? 'mn.confirmed' : 'mn.rejected') });
    }
  };

  return (
    <Card variant={unread ? 'gold' : 'default'} style={styles.mt}>
      <View style={styles.row}>
        <Text style={[type.bodyStrong, styles.flex, { color: colors.text }]}>
          {text.title}
        </Text>
        {unread ? <Badge label={t('nc.new')} tone="gold" /> : null}
      </View>
      <Text style={[type.body, styles.mtSm, { color: colors.text }]}>{text.body}</Text>
      <Text style={[type.small, { color: colors.textMuted }]}>
        {relTime(t, n.created_at)}
      </Text>

      {needs && isQuestion ? (
        <BigActionButton
          glyph="✍️"
          label={t('nc.answerNow')}
          onPress={onAnswer}
          style={styles.mtSm}
          testID={`nc-answer-${n.id}`}
        />
      ) : null}
      {needs && isMatch ? (
        <>
          <BigActionButton
            glyph="✅"
            label={t('nc.yesDeduct')}
            onPress={() => act('confirm')}
            style={styles.mtSm}
            testID={`nc-confirm-${n.id}`}
          />
          <BigActionButton
            glyph="🚫"
            label={t('nc.notRepayment')}
            variant="secondary"
            onPress={() => act('reject')}
            style={styles.mtSm}
            testID={`nc-reject-${n.id}`}
          />
        </>
      ) : null}
      {needs && n.entity_type === 'account' && n.entity_id ? (
        <BigActionButton
          glyph="🚫"
          label={t('nc.notMine')}
          variant="secondary"
          onPress={async () => {
            const r = await mutate(api => api.decideAccount(n.entity_id!, 'reject'));
            if (r) {
              show({ message: t('nc.notMineDone') });
            }
          }}
          style={styles.mtSm}
          testID={`nc-notmine-${n.id}`}
        />
      ) : null}
      {!needs && n.action_state === 'done' ? (
        <Badge label={isMatch ? t('nc.matched') : t('nc.done')} tone="in" />
      ) : null}
      {!needs && n.action_state === 'rejected' ? (
        <Badge label={isMatch ? t('nc.notMatched') : t('nc.skipped')} tone="neutral" />
      ) : null}

      <View style={[styles.row, styles.mtSm]}>
        {n.entity_type && !isQuestion && !isMatch ? (
          <SmallButton label={t('nc.open')} onPress={open} />
        ) : null}
        <SmallButton
          label={t('nc.askMaya')}
          onPress={() => nav.push('Maya', { context: n.id })}
          testID={`nc-maya-${n.id}`}
        />
        {unread ? (
          <SmallButton
            label={t('nc.markRead')}
            onPress={() => mutate(api => api.markNotificationRead(n.id))}
            testID={`nc-read-${n.id}`}
          />
        ) : null}
      </View>
    </Card>
  );
}

function SmallButton({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={{
        minHeight: MIN_TOUCH,
        paddingHorizontal: spacing.md,
        justifyContent: 'center',
        borderRadius: MIN_TOUCH / 2,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        marginRight: spacing.sm,
      }}
    >
      <Text style={[type.bodyStrong, { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  flex: { flex: 1 },
});
