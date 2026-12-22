import { BRAND } from '../theme/brand';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNav } from '../navigation/NavContext';
import { useT } from '../state/PrefsContext';
import { useQuery } from '../state/useQuery';
import { radii, spacing, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { Monogram } from './Monogram';

/** Unread alert count for the bell (0 while loading or if the server is old). */
export function useUnreadCount(): number {
  const q = useQuery(api => api.getUnreadCount().catch(() => 0), []);
  return q.data ?? 0;
}

/**
 * Top app bar of every tab (design v6): LEFT the Money Bin logo · MIDDLE a search pill ·
 * RIGHT the bell (unread badge) and your profile picture (opens Settings). No mic here: Maya has
 * her own tab. <Screen> draws it by itself on a tab's first screen: you rarely use it directly.
 */
export function AppBar({
  onSearch,
}: {
  /** Kept for old callers: the title is now drawn by <Screen> under the bar. */
  title?: string;
  onSearch?: () => void;
  tip?: React.ReactNode;
}) {
  const nav = useNav();
  const t = useT();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const unread = useUnreadCount();
  const me = useQuery(api => api.getMe(), []);
  const name = me.data?.profile.display_name ?? null;
  return (
    <View style={styles.bar}>
      <View
        style={styles.logo}
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('d6.logoA11y')}
        testID="header-logo"
      >
        <Monogram size={40} />
      </View>
      <Pressable
        onPress={onSearch ?? (() => nav.push('Transactions'))}
        accessibilityRole="search"
        accessibilityLabel={t('shell.search')}
        style={({ pressed }) => [styles.search, pressed && styles.pressed]}
        testID="header-search"
      >
        <Icon name="search" size={20} color={colors.textMuted} />
        <Text
          style={styles.searchText}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
        >
          {t('shell.search')}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => nav.push('Notifications')}
        accessibilityRole="button"
        accessibilityLabel={
          unread > 0
            ? t('phead.alertsA11y', { n: unread })
            : t('phead.alertsNone')
        }
        style={styles.round}
        testID="header-bell"
      >
        <Icon name="bell" size={22} color={colors.text} />
        {unread > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText} testID="header-bell-count">
              {unread > 99 ? '99+' : unread}
            </Text>
          </View>
        ) : null}
      </Pressable>
      <Pressable
        onPress={() => nav.push('Settings')}
        accessibilityRole="button"
        accessibilityLabel={t('shell.openSettings')}
        style={styles.profile}
        testID="header-settings"
      >
        <Avatar name={name ?? t('shell.you')} size={40} />
      </Pressable>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingTop: spacing.xs,
      gap: spacing.sm,
    },
    logo: { width: 40, height: 40, borderRadius: 12, overflow: 'hidden' },
    search: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      height: 44,
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      backgroundColor: c.surface2,
      borderWidth: 1,
      borderColor: c.border,
    },
    pressed: { opacity: 0.7 },
    searchText: { ...type.small, color: c.textMuted, flexShrink: 1 },
    round: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.surface2,
      borderWidth: 1,
      borderColor: c.border,
    },
    profile: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badge: {
      position: 'absolute',
      top: 0,
      right: -2,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 4,
      backgroundColor: c.moneyOut,
      borderWidth: 2,
      borderColor: c.bg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeText: { color: BRAND.onDanger, fontSize: 10, lineHeight: 12, fontWeight: '700' },
  });
