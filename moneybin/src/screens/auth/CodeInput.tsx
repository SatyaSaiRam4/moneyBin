import React, { useEffect, useRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { radii, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { useT } from '../../state/PrefsContext';

export const CODE_LENGTH = 6;

export const emptyCode = (): string[] => Array(CODE_LENGTH).fill('');

/**
 * Pure reducer for the six-box code input.
 * `text` is what box `index` now contains: '' (deleted), one digit, an old
 * digit plus a newly typed one, or a pasted / autofilled run of digits.
 */
export function applyCodeInput(
  digits: string[],
  index: number,
  text: string,
): { digits: string[]; focus: number } {
  const next = [...digits];
  const clean = text.replace(/\D/g, '');
  const last = CODE_LENGTH - 1;
  if (clean.length === 0) {
    next[index] = '';
    return { digits: next, focus: index };
  }
  if (clean.length === 1) {
    next[index] = clean;
    return { digits: next, focus: Math.min(index + 1, last) };
  }
  const old = digits[index];
  if (clean.length === 2 && old && clean.includes(old)) {
    // Typed into a filled box: keep the new keystroke.
    next[index] = clean[0] === old ? clean[1] : clean[0];
    return { digits: next, focus: Math.min(index + 1, last) };
  }
  // Paste: a full code always fills from the first box.
  const start = clean.length >= CODE_LENGTH ? 0 : index;
  const chars = clean.slice(0, CODE_LENGTH - start).split('');
  chars.forEach((c, i) => {
    next[start + i] = c;
  });
  return { digits: next, focus: Math.min(start + chars.length, last) };
}

/** Backspace on an empty box clears and focuses the previous one. */
export function applyBackspace(
  digits: string[],
  index: number,
): { digits: string[]; focus: number } | null {
  if (digits[index] || index === 0) {
    return null;
  }
  const next = [...digits];
  next[index - 1] = '';
  return { digits: next, focus: index - 1 };
}

export function CodeInput({
  value,
  onChange,
  onComplete,
  error,
  disabled,
  autoFocus = true,
}: {
  value: string[];
  onChange: (digits: string[]) => void;
  onComplete?: (code: string) => void;
  error?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const tr = useT();
  const refs = useRef<(React.ComponentRef<typeof TextInput> | null)[]>([]);

  useEffect(() => {
    if (autoFocus) {
      refs.current[0]?.focus?.();
    }
  }, [autoFocus]);

  const focus = (i: number) => {
    refs.current[i]?.focus?.();
  };

  const commit = (r: { digits: string[]; focus: number }) => {
    onChange(r.digits);
    focus(r.focus);
    const code = r.digits.join('');
    if (code.length === CODE_LENGTH) {
      onComplete?.(code);
    }
  };

  return (
    <View style={styles.row} accessibilityLabel={tr('code.label')}>
      {value.map((d, i) => (
        <TextInput
          key={i}
          ref={r => {
            refs.current[i] = r;
          }}
          testID={`code-box-${i}`}
          value={d}
          editable={!disabled}
          onChangeText={t => commit(applyCodeInput(value, i, t))}
          onKeyPress={e => {
            if (e.nativeEvent.key === 'Backspace') {
              const r = applyBackspace(value, i);
              if (r) {
                onChange(r.digits);
                focus(r.focus);
              }
            }
          }}
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType={i === 0 ? 'oneTimeCode' : 'none'}
          autoComplete={i === 0 ? 'sms-otp' : 'off'}
          selectTextOnFocus
          selectionColor={colors.gold}
          accessibilityLabel={tr('code.digit', {
            n: i + 1,
            total: CODE_LENGTH,
          })}
          style={[
            styles.box,
            d ? styles.filled : null,
            error ? styles.error : null,
          ]}
        />
      ))}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginVertical: spacing.lg,
    },
    box: {
      width: 46,
      height: 58,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface2,
      color: c.text,
      textAlign: 'center',
      fontFamily: type.serif,
      fontSize: 24,
      padding: 0,
    },
    filled: { borderColor: c.hairlineGold },
    error: { borderColor: c.moneyOut },
  });
