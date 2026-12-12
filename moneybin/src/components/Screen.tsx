import React from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNav } from '../navigation/NavContext';
import { useT } from '../state/PrefsContext';
import { useSession } from '../state/SessionContext';
import { MIN_TOUCH, spacing, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { Icon } from './Icon';

export const TAB_BAR_SPACE = 112;
/** Extra bottom space so a floating action button never covers the last content. */
export const FAB_SPACE = 58 + 24;

interface Props {
  title?: string;
  /** Small uppercase line above the title. */
  eyebrow?: string;
  subtitle?: string;
  /** Show back button (pops the current stack) — or pass a handler. */
  back?: boolean | (() => void);
  right?: React.ReactNode;
  children: React.ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: ViewStyle;
  /** Extra bottom space for the floating tab bar (default true). */
  tabBarSpace?: boolean;
  /** Fixed content rendered under the header, above the scroll area. */
  sticky?: React.ReactNode;
  /** Reserve room at the bottom for a floating action button. */
  fabSpace?: boolean;
}

export function Screen({
  title,
  eyebrow,
  subtitle,
  back,
  right,
  children,
  scroll = true,
  refreshing = false,
  onRefresh,
  contentStyle,
  tabBarSpace = true,
  sticky,
  fabSpace = false,
}: Props) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNav();
  const t = useT();
  const onBack = typeof back === 'function' ? back : back ? nav.pop : undefined;
  const bottom =
    (tabBarSpace ? TAB_BAR_SPACE : spacing.xxl) +
    (fabSpace ? FAB_SPACE : 0) +
    insets.bottom;

  const header =
    title || onBack || right ? (
      <View style={styles.header}>
        <View style={styles.headerRow}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              style={styles.back}
              hitSlop={6}
            >
              <Icon name="chevronLeft" size={18} color={colors.text} />
            </Pressable>
          ) : null}
          <View style={styles.flex} />
          {right}
        </View>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        {title ? (
          <Text
            style={styles.title}
            accessibilityRole="header"
            numberOfLines={2}
          >
            {title}
          </Text>
        ) : null}
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    ) : null;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <OfflineBanner />
      {scroll ? (
        <>
          {sticky ? (
            <>
              <View style={styles.sticky}>{header}</View>
              <View style={styles.sticky}>{sticky}</View>
            </>
          ) : null}
          <ScrollView
            contentContainerStyle={[
              styles.content,
              { paddingBottom: bottom },
              contentStyle,
            ]}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={colors.gold}
                  colors={[colors.gold]}
                  progressBackgroundColor={colors.surface2}
                />
              ) : undefined
            }
          >
            {sticky ? null : header}
            {children}
          </ScrollView>
        </>
      ) : (
        <View style={styles.flex}>
          <View style={styles.sticky}>{header}</View>
          {sticky ? <View style={styles.sticky}>{sticky}</View> : null}
          <View style={[styles.flex, contentStyle]}>{children}</View>
        </View>
      )}
    </View>
  );
}

export function OfflineBanner() {
  const { online } = useSession();
  const { colors } = useTheme();
  const t = useT();
  if (online) {
    return null;
  }
  return (
    <View
      style={[
        bannerStyles.banner,
        { backgroundColor: colors.warningBg, borderColor: colors.warning },
      ]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <Text style={[type.caption, { color: colors.warning }]}>
        {t('ui.offlineBanner')}
      </Text>
    </View>
  );
}

const bannerStyles = StyleSheet.create({
  banner: {
    marginHorizontal: spacing.xl,
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    flex: { flex: 1 },
    content: { paddingHorizontal: spacing.xl },
    header: { paddingTop: spacing.xs, paddingBottom: spacing.lg },
    sticky: { paddingHorizontal: spacing.xl },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: MIN_TOUCH,
    },
    back: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: MIN_TOUCH / 2,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    eyebrow: { ...type.label, color: c.gold, marginTop: spacing.sm },
    title: { ...type.title, color: c.text, marginTop: spacing.xs },
    subtitle: { ...type.small, color: c.textMuted, marginTop: spacing.xs },
  });
