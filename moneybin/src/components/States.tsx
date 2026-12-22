import React, { useEffect, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  View,
  type DimensionValue,
} from 'react-native';
import { ApiError } from '../api/client';
import { CARD_PAD, radii, spacing, TILE_HERO, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { useT } from '../state/PrefsContext';
import { Button } from './Button';
import { IconTile, TextButton } from './Premium';
import { Icon, type IconName } from './Icon';

/**
 * The one empty-state look (final polish v6): a bordered card with a tone icon tile, ONE bold line,
 * an optional short muted line, and at most one action (outline) plus an optional quiet text link.
 * `EmptyState` and `PlainEmptyState` both draw this, so every empty screen matches.
 */
export function EmptyCard({
  icon = 'inbox',
  title,
  body,
  actionLabel,
  actionIcon,
  onAction,
  secondaryLabel,
  onSecondary,
  testID,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  actionLabel?: string;
  actionIcon?: IconName;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.emptyCard} testID={testID ?? 'empty-card'}>
      <View
        style={styles.emptyLine}
        accessible
        accessibilityLabel={body ? `${title}. ${body}` : title}
      >
        <IconTile icon={icon} size={TILE_HERO} />
        <View style={styles.emptyText}>
          <Text style={styles.emptyTitle}>{title}</Text>
          {body ? <Text style={styles.emptyBody}>{body}</Text> : null}
        </View>
      </View>
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          icon={actionIcon}
          variant="outline"
          size="sm"
          onPress={onAction}
          style={styles.emptyBtn}
        />
      ) : null}
      {secondaryLabel && onSecondary ? (
        <TextButton
          label={secondaryLabel}
          onPress={onSecondary}
          style={styles.emptySecondary}
        />
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon = 'inbox',
  title,
  body,
  actionLabel,
  onAction,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}) {
  return (
    <EmptyCard
      icon={icon}
      title={title}
      body={body}
      actionLabel={actionLabel}
      onAction={onAction}
    />
  );
}

export function ErrorState({
  error,
  onRetry,
  compact,
}: {
  error: unknown;
  onRetry?: () => void;
  compact?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const offline = error instanceof ApiError && error.isOffline;
  const t = useT();
  const title = offline ? t('ui.offlineTitle') : t('ui.loadFailed');
  const body = offline
    ? t('ui.offlineBody')
    : error instanceof Error
    ? error.message
    : t('ui.somethingWrong');
  return (
    <View
      style={[styles.wrap, compact && styles.compact]}
      accessibilityRole="alert"
    >
      <View
        style={[
          styles.medal,
          { borderWidth: 1, backgroundColor: 'transparent', borderColor: offline ? colors.warning : colors.moneyOut },
        ]}
      >
        <Icon
          name="alert"
          size={22}
          color={offline ? colors.warning : colors.moneyOut}
        />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {onRetry ? (
        <Button
          label={t('common.retry')}
          onPress={onRetry}
          variant="outline"
          size="sm"
          style={styles.btn}
        />
      ) : null}
    </View>
  );
}

export function Skeleton({
  width = '100%',
  height = 14,
  radius = 8,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: object;
}) {
  const { colors } = useTheme();
  const anim = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 0.5,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);
  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: colors.surface3,
          opacity: anim,
        },
        style,
      ]}
    />
  );
}

/** Generic page skeleton: hero card + rows. */
export function LoadingSkeleton({
  rows = 5,
  hero = true,
}: {
  rows?: number;
  hero?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const t = useT();
  return (
    <View accessibilityLabel={t('ui.loading')} accessibilityRole="progressbar">
      {hero ? (
        <View style={styles.skHero}>
          <Skeleton width={90} height={10} />
          <Skeleton width={180} height={34} style={styles.gap} />
          <Skeleton width={'70%'} height={10} style={styles.gap} />
        </View>
      ) : null}
      <View style={styles.skCard}>
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={[styles.skRow, i > 0 && styles.skLine]}>
          <Skeleton width={40} height={40} radius={20} />
          <View style={styles.skMid}>
            <Skeleton width={'60%'} height={12} />
            <Skeleton width={'35%'} height={10} style={styles.gapSm} />
          </View>
          <Skeleton width={64} height={14} />
        </View>
      ))}
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: {
      alignItems: 'center',
      paddingVertical: spacing.xxl,
      paddingHorizontal: spacing.xxl,
    },
    compact: { paddingVertical: spacing.lg },
    medal: {
      width: 56,
      height: 56,
      borderRadius: radii.tile + 4,
      backgroundColor: c.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.lg,
    },
    title: { ...type.heading, color: c.text, textAlign: 'center' },
    body: {
      ...type.body,
      color: c.textMuted,
      textAlign: 'center',
      marginTop: spacing.sm,
      maxWidth: 300,
    },
    btn: { marginTop: spacing.xl, alignSelf: 'center', minWidth: 200 },
    emptyCard: {
      backgroundColor: c.surface,
      borderRadius: radii.card,
      borderWidth: 1,
      borderColor: c.border,
      padding: CARD_PAD,
      marginTop: spacing.md,
    },
    emptyLine: { flexDirection: 'row', alignItems: 'center' },
    emptyText: { flex: 1, marginLeft: spacing.md },
    emptyTitle: { ...type.bodyStrong, color: c.text },
    emptyBody: { ...type.caption, color: c.textMuted, marginTop: 2 },
    emptyBtn: { marginTop: spacing.md, alignSelf: 'stretch', minHeight: 48 },
    emptySecondary: { alignSelf: 'center' },
    skHero: {
      backgroundColor: c.surface,
      borderRadius: radii.card,
      padding: CARD_PAD,
      marginBottom: spacing.lg,
      borderWidth: 1,
      borderColor: c.border,
    },
    gap: { marginTop: spacing.md },
    gapSm: { marginTop: spacing.sm },
    skCard: {
      backgroundColor: c.surface,
      borderRadius: radii.card,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: CARD_PAD,
    },
    skRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.md,
    },
    skLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.divider },
    skMid: { flex: 1, marginHorizontal: spacing.md },
  });
