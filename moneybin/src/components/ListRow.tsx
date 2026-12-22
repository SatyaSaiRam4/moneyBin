import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ROW_HEIGHT, spacing, TILE_ROW, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { Icon, type IconName } from './Icon';
import { IconTile } from './Premium';

interface Props {
  title: string;
  subtitle?: string | null;
  left?: React.ReactNode;
  /** A drawn icon tile on the left (when there is no custom `left`). */
  icon?: IconName;
  right?: React.ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  accessibilityLabel?: string;
  divider?: boolean;
  danger?: boolean;
  onLongPress?: () => void;
  /** Tapping the title itself does this (e.g. a name opens that person) instead of the row action. */
  onPressTitle?: () => void;
  /** A custom line under the subtitle (tags). */
  meta?: React.ReactNode;
  titleLines?: number;
  subtitleLines?: number;
  testID?: string;
}

export function ListRow({
  title,
  subtitle,
  left,
  icon,
  right,
  onPress,
  chevron,
  accessibilityLabel,
  divider = true,
  danger,
  onLongPress,
  onPressTitle,
  meta,
  titleLines = 2,
  subtitleLines = 2,
  testID,
}: Props) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const body = (
    <>
      {left ? (
        <View style={styles.left}>{left}</View>
      ) : icon ? (
        <View style={styles.left}>
          <IconTile icon={icon} size={TILE_ROW} />
        </View>
      ) : null}
      <View style={styles.mid}>
        <Text
          style={[styles.title, danger && { color: colors.moneyOut }]}
          numberOfLines={titleLines}
          onPress={onPressTitle}
          suppressHighlighting
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={subtitleLines}>
            {subtitle}
          </Text>
        ) : null}
        {meta ? <View style={styles.meta}>{meta}</View> : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
      {chevron ? (
        <Icon name="chevronRight" size={14} color={colors.textMuted} />
      ) : null}
    </>
  );
  if (!onPress) {
    return (
      <View
        testID={testID}
        style={[styles.row, divider && styles.divider]}
        accessible
        accessibilityLabel={accessibilityLabel}
      >
        {body}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={({ pressed }) => [
        styles.row,
        divider && styles.divider,
        pressed && styles.pressed,
      ]}
    >
      {body}
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: ROW_HEIGHT,
      paddingVertical: spacing.sm,
    },
    divider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.divider,
    },
    pressed: { opacity: 0.7 },
    left: { marginRight: spacing.md },
    mid: { flex: 1, minWidth: 0 },
    meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
    right: { marginLeft: spacing.md, alignItems: 'flex-end' },
    title: { ...type.rowTitle, fontWeight: '500', color: c.text },
    subtitle: { ...type.caption, color: c.textMuted, marginTop: 2 },
  });
