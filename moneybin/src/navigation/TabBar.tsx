import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../components/Icon';
import { usePrefs } from '../state/PrefsContext';
import { MIN_TOUCH, radii, spacing, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import type { StringKey } from '../i18n';
import { useNav } from './NavContext';
import type { TabKey } from './routes';

const TABS: { key: TabKey; icon: IconName; label: StringKey }[] = [
  { key: 'home', icon: 'home', label: 'tab.home' },
  { key: 'transactions', icon: 'list', label: 'tab.transactions' },
  { key: 'people', icon: 'people', label: 'tab.people' },
  { key: 'plan', icon: 'plan', label: 'tab.plan' },
  { key: 'settings', icon: 'settings', label: 'tab.settings' },
];

/** Floating pill tab bar with a champagne active indicator. */
export function TabBar() {
  const nav = useNav();
  const { t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const stack = nav.stacks[nav.tab];
  if (stack[stack.length - 1]?.name === 'CartSession') {
    return null; // the cart has its own sticky total bar
  }
  return (
    <View
      style={[styles.wrap, { bottom: Math.max(insets.bottom, spacing.md) }]}
      accessibilityRole="tablist"
      pointerEvents="box-none"
    >
      <View style={styles.pill}>
        {TABS.map(tab => {
          const active = nav.tab === tab.key;
          const label = t(tab.label);
          return (
            <Pressable
              key={tab.key}
              onPress={() => nav.switchTab(tab.key)}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: active }}
              style={styles.item}
              testID={`tab-${tab.key}`}
            >
              <View
                style={[
                  styles.indicator,
                  active && { backgroundColor: colors.gold },
                ]}
              />
              <Icon
                name={tab.icon}
                size={20}
                color={active ? colors.gold : colors.textMuted}
              />
              <Text
                style={[
                  styles.label,
                  { color: active ? colors.goldLight : colors.textMuted },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                maxFontSizeMultiplier={1.3}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: { position: 'absolute', left: spacing.lg, right: spacing.lg },
    pill: {
      flexDirection: 'row',
      backgroundColor: c.surface2,
      borderRadius: radii.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.hairlineGold,
      paddingHorizontal: spacing.sm,
      shadowColor: c.shadow,
      shadowOpacity: 0.4,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 10 },
      elevation: 12,
    },
    item: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: MIN_TOUCH + 18,
      paddingTop: 6,
      paddingBottom: 8,
    },
    indicator: {
      width: 18,
      height: 2,
      borderRadius: 1,
      marginBottom: 6,
      backgroundColor: 'transparent',
    },
    label: {
      fontSize: 10,
      marginTop: 4,
      letterSpacing: 0.6,
      fontWeight: '600',
    },
  });
