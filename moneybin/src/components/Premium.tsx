import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  BUTTON_HEIGHT,
  radii,
  ROW_HEIGHT,
  ROW_HEIGHT_COMPACT,
  SECTION_GAP,
  spacing,
  CARD_BORDER,
  CARD_PAD,
  LABEL_GAP,
  TILE,
  TILE_ROW,
  TOUCH,
  toneColors,
  toneForIcon,
  withAlpha,
  type,
  useStyles,
  useTheme,
} from '../theme';
import type { Palette, ToneName } from '../theme';
import { Icon, type IconName } from './Icon';

/**
 * Design system v4 building blocks ("premium"): see moneybin/DESIGN_PREMIUM.md.
 * Section (heading + card of rows) · Row · PrimaryButton · TextButton · StatCard · IconTile.
 * SwitchRow lives in Misc.tsx, SegmentedTabs in SegmentedControl.tsx, Chip in Chip.tsx,
 * BottomSheet in Sheet.tsx, EmptyState / Skeleton in States.tsx.
 */

export type Tone = ToneName;

/**
 * Icon tile (default 40x40, radius 12) with a lightly 3D look made only of layers: a tinted base,
 * a deeper lower half, a soft glossy highlight on top and a 1 px inner border. No shadow.
 * Pick the tone by meaning: in = green, out = red, warn = amber, info = blue, violet = people,
 * teal = Maya / email, rose = receipts, slate = banks / settings, gold = highlights.
 */
export function IconTile({
  icon,
  glyph,
  tone: toneIn,
  size = TILE,
}: {
  icon?: IconName;
  glyph?: IconName;
  tone?: Tone;
  size?: number;
}) {
  const { colors } = useTheme();
  const name = icon ?? glyph;
  const tone = toneIn ?? toneForIcon(name);
  const pal = toneColors(colors, tone);
  const radius = Math.round(size * 0.3);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: pal.bg,
        borderWidth: 1,
        borderColor: pal.line,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      testID={`tile-${tone}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: '46%',
          backgroundColor: pal.deep,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: size * 0.08,
          right: size * 0.08,
          top: 0,
          height: size * 0.3,
          borderBottomLeftRadius: size * 0.3,
          borderBottomRightRadius: size * 0.3,
          backgroundColor: pal.hi,
        }}
      />
      {name ? (
        <Icon
          name={name}
          size={Math.round(size * (size >= 44 ? 0.55 : 0.56))}
          color={pal.fg}
          fill={withAlpha(pal.fg, 0.16)}
        />
      ) : null}
    </View>
  );
}

interface RowProps {
  title: string;
  icon?: IconName;
  glyph?: IconName;
  /** Any custom left element (an avatar). Replaces the tile. */
  left?: React.ReactNode;
  /** One short muted value on the right: "English", "On". Never a sentence. */
  value?: string | null;
  /** One short muted line under the title (≤ 5 words, never a status sentence). */
  subtitle?: string;
  /** Anything custom on the right (a switch, a badge). */
  right?: React.ReactNode;
  onPress?: () => void;
  /** Chevron shown when `onPress` is set unless this is false. */
  chevron?: boolean;
  danger?: boolean;
  /** Colour of the icon tile: in = green, out = red, warn = amber, info = blue, violet, teal, rose, slate, gold. */
  tone?: Tone;
  compact?: boolean;
  /** A small accent dot after the title: "needs attention". */
  dot?: boolean;
  /** Draw the hairline above this row (Section sets it for every row but the first). */
  divider?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

/** One list row: optional icon tile, title, optional single-line muted value, chevron. */
export function Row({
  title,
  icon,
  glyph,
  left,
  value,
  subtitle,
  right,
  onPress,
  chevron,
  danger,
  tone,
  compact,
  dot,
  divider,
  accessibilityLabel,
  testID,
}: RowProps) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const showTile = !left && (icon || glyph);
  const body = (
    <>
      {left ? (
        <View style={styles.left}>{left}</View>
      ) : showTile ? (
        <View style={styles.left}>
          <IconTile
            icon={icon}
            glyph={glyph}
            tone={tone ?? (danger ? 'danger' : undefined)}
            size={TILE_ROW}
          />
        </View>
      ) : null}
      <View style={styles.mid}>
        <Text
          style={[styles.rowTitle, danger && { color: colors.moneyOut }]}
          numberOfLines={2}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSub} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {dot ? <View style={styles.dot} accessibilityElementsHidden /> : null}
      {value ? (
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right ? <View style={styles.right}>{right}</View> : null}
      {onPress && chevron !== false ? (
        <Icon name="chevronRight" size={14} color={colors.textMuted} />
      ) : null}
    </>
  );
  const rowStyle = [styles.row, compact && styles.rowCompact];
  // The hairline between rows starts after the icon / avatar (inset), like a native settings list.
  const inset = CARD_PAD + (left ? 40 + spacing.md : showTile ? TILE_ROW + spacing.md : 0);
  const line = divider ? (
    <View
      pointerEvents="none"
      style={[styles.divider, { left: inset }]}
      testID="row-divider"
    />
  ) : null;
  if (!onPress) {
    return (
      <View
        testID={testID}
        style={rowStyle}
        accessible
        accessibilityLabel={
        accessibilityLabel ??
        [title, subtitle, value].filter(Boolean).join(', ')
      }
      >
        {line}
        {body}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (value ? `${title}, ${value}` : title)}
      style={({ pressed }) => [...rowStyle, pressed && styles.pressed]}
    >
      {line}
      {body}
    </Pressable>
  );
}
(Row as unknown as { isPremiumRow: boolean }).isPremiumRow = true;

/** A heading and ONE card holding its rows (hairlines are drawn between the rows). */
export function Section({
  title,
  action,
  onAction,
  children,
  style,
  testID,
}: {
  title?: string;
  action?: string;
  onAction?: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[styles.section, style]} testID={testID}>
      {title ? (
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {title}
          </Text>
          {action && onAction ? (
            <TextButton label={action} onPress={onAction} />
          ) : null}
        </View>
      ) : null}
      <View style={styles.card} testID={testID ? `${testID}-card` : 'section-card'}>
        {items.map((child, i) => {
          if (
            i > 0 &&
            React.isValidElement(child) &&
            (child.type as unknown as { isPremiumRow?: boolean }).isPremiumRow
          ) {
            return React.cloneElement(child as React.ReactElement<{ divider?: boolean }>, {
              divider: true,
            });
          }
          return child;
        })}
      </View>
    </View>
  );
}

/** The one primary button: 56 high, pill, emerald. */
export function PrimaryButton({
  label,
  onPress,
  icon,
  loading,
  disabled,
  variant = 'primary',
  style,
  testID,
  accessibilityHint,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** soft = quiet pill (secondary), danger = red outline. */
  variant?: 'primary' | 'soft' | 'danger';
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityHint?: string;
  accessibilityLabel?: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const fg =
    variant === 'primary'
      ? colors.onAccent
      : variant === 'danger'
      ? colors.moneyOut
      : colors.accent;
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      onPress={inactive ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.primary,
        variant === 'primary' && { backgroundColor: colors.accent },
        variant === 'soft' && {
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.accent,
        },
        variant === 'danger' && {
          borderWidth: 1,
          borderColor: colors.moneyOut,
        },
        pressed && !inactive && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.btnRow}>
          {icon ? (
            <Icon name={icon} size={18} color={fg} style={styles.btnIcon} />
          ) : null}
          <Text style={[styles.btnLabel, { color: fg }]} numberOfLines={2}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** A plain text action (no box). */
export function TextButton({
  label,
  onPress,
  danger,
  disabled,
  testID,
  style,
}: {
  label: string;
  onPress?: () => void;
  danger?: boolean;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={6}
      style={({ pressed }) => [
        styles.textBtn,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text
        style={[
          styles.textBtnLabel,
          { color: danger ? colors.moneyOut : colors.accent },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** A number-first tile: Label (muted) over a big value. Put 2 in a row for a summary. */
export function StatCard({
  label,
  value,
  tone = 'text',
  onPress,
  style,
  testID,
}: {
  label: string;
  value: string;
  tone?: 'text' | 'in' | 'out' | 'accent';
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const color =
    tone === 'in'
      ? colors.moneyIn
      : tone === 'out'
      ? colors.moneyOut
      : tone === 'accent'
      ? colors.accent
      : colors.text;
  const inner = (
    <>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text
        style={[styles.statValue, { color }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {value}
      </Text>
    </>
  );
  if (onPress) {
    return (
      <Pressable
        testID={testID}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value}`}
        style={({ pressed }) => [styles.stat, pressed && styles.pressed, style]}
      >
        {inner}
      </Pressable>
    );
  }
  return (
    <View
      testID={testID}
      style={[styles.stat, style]}
      accessible
      accessibilityLabel={`${label}, ${value}`}
    >
      {inner}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    tile: {
      width: TILE,
      height: TILE,
      borderRadius: radii.tile,
      backgroundColor: c.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tileGlyph: { fontSize: 20, lineHeight: 26 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: ROW_HEIGHT,
      paddingVertical: spacing.sm,
      paddingHorizontal: CARD_PAD,
    },
    rowCompact: { minHeight: ROW_HEIGHT_COMPACT },
    divider: {
      position: 'absolute',
      top: 0,
      right: 0,
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.divider,
    },
    pressed: { opacity: 0.7 },
    disabled: { opacity: 0.4 },
    left: { marginRight: spacing.md },
    mid: { flex: 1, minWidth: 0 },
    rowTitle: { ...type.rowTitle, fontWeight: '500', color: c.text },
    rowSub: { ...type.caption, color: c.textMuted, marginTop: 2 },
    value: {
      ...type.rowSub,
      fontSize: 15,
      color: c.textMuted,
      marginLeft: spacing.md,
      marginRight: spacing.sm,
      flexShrink: 1,
      maxWidth: '45%',
    },
    right: { marginLeft: spacing.md, alignItems: 'flex-end' },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: c.accent,
      marginLeft: spacing.sm,
      marginRight: spacing.xs,
    },
    section: { marginTop: SECTION_GAP },
    sectionHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 24,
      marginBottom: LABEL_GAP,
      paddingHorizontal: spacing.xs,
    },
    sectionTitle: { ...type.section, color: c.textMuted },
    card: {
      backgroundColor: c.surface,
      borderRadius: radii.card,
      borderWidth: CARD_BORDER,
      borderColor: c.border,
      overflow: 'hidden',
    },
    primary: {
      minHeight: BUTTON_HEIGHT,
      borderRadius: radii.pill,
      paddingHorizontal: spacing.xxl,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'stretch',
    },
    btnRow: { flexDirection: 'row', alignItems: 'center' },
    btnIcon: { marginRight: spacing.sm },
    btnLabel: { ...type.bodyStrong, textAlign: 'center' },
    textBtn: {
      minHeight: TOUCH,
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
    },
    textBtnLabel: { ...type.label },
    stat: {
      flex: 1,
      backgroundColor: c.surface,
      borderRadius: radii.card,
      borderWidth: CARD_BORDER,
      borderColor: c.border,
      padding: 14,
    },
    statLabel: { ...type.caption, color: c.textMuted },
    statValue: { ...type.heading, marginTop: spacing.xs, fontVariant: ['tabular-nums'] },
  });
