import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../components/Icon';
import { usePrefs } from '../state/PrefsContext';
import { spacing, TAB_BAR_HEIGHT, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import type { StringKey } from '../i18n';
import { useNav } from './NavContext';
import type { MainTab } from './routes';

export const TABS: { key: MainTab; icon: IconName; label: StringKey }[] = [
  { key: 'home', icon: 'home', label: 'tab.home' },
  { key: 'people', icon: 'people', label: 'tab.people' },
  { key: 'shopping', icon: 'cart', label: 'tab.shopping' },
  { key: 'reports', icon: 'plan', label: 'tab.reports' },
  { key: 'maya', icon: 'mic', label: 'tab.maya' },
];

/**
 * WhatsApp-style bottom bar: five tabs, each a drawn icon **and** a word. The active tab is
 * shown in the accent colour with a bold word; no pill, no gold.
 */
export function TabBar() {
  const nav = useNav();
  const { t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const stack = nav.stacks[nav.tab];
  const top = stack[stack.length - 1]?.name;
  if (top === 'CartSession' || top === 'ShopCalc') {
    return null; // the cart / calculator has its own sticky total bar
  }
  return (
    <View
      style={[styles.bar, { paddingBottom: insets.bottom }]}
      accessibilityRole="tablist"
    >
      {TABS.map(tab => {
        const active = nav.tab === tab.key;
        const label = t(tab.label);
        const tint = active ? colors.accent : colors.textMuted;
        return (
          <Pressable
            key={tab.key}
            onPress={() => nav.switchTab(tab.key)}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityHint={t('simple.tabHint')}
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            testID={`tab-${tab.key}`}
          >
            <Icon name={tab.icon} size={24} color={tint} />
            <Text
              style={[styles.label, { color: tint }, active && styles.labelOn]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              maxFontSizeMultiplier={1.3}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    bar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
      backgroundColor: c.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    item: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: TAB_BAR_HEIGHT,
      paddingVertical: spacing.sm,
      paddingHorizontal: 2,
    },
    pressed: { opacity: 0.6 },
    label: { fontSize: 14, lineHeight: 18, marginTop: 4, fontWeight: '500' },
    labelOn: { fontWeight: '700' },
  });
