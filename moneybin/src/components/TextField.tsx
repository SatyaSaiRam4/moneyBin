import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type ViewStyle,
} from 'react-native';
import { radii, spacing, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';

interface Props {
  label?: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  error?: string | null;
  hint?: string;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  left?: React.ReactNode;
  right?: React.ReactNode;
  style?: ViewStyle;
  autoFocus?: boolean;
  onSubmitEditing?: () => void;
  testID?: string;
  maxLength?: number;
  prefix?: string;
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  hint,
  multiline,
  keyboardType,
  secureTextEntry,
  autoCapitalize,
  left,
  right,
  style,
  autoFocus,
  onSubmitEditing,
  testID,
  maxLength,
  prefix,
}: Props) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.field,
          multiline && styles.multi,
          focused && styles.focused,
          !!error && styles.errored,
        ]}
      >
        {left}
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          style={[styles.input, multiline && styles.inputMulti]}
          multiline={multiline}
          keyboardType={keyboardType}
          secureTextEntry={secureTextEntry}
          autoCapitalize={autoCapitalize}
          autoFocus={autoFocus}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={onSubmitEditing}
          accessibilityLabel={label ?? placeholder}
          maxLength={maxLength}
          selectionColor={colors.accent}
          textAlignVertical={multiline ? 'top' : 'center'}
        />
        {right}
      </View>
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: { marginBottom: spacing.lg },
    label: { ...type.label, color: c.textMuted, marginBottom: spacing.sm },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface2,
      paddingHorizontal: spacing.lg,
    },
    multi: { alignItems: 'flex-start', paddingVertical: spacing.md },
    focused: { borderColor: c.accent, backgroundColor: c.surface },
    errored: { borderColor: c.moneyOut },
    prefix: { ...type.body, color: c.textMuted, marginRight: spacing.xs },
    input: {
      flex: 1,
      ...type.body,
      color: c.text,
      paddingVertical: spacing.sm,
    },
    inputMulti: { minHeight: 96 },
    error: { ...type.small, color: c.moneyOut, marginTop: spacing.xs },
    hint: { ...type.small, color: c.textMuted, marginTop: spacing.xs },
  });
