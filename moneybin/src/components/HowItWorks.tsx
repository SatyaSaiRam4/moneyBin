import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePrefs } from '../state/PrefsContext';
import { MIN_TOUCH, radii, spacing, type, useStyles } from '../theme';
import type { Palette } from '../theme';
import { BigActionButton } from './BigActionButton';
import { Sheet } from './Sheet';

export interface GuideStep {
  /** Picture-like emoji for the step ("📷"). */
  glyph: string;
  /** One short sentence. */
  text: string;
}

export interface GuideSpec {
  /** Stable id, remembered on the phone once seen ("home", "cart", "add"). */
  key: string;
  /** Sheet title; defaults to "How does this work?". */
  title?: string;
  /** Exactly 3 steps reads best. */
  steps: GuideStep[];
  /** Show the guide by itself the first time this screen is opened. */
  autoOpen?: boolean;
}

/**
 * Remembers which guides were seen (in prefs, so it survives restarts) and opens a guide
 * once on the first visit. Waits for prefs to load so a returning user never sees it flash.
 */
export function useGuide(key: string, autoOpen = false) {
  const { prefs, hydrated, update } = usePrefs();
  const seen = (prefs.seenGuides ?? []).includes(key);
  const [visible, setVisible] = useState(false);
  const autoDone = useRef(false);

  useEffect(() => {
    if (autoOpen && hydrated && !seen && !autoDone.current) {
      autoDone.current = true;
      setVisible(true);
    }
  }, [autoOpen, hydrated, seen]);

  const open = useCallback(() => setVisible(true), []);
  const close = useCallback(() => {
    setVisible(false);
    if (!seen) {
      update({ seenGuides: [...(prefs.seenGuides ?? []), key] });
    }
  }, [seen, update, prefs.seenGuides, key]);

  return { visible, open, close, seen };
}

/** "?  How does this work?" — a small, clearly labelled button (never just "?"). */
export function HelpButton({
  onPress,
  label,
  testID,
}: {
  onPress: () => void;
  label?: string;
  testID?: string;
}) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const text = label ?? t('simple.howItWorks');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityHint={t('simple.howItWorksHint')}
      style={({ pressed }) => [styles.help, pressed && styles.pressed]}
      testID={testID}
    >
      <View style={styles.q}>
        <Text style={styles.qText} allowFontScaling={false}>
          ?
        </Text>
      </View>
      <Text style={styles.helpText}>{text}</Text>
    </Pressable>
  );
}

/** Short picture-like guide: a number, a big emoji and one sentence per step. */
export function HowItWorksSheet({
  visible,
  onClose,
  title,
  steps,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  steps: GuideStep[];
}) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title ?? t('simple.howItWorks')}
      footer={
        <BigActionButton
          label={t('simple.gotIt')}
          glyph="👍"
          onPress={onClose}
          testID="guide-got-it"
        />
      }
    >
      {steps.map((s, i) => (
        <View
          key={i}
          style={styles.step}
          accessible
          accessibilityLabel={`${t('simple.stepN', { n: i + 1 })}. ${s.text}`}
        >
          <View style={styles.num}>
            <Text style={styles.numText}>{i + 1}</Text>
          </View>
          <Text style={styles.stepGlyph} allowFontScaling={false}>
            {s.glyph}
          </Text>
          <Text style={styles.stepText}>{s.text}</Text>
        </View>
      ))}
    </Sheet>
  );
}

/**
 * Help button + guide sheet in one. Drop it under a screen title:
 * `<HowItWorks guide={{ key: 'home', steps: [...], autoOpen: true }} />`
 * (or pass `guide` to `<Screen>` which does this for you).
 */
export function HowItWorks({ guide }: { guide: GuideSpec }) {
  const g = useGuide(guide.key, guide.autoOpen);
  return (
    <>
      <HelpButton onPress={g.open} testID={`guide-open-${guide.key}`} />
      <HowItWorksSheet
        visible={g.visible}
        onClose={g.close}
        title={guide.title}
        steps={guide.steps}
      />
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    help: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      minHeight: MIN_TOUCH - 8,
      paddingVertical: spacing.xs,
      paddingRight: spacing.lg,
      paddingLeft: spacing.xs,
      marginTop: spacing.sm,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.hairlineGold,
      backgroundColor: c.goldMuted,
    },
    pressed: { opacity: 0.75 },
    q: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.gold,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.sm,
    },
    qText: { color: c.onGold, fontSize: 20, fontWeight: '700' },
    helpText: { ...type.bodyStrong, color: c.text },
    step: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    num: {
      width: 32,
      height: 32,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.gold,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.md,
    },
    numText: { ...type.bodyStrong, color: c.gold },
    stepGlyph: { fontSize: 34, lineHeight: 42, marginRight: spacing.md },
    stepText: { ...type.lead, color: c.text, flex: 1 },
  });
