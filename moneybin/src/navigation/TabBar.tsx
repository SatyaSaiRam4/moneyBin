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

/**
 * Floating tab bar: five tabs, each a drawn icon **and** a word (Simple UI rule 10).
 * The active tab gets a gold pill behind it, so it is clear without relying on colour alone.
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
              accessibilityHint={t('simple.tabHint')}
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
              testID={`tab-${tab.key}`}
            >
              <View style={[styles.iconPill, active && styles.iconPillOn]}>
                <Icon
                  name={tab.icon}
                  size={22}
                  color={active ? colors.onGold : colors.textMuted}
                />
              </View>
              <Text
                style={[
                  styles.label,
                  { color: active ? colors.text : colors.textMuted },
                  active && styles.labelOn,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                maxFontSizeMultiplier={1.4}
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
      paddingHorizontal: spacing.xs,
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
      minHeight: MIN_TOUCH + 16,
      paddingTop: 8,
      paddingBottom: 8,
      paddingHorizontal: 2,
    },
    pressed: { opacity: 0.7 },
    iconPill: {
      width: 52,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconPillOn: { backgroundColor: c.gold },
    label: {
      fontSize: 14,
      lineHeight: 18,
      marginTop: 4,
      fontWeight: '600',
    },
    labelOn: { fontWeight: '700' },
  });
