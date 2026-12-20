import { BRAND } from '../theme/brand';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNav } from '../navigation/NavContext';
import { useT } from '../state/PrefsContext';
import { useQuery } from '../state/useQuery';
import { MIN_TOUCH, spacing, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { useRouteInfo } from '../navigation/RouteInfo';
import { Avatar } from './Avatar';
import { Icon } from './Icon';

/** Unread alert count for the bell (0 while loading or if the server is old). */
export function useUnreadCount(): number {
  const q = useQuery(api => api.getUnreadCount().catch(() => 0), []);
  return q.data ?? 0;
}

/**
 * Top app bar of every tab: your picture (opens Settings) · title · [search] · bell with the
 * unread number. <Screen> draws it by itself on a tab's first screen — you rarely use it directly.
 */
export function AppBar({
  title,
  onSearch,
  tip,
}: {
  title: string;
  onSearch?: () => void;
  /** An <InfoTip> shown right after the title. */
  tip?: React.ReactNode;
}) {
  const nav = useNav();
  const t = useT();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const unread = useUnreadCount();
  // small mic: opens Maya already listening (Home, People, Reports; Maya has her own tab)
  const tab = useRouteInfo()?.tab;
  const showMic = tab === 'home' || tab === 'people' || tab === 'reports';
  const me = useQuery(api => api.getMe(), []);
  const name = me.data?.profile.display_name ?? null;
  return (
    <View style={styles.bar}>
      <Pressable
        onPress={() => nav.push('Settings')}
        accessibilityRole="button"
        accessibilityLabel={t('shell.openSettings')}
        style={styles.profile}
        testID="header-settings"
      >
        <Avatar name={name ?? t('shell.you')} size={40} />
      </Pressable>
      <View style={styles.titleWrap}>
        <Text
          style={styles.title}
          accessibilityRole="header"
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
        >
          {title}
        </Text>
        {tip}
      </View>
      {showMic ? (
        <Pressable
          onPress={() => nav.push('Maya', { listen: true, source: 'appbar' })}
          accessibilityRole="button"
          accessibilityLabel={t('mv.appbarMic')}
          style={styles.icon}
          testID="header-mic"
        >
          <Icon name="mic" size={24} color={colors.accent} />
        </Pressable>
      ) : null}
      {onSearch ? (
        <Pressable
          onPress={onSearch}
          accessibilityRole="button"
          accessibilityLabel={t('shell.search')}
          style={styles.icon}
          testID="header-search"
        >
          <Icon name="search" size={24} color={colors.text} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={() => nav.push('Notifications')}
        accessibilityRole="button"
        accessibilityLabel={
          unread > 0
            ? t('phead.alertsA11y', { n: unread })
            : t('phead.alertsNone')
        }
        style={styles.icon}
        testID="header-bell"
      >
        <Icon name="bell" size={24} color={colors.text} />
        {unread > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText} testID="header-bell-count">
              {unread > 99 ? '99+' : unread}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: MIN_TOUCH,
      paddingTop: spacing.xs,
    },
    profile: {
      minHeight: MIN_TOUCH,
      minWidth: 48,
      justifyContent: 'center',
      alignItems: 'flex-start',
    },
    titleWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      marginLeft: spacing.xs,
    },
    title: { ...type.title, color: c.text, flexShrink: 1 },
    icon: {
      minHeight: MIN_TOUCH,
      minWidth: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
      position: 'absolute',
      top: 8,
      right: 6,
      minWidth: 20,
      height: 20,
      borderRadius: 10,
      paddingHorizontal: 5,
      backgroundColor: c.moneyOut,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: { color: BRAND.onDanger, fontSize: 12, fontWeight: '700' },
  });
