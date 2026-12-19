import React from 'react';
import { StyleSheet } from 'react-native';
import { NOTIFICATION_TYPES, type NotificationType } from '../../api/peopleTypes';
import {
  BigActionButton,
  Card,
  QueryView,
  Screen,
  SwitchRow,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing } from '../../theme';

export function NotificationTypesScreen() {
  const t = useT();
  const nav = useNav();
  const mutate = useMutate();
  const prefs = useQuery(api => api.getNotificationPrefs(), []);
  const save = (body: Parameters<typeof mutate>[0]) =>
    mutate(body, { silentError: false }).then(r => {
      prefs.refetch();
      return r;
    });
  return (
    <Screen
      back
      title={t('np.title')}
      subtitle={t('np.sub')}
      guide={{
        key: 'notifTypes',
        steps: [
          { glyph: '🔔', text: t('np.guide.1') },
          { glyph: '🔕', text: t('np.guide.2') },
          { glyph: '🌙', text: t('np.guide.3') },
        ],
      }}
    >
      <QueryView query={prefs}>
        {p => (
          <>
            <Card>
              {NOTIFICATION_TYPES.map((ty: NotificationType) => (
                <SwitchRow
                  key={ty}
                  title={t(`notif.${ty}.title` as StringKey)}
                  value={p.types[ty] !== false}
                  onValueChange={v =>
                    save(api => api.setNotificationPrefs({ types: { [ty]: v } }))
                  }
                />
              ))}
            </Card>
            <Card style={styles.mt}>
              <SwitchRow
                title={t('np.reminders')}
                subtitle={`${t('np.remindersSub')} · ${t('np.times', {
                  n: p.purpose_reminder_limit,
                })}`}
                value={p.purpose_reminder_limit > 0}
                onValueChange={v =>
                  save(api =>
                    api.setNotificationPrefs({
                      purpose_reminder_limit: v ? 3 : 0,
                    }),
                  )
                }
              />
              <BigActionButton
                label={t('np.more')}
                glyph="➕"
                variant="secondary"
                onPress={() =>
                  save(api =>
                    api.setNotificationPrefs({
                      purpose_reminder_limit: Math.min(
                        30,
                        p.purpose_reminder_limit + 1,
                      ),
                    }),
                  )
                }
                style={styles.mt}
                testID="np-more"
              />
              <BigActionButton
                label={t('np.less')}
                glyph="➖"
                variant="secondary"
                onPress={() =>
                  save(api =>
                    api.setNotificationPrefs({
                      purpose_reminder_limit: Math.max(
                        0,
                        p.purpose_reminder_limit - 1,
                      ),
                    }),
                  )
                }
                style={styles.mtSm}
                testID="np-less"
              />
            </Card>
            <BigActionButton
              glyph="🌙"
              label={t('np.quiet')}
              variant="secondary"
              onPress={() => nav.push('NotificationSettings')}
              style={styles.mt}
              testID="np-quiet"
            />
          </>
        )}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
});
