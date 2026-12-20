import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useT } from '../state/PrefsContext';
import { spacing, type, useStyles } from '../theme';
import type { IconName } from './Icon';
import type { Palette } from '../theme';
import { BigActionButton } from './BigActionButton';

/**
 * Top of every step in a step-by-step flow: "Step 2 of 5", a progress bar, one question as the
 * title and an optional plain hint underneath.
 */
export function StepHeader({
  step,
  total,
  title,
  subtitle,
}: {
  /** 1-based. */
  step: number;
  total: number;
  title: string;
  subtitle?: string;
}) {
  const styles = useStyles(makeStyles);
  const t = useT();
  const label = t('onb.step', { n: step, total });
  return (
    <View style={styles.wrap}>
      <Text style={styles.stepLabel} accessibilityLabel={label}>
        {label}
      </Text>
      <View
        style={styles.track}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: total, now: step }}
        importantForAccessibility="no-hide-descendants"
      >
        {Array.from({ length: total }).map((_, i) => (
          <View
            key={i}
            style={[styles.seg, i < step && styles.segOn, i > 0 && styles.gap]}
          />
        ))}
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

/**
 * Big Back / Next buttons side by side at the bottom of a step. Next is the main action (gold,
 * twice as wide); Back is clearly secondary. Both always have words.
 */
export function StepButtons({
  onBack,
  backLabel,
  onNext,
  nextLabel,
  nextGlyph,
  nextDisabled,
  nextLoading,
  nextTestID,
}: {
  onBack?: () => void;
  backLabel?: string;
  onNext?: () => void;
  nextLabel?: string;
  nextGlyph?: IconName;
  nextDisabled?: boolean;
  nextLoading?: boolean;
  nextTestID?: string;
}) {
  const styles = useStyles(makeStyles);
  const t = useT();
  return (
    <View style={styles.buttons}>
      {onBack ? (
        <BigActionButton
          label={backLabel ?? t('simple.goBack')}
          variant="secondary"
          onPress={onBack}
          style={onNext ? styles.back : styles.full}
        />
      ) : null}
      {onNext ? (
        <BigActionButton
          label={nextLabel ?? t('simple.next')}
          glyph={nextGlyph}
          onPress={onNext}
          disabled={nextDisabled}
          loading={nextLoading}
          testID={nextTestID}
          style={styles.next}
        />
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: { marginBottom: spacing.lg },
    stepLabel: { ...type.label, color: c.gold },
    track: { flexDirection: 'row', marginTop: spacing.sm },
    seg: { flex: 1, height: 6, borderRadius: 3, backgroundColor: c.surface3 },
    segOn: { backgroundColor: c.gold },
    gap: { marginLeft: 4 },
    title: { ...type.title, color: c.text, marginTop: spacing.lg },
    subtitle: { ...type.lead, color: c.textMuted, marginTop: spacing.xs },
    buttons: { flexDirection: 'row', marginTop: spacing.lg },
    back: { flex: 1, marginRight: spacing.sm, paddingHorizontal: spacing.md },
    full: { flex: 1 },
    next: { flex: 2 },
  });
