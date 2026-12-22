import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AppNotification, Question } from '../../api/peopleTypes';
import {
  EmptyState,
  QueryView,
  Row,
  Screen,
  Section,
  Sheet,
  TextButton,
  type IconName,
} from '../../components';
import { relTime } from '../../i18n/format';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing } from '../../theme';
import { useMoneyText } from '../insights/widgets';
import { notificationLine } from './notifText';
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
      refreshing={list.refreshing}
      onRefresh={list.refetch}
    >
      <QueryView query={list}>
        {d =>
          d.items.length === 0 && pendingQ === 0 ? (
            <EmptyState icon="bell" title={t('nc.empty.title')} />
          ) : (
            <>
              {d.unread_count > 0 ? (
                <TextButton
                  label={t('nc.markAll')}
                  onPress={() => mutate(api => api.markAllNotificationsRead())}
                  style={styles.markAll}
                  testID="nc-mark-all"
                />
              ) : null}
              <Section>
                {pendingQ > 0 ? (
                  <Row
                    compact
                    icon="inbox"
          tone="info"
                    dot
                    title={t('nc.needsAnswer', { n: pendingQ })}
                    onPress={() => nav.push('NeedsAnswer')}
                    testID="nc-needs-answer"
                  />
                ) : null}
                {d.items.map(n => (
                  <NotificationRow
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
              </Section>
            </>
          )
        }
      </QueryView>
      <Section>
        <Row
          compact
          icon="settings"
          tone="slate"
          title={t('nc.choose')}
          onPress={() => nav.push('NotificationTypes')}
          testID="nc-choose"
        />
      </Section>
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

const ICON: Record<string, IconName> = {
  incoming_transaction: 'arrowDown',
  outgoing_transaction: 'arrowUp',
  unknown_counterparty: 'alert',
  missing_purpose: 'alert',
  new_bank_account: 'plus',
  possible_repayment: 'swap',
};

const TONE: Record<string, 'in' | 'out' | 'warn' | 'info'> = {
  incoming_transaction: 'in',
  outgoing_transaction: 'out',
  unknown_counterparty: 'warn',
  missing_purpose: 'warn',
  new_bank_account: 'info',
  possible_repayment: 'info',
};

/** One line: icon, what happened, when. A single small action on the right only when the item needs one. */
function NotificationRow({
  n,
  onAnswer,
}: {
  n: AppNotification;
  onAnswer: () => void;
}) {
  const t = useT();
  const nav = useNav();
  const money = useMoneyText();
  const { show } = useToast();
  const mutate = useMutate();
  const line = notificationLine(n, t, money);
  const unread = !n.read_at && !n.resolved_at;
  const needs = n.action_state === 'needed' && !n.resolved_at;
  const isQuestion = n.entity_type === 'question';
  const isMatch = n.entity_type === 'repayment_match';

  const open = () => {
    mutate(api => api.markNotificationRead(n.id), { silentError: true });
    switch (n.entity_type) {
      case 'transaction':
        nav.pushInTab('transactions', 'TransactionDetail', { id: n.entity_id! });
        break;
      case 'question':
        if (needs) {
          onAnswer();
        }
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

  let right: React.ReactNode = null;
  if (needs && isQuestion) {
    right = (
      <TextButton
        label={t('nc.name')}
        onPress={onAnswer}
        testID={`nc-answer-${n.id}`}
      />
    );
  } else if (needs && isMatch) {
    right = (
      <View style={styles.actions}>
        <TextButton
          label={t('nc.yes')}
          onPress={() => act('confirm')}
          testID={`nc-confirm-${n.id}`}
        />
        <TextButton
          label={t('nc.no')}
          onPress={() => act('reject')}
          testID={`nc-reject-${n.id}`}
        />
      </View>
    );
  } else if (needs && n.entity_type === 'account' && n.entity_id) {
    right = (
      <TextButton
        label={t('nc.notMine')}
        testID={`nc-notmine-${n.id}`}
        onPress={async () => {
          const r = await mutate(api => api.decideAccount(n.entity_id!, 'reject'));
          if (r) {
            show({ message: t('nc.notMineDone') });
          }
        }}
      />
    );
  }

  return (
    <Row
      compact
      icon={ICON[n.type] ?? 'bell'}
      tone={TONE[n.type] ?? 'info'}
      title={line}
      value={relTime(t, n.created_at)}
      right={right}
      dot={unread}
      onPress={open}
      chevron={false}
      testID={`nc-row-${n.id}`}
    />
  );
}

const styles = StyleSheet.create({
  markAll: { alignSelf: 'flex-end', marginBottom: spacing.sm },
  actions: { flexDirection: 'row', alignItems: 'center' },
});
