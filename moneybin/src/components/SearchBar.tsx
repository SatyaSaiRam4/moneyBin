import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { MIN_TOUCH, radii, spacing, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { useT } from '../state/PrefsContext';
import { Icon } from './Icon';

/** Rounded grey search field with a magnifier (WhatsApp style). */
export function SearchBar({
  value,
  onChangeText,
  placeholder,
  autoFocus,
  testID,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  return (
    <View style={styles.wrap}>
      <Icon name="search" size={20} color={colors.textMuted} />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ?? t('shell.search')}
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        autoFocus={autoFocus}
        accessibilityLabel={placeholder ?? t('shell.search')}
        returnKeyType="search"
        selectionColor={colors.accent}
      />
      {value ? (
        <Pressable
          onPress={() => onChangeText('')}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          hitSlop={12}
        >
          <Icon name="close" size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: MIN_TOUCH - 4,
      borderRadius: radii.pill,
      backgroundColor: c.surface2,
      paddingHorizontal: spacing.lg,
    },
    input: {
      flex: 1,
      ...type.body,
      color: c.text,
      marginLeft: spacing.sm,
      paddingVertical: spacing.sm,
    },
  });
