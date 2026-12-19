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
import { HowItWorks, type GuideSpec } from './HowItWorks';

export const TAB_BAR_SPACE = 124;
/** Extra bottom space so a floating action button never covers the last content. */
export const FAB_SPACE = 64 + 24;

interface Props {
  title?: string;
  /** Small uppercase line above the title. */
  eyebrow?: string;
  /** One plain sentence that says what this screen is for ("Here you see every payment"). */
  subtitle?: string;
  /** "How does this work?" button + 3-step guide under the title (optionally shown on first visit). */
  guide?: GuideSpec;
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
  /** App bar shown above the header (Settings · MoneyTrack · bell). */
  topBar?: React.ReactNode;
}

export function Screen({
  title,
  eyebrow,
  subtitle,
  guide,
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
  topBar,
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
    title || onBack || right || guide ? (
      <View style={styles.header}>
        {topBar}
        <View style={styles.headerRow}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}
              hitSlop={6}
              testID="screen-back"
            >
              <Icon name="chevronLeft" size={18} color={colors.text} />
              <Text style={styles.backText}>{t('common.back')}</Text>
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
            numberOfLines={3}
          >
            {title}
          </Text>
        ) : null}
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        {guide ? <HowItWorks guide={guide} /> : null}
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
      <Text style={[type.small, { color: colors.warning }]}>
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
      flexDirection: 'row',
      minHeight: MIN_TOUCH,
      paddingLeft: spacing.md,
      paddingRight: spacing.lg,
      borderRadius: MIN_TOUCH / 2,
      borderWidth: 1,
      borderColor: c.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backText: { ...type.bodyStrong, color: c.text, marginLeft: spacing.xs },
    pressed: { opacity: 0.7 },
    eyebrow: { ...type.label, color: c.gold, marginTop: spacing.sm },
    title: { ...type.title, color: c.text, marginTop: spacing.xs },
    subtitle: { ...type.lead, color: c.textMuted, marginTop: spacing.xs },
  });
