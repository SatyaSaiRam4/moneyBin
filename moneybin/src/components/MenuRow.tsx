import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spacing, useStyles } from '../theme';
import type { Palette } from '../theme';
import { ListRow } from './ListRow';

/** A round soft-green medal holding one emoji (WhatsApp-style settings icon). */
export function Medal({ glyph, size = 44 }: { glyph: string; size?: number }) {
  const styles = useStyles(makeStyles);
  return (
    <View
      style={[
        styles.medal,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <Text
        style={{ fontSize: size * 0.5, lineHeight: size * 0.62 }}
        allowFontScaling={false}
      >
        {glyph}
      </Text>
    </View>
  );
}

/** A settings-style row: emoji medal, title, one grey line, optional right side, chevron. */
export function MenuRow({
  glyph,
  title,
  subtitle,
  right,
  onPress,
  divider = true,
  danger,
  testID,
}: {
  glyph: string;
  title: string;
  subtitle?: string | null;
  right?: React.ReactNode;
  onPress?: () => void;
  divider?: boolean;
  danger?: boolean;
  testID?: string;
}) {
  return (
    <ListRow
      testID={testID}
      left={<Medal glyph={glyph} />}
      title={title}
      subtitle={subtitle}
      right={right}
      chevron={!!onPress}
      onPress={onPress}
      divider={divider}
      danger={danger}
    />
  );
}

/** Card padding that lines rows up with the page edge. */
export const menuCardStyle = { paddingHorizontal: spacing.lg } as const;

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    medal: {
      backgroundColor: c.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
