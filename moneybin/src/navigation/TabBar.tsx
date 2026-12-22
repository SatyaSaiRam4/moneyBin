import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '../components/Icon';
import { usePrefs } from '../state/PrefsContext';
import { spacing, TAB_BAR_HEIGHT, toneColors, useStyles, useTheme } from '../theme';
import type { Palette, ToneName } from '../theme';
import type { StringKey } from '../i18n';
import { useNav } from './NavContext';
import type { MainTab } from './routes';

export const TABS: {
  key: MainTab;
  icon: IconName;
  label: StringKey;
  tone: ToneName;
}[] = [
  { key: 'home', icon: 'home', label: 'tab.home', tone: 'accent' },
  { key: 'people', icon: 'people', label: 'tab.people', tone: 'violet' },
  { key: 'reports', icon: 'reports', label: 'tab.reports', tone: 'gold' },
  { key: 'maya', icon: 'maya', label: 'tab.maya', tone: 'teal' },
];

/**
 * Bottom bar (design v6): four tabs, each a drawn icon **and** a word. The active tab sits in a
 * soft filled pill in its own tone (home emerald, people violet, reports amber, Maya teal) and
 * its word is bold; the others are quiet grey.
 */
export function TabBar() {
  const nav = useNav();
  const { t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.bar, { paddingBottom: insets.bottom }]}
      accessibilityRole="tablist"
    >
      {TABS.map(tab => {
        const active = nav.tab === tab.key;
        const label = t(tab.label);
        const pal = toneColors(colors, tab.tone);
        const tint = active ? pal.fg : colors.textMuted;
        return (
          <Pressable
            key={tab.key}
            onPress={() => {
              nav.switchTab(tab.key);
              nav.resetTab(tab.key);
            }}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityHint={t('simple.tabHint')}
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            testID={`tab-${tab.key}`}
          >
            <View
              style={[
                styles.pill,
                active && { backgroundColor: pal.bg, borderColor: pal.line },
              ]}
              testID={active ? `tab-${tab.key}-active` : undefined}
            >
              <Icon name={tab.icon} size={24} color={tint} />
            </View>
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
    pill: {
      width: 60,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    label: { fontSize: 14, lineHeight: 18, marginTop: 2, fontWeight: '500' },
    labelOn: { fontWeight: '700' },
  });
