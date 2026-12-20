import { BRAND } from '../../theme/brand';
import { Icon } from '../../components/Icon';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';

/** Unread alert count for the bell (0 while loading or if the server is old). */
export function useUnreadCount(): number {
  const q = useQuery(api => api.getUnreadCount().catch(() => 0), []);
  return q.data ?? 0;
}

/** Left: Settings · centre: MoneyTrack · right: bell with the unread badge. Words next to every icon. */
export function AppHeaderBar() {
  const nav = useNav();
  const t = useT();
  const { colors } = useTheme();
  const unread = useUnreadCount();
  const btn = {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH,
    borderRadius: MIN_TOUCH / 2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: spacing.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexDirection: 'row' as const,
  };
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => nav.switchTab('settings')}
        accessibilityRole="button"
        accessibilityLabel={t('phead.settings')}
        style={btn}
        testID="header-settings"
      >
        <Icon name="settings" size={20} color={colors.text} />
        <Text style={[type.bodyStrong, { color: colors.text, marginLeft: 6 }]}>
          {t('phead.settings')}
        </Text>
      </Pressable>
      <Text style={[type.bodyStrong, { color: colors.gold }]} numberOfLines={1}>
        MoneyTrack
      </Text>
      <Pressable
        onPress={() => nav.push('Notifications')}
        accessibilityRole="button"
        accessibilityLabel={
          unread > 0 ? t('phead.alertsA11y', { n: unread }) : t('phead.alertsNone')
        }
        style={btn}
        testID="header-bell"
      >
        <Icon name="bell" size={20} color={colors.text} />
        <Text style={[type.bodyStrong, { color: colors.text, marginLeft: 6 }]}>
          {t('phead.alerts')}
        </Text>
        {unread > 0 ? (
          <View style={[styles.badge, { backgroundColor: colors.moneyOut }]}>
            <Text style={styles.badgeText} testID="header-bell-count">
              {unread > 99 ? '99+' : unread}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    marginLeft: 6,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: BRAND.onDanger, fontSize: 13, fontWeight: '700' },
});
