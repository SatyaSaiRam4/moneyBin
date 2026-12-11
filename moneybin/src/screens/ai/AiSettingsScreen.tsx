import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  ListRow,
  QueryView,
  Screen,
  SectionHeader,
  SwitchRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import { ConfirmSheet } from '../shared/Pickers';
import {
  AI_CONSENT_VERSION,
  AI_FACTS,
  AI_NEVER_SENT,
  AI_SENT,
  Bullets,
} from './aiShared';

/** Settings → AI assistant: consent, what is shared, history clearing. */
export function AiSettingsScreen() {
  const nav = useNav();
  const { api } = useSession();
  const { colors } = useTheme();
  const { show } = useToast();
  const mutate = useMutate();
  const consents = useQuery(a => a.listConsents(), []);
  const history = useQuery(a => a.getAiHistory(), []);
  const [confirm, setConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);

  const clear = async () => {
    if (!api) {
      return;
    }
    setClearing(true);
    try {
      const r = await api.clearAiHistory();
      history.reload();
      show({
        message: r.deleted
          ? `Deleted ${r.deleted} message${r.deleted === 1 ? '' : 's'}`
          : 'History was already empty',
      });
      setConfirm(false);
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setClearing(false);
    }
  };

  return (
    <Screen
      back
      title="AI assistant"
      eyebrow="Ask MoneyTrack · Google Gemini"
      refreshing={consents.refreshing}
      onRefresh={consents.refetch}
    >
      <QueryView query={consents}>
        {list => {
          const c = list.find(x => x.scope === 'ai');
          const on = !!c?.granted;
          return (
            <>
              <Card variant="gold">
                <View style={styles.row}>
                  <Text
                    style={[type.heading, styles.flex, { color: colors.text }]}
                  >
                    {on ? 'Assistant allowed' : 'Assistant off'}
                  </Text>
                  <Badge
                    label={on ? '✓ On' : 'Off'}
                    tone={on ? 'in' : 'warning'}
                  />
                </View>
                <SwitchRow
                  title="Allow AI assistant"
                  subtitle={`Sends minimal, masked data to Google Gemini only when you ask a question.${
                    c?.created_at
                      ? `\nLast changed ${formatDateTime(c.created_at)}`
                      : ''
                  }`}
                  value={on}
                  onValueChange={v =>
                    mutate(
                      a =>
                        a.setConsent({
                          scope: 'ai',
                          granted: v,
                          version: AI_CONSENT_VERSION,
                        }),
                      {
                        success: v
                          ? 'AI assistant allowed'
                          : 'AI assistant turned off',
                      },
                    )
                  }
                />
                <Button
                  label="Open assistant"
                  icon="chevronRight"
                  variant="outline"
                  size="sm"
                  onPress={() => nav.push('Ask')}
                  style={styles.mtS}
                />
              </Card>
            </>
          );
        }}
      </QueryView>

      <SectionHeader title="Sent to Google Gemini" />
      <Card>
        <Bullets items={AI_SENT} marker="↑" />
      </Card>
      <SectionHeader title="Never sent" />
      <Card>
        <Bullets items={AI_NEVER_SENT} marker="✕" tone="muted" />
      </Card>
      <SectionHeader title="How it behaves" />
      <Card>
        <Bullets items={AI_FACTS} marker="✓" tone="muted" />
      </Card>

      <SectionHeader title="Conversation history" />
      <Card padded={false}>
        <ListRow
          title="Clear AI history"
          subtitle={
            history.data
              ? history.data.length
                ? `${history.data.length} message${
                    history.data.length === 1 ? '' : 's'
                  } saved`
                : 'Nothing saved'
              : history.error
              ? 'Unavailable offline'
              : 'Loading…'
          }
          danger
          onPress={
            history.data && history.data.length
              ? () => setConfirm(true)
              : undefined
          }
          divider={false}
        />
      </Card>
      <Text style={[type.caption, styles.mtL, { color: colors.textFaint }]}>
        Up to 50 questions a day. Insights on the assistant screen are
        calculated by MoneyTrack and never sent to Google.
      </Text>

      <ConfirmSheet
        visible={confirm}
        onClose={() => setConfirm(false)}
        title="Clear AI history?"
        body="Deletes every saved question and answer from MoneyTrack's servers. Your transactions are not affected."
        confirmLabel="Clear history"
        onConfirm={clear}
        danger
        loading={clearing}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  mtS: { marginTop: spacing.md, alignSelf: 'flex-start' },
  mtL: { marginTop: spacing.lg },
});
