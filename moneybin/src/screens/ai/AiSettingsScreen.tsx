import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  BigActionButton,
  Card,
  ListRow,
  MoreOptions,
  QueryView,
  Screen,
  SectionHeader,
  SwitchRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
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

/** Settings › Ask questions (AI): on / off, what is sent, delete saved questions. */
export function AiSettingsScreen() {
  const nav = useNav();
  const t = useT();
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
          ? t(r.deleted === 1 ? 'aiset.deleted.one' : 'aiset.deleted.other', {
              n: r.deleted,
            })
          : t('aiset.empty'),
      });
      setConfirm(false);
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setClearing(false);
    }
  };

  const n = history.data?.length ?? 0;
  return (
    <Screen
      back
      title={t('aiset.title')}
      subtitle={t('aiset.sub')}
      guide={{
        key: 'aiSettings',
        steps: [
          { glyph: '🔘', text: t('aiset.guide.1') },
          { glyph: '🔒', text: t('aiset.guide.2') },
          { glyph: '🗑', text: t('aiset.guide.3') },
        ],
      }}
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
                    {on ? t('aiset.on') : t('aiset.off')}
                  </Text>
                  <Badge
                    label={on ? t('aiset.badgeOn') : t('aiset.badgeOff')}
                    tone={on ? 'in' : 'warning'}
                  />
                </View>
                <SwitchRow
                  title={t('aiset.switch')}
                  subtitle={
                    t('aiset.switchSub') +
                    (c?.created_at
                      ? `\n${t('aiset.changed', {
                          date: formatDateTime(c.created_at),
                        })}`
                      : '')
                  }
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
                        success: v ? t('aiset.toastOn') : t('aiset.toastOff'),
                      },
                    )
                  }
                />
              </Card>
              <BigActionButton
                glyph="💬"
                label={t('aiset.open')}
                hint={t('aiset.openHint')}
                onPress={() => nav.push('Maya', { source: 'tap' })}
                style={styles.mtL}
                testID="ai-open"
              />
            </>
          );
        }}
      </QueryView>

      <SectionHeader title={t('ask.sentTitle')} />
      <Card>
        <Bullets items={AI_SENT} marker="↑" />
      </Card>
      <SectionHeader title={t('ask.neverTitle')} />
      <Card>
        <Bullets items={AI_NEVER_SENT} marker="✕" tone="muted" />
      </Card>
      <MoreOptions label={t('ask.factsTitle')} testID="aiset-facts">
        <Card>
          <Bullets items={AI_FACTS} marker="✓" tone="muted" />
        </Card>
      </MoreOptions>

      <SectionHeader title={t('aiset.history')} />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title={t('aiset.clear')}
          subtitle={
            history.data
              ? n
                ? t(n === 1 ? 'aiset.saved.one' : 'aiset.saved.other', { n })
                : t('aiset.nothing')
              : history.error
              ? t('aiset.offline')
              : t('aiset.loading')
          }
          danger
          onPress={n ? () => setConfirm(true) : undefined}
          divider={false}
        />
      </Card>
      <Text style={[type.caption, styles.mtL, { color: colors.textMuted }]}>
        {t('aiset.limit')}
      </Text>

      <ConfirmSheet
        visible={confirm}
        onClose={() => setConfirm(false)}
        title={t('aiset.clearQ')}
        body={t('aiset.clearBody')}
        confirmLabel={t('aiset.clearYes')}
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
  listCard: { paddingHorizontal: spacing.lg },
  mtL: { marginTop: spacing.lg },
});
