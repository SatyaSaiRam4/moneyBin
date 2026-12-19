import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type HostInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { StringKey } from '../i18n';
import { usePrefs } from '../state/PrefsContext';
import { radii, spacing, useStyles } from '../theme';
import type { Palette } from '../theme';
import { guideLines, type GuideSpec } from './guide';

/** How long a tip stays open by itself. */
export const TIP_AUTO_CLOSE_MS = 6000;
/** Visible size of the round "i" (the touch target is larger, see `HIT`). */
const SIZE = 32;
/** 32 + 2×8 = 48 dp touch target. */
const HIT = 8;
const EDGE = 12;
const MAX_W = 300;

export interface InfoTipProps {
  /** Translation keys of the 1–3 short lines to show (preferred). */
  tipKeys?: StringKey[];
  /** Or ready-made lines (already translated). */
  lines?: string[];
  /** What the tip is about, for TalkBack: "Left over" → "More about Left over". */
  about?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

interface Anchor {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A small round ⓘ. Tap (or long-press, or hover with a mouse) to see 1–3 short plain-English lines in a
 * bubble next to it. It closes when you tap anywhere else, or by itself after about 6 seconds.
 * The bubble floats above the page (a transparent overlay), so nothing on the screen moves.
 *
 * Use it beside any label: `<Text>Left over</Text><InfoTip tipKeys={['tip.leftOver']} />`.
 * (Screen's `guide` prop puts one next to the title.)
 */
function InfoTipImpl({
  tipKeys,
  lines,
  about,
  style,
  testID,
}: InfoTipProps) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const { width, height } = useWindowDimensions();
  const ref = useRef<HostInstance>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [open, setOpen] = useState(false);
  const [placed, setPlaced] = useState(false);

  const text = (lines ?? (tipKeys ?? []).map(k => t(k))).filter(Boolean);

  const clear = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };
  const close = useCallback(() => {
    clear();
    setOpen(false);
  }, []);
  const show = useCallback(() => {
    if (!text.length) {
      return;
    }
    // Open at once (the bubble stays invisible until we know where the icon is), then measure.
    setPlaced(false);
    setOpen(true);
    clear();
    timer.current = setTimeout(() => setOpen(false), TIP_AUTO_CLOSE_MS);
    const node = ref.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x, y, w, h) => {
        setAnchor({ x, y, w, h });
        setPlaced(true);
      });
    }
    // If the phone never answers, show the bubble in a safe default place.
    setTimeout(() => setPlaced(true), 150);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text.join('|')]);
  useEffect(() => clear, []);

  if (!text.length) {
    return null;
  }

  const bubbleW = Math.min(MAX_W, width - 2 * EDGE);
  const cx = anchor ? anchor.x + anchor.w / 2 : width / 2;
  const left = Math.max(EDGE, Math.min(cx - bubbleW / 2, width - EDGE - bubbleW));
  const below = !anchor || anchor.y < height * 0.6;
  const place: ViewStyle = anchor
    ? below
      ? { top: anchor.y + anchor.h + 8 }
      : { bottom: height - anchor.y + 8 }
    : { top: height * 0.3 };
  const arrowLeft = Math.max(14, Math.min(cx - left - 6, bubbleW - 26));

  const label = about
    ? t('tip.aboutLabel', { what: about })
    : t('tip.more');

  return (
    <>
      <Pressable
        ref={ref}
        onPress={show}
        onLongPress={show}
        onHoverIn={show}
        hitSlop={HIT}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={text.join(' ')}
        style={[styles.icon, style]}
        testID={testID ?? 'info-tip'}
      >
        <Text style={styles.iconText} allowFontScaling={false}>
          i
        </Text>
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={close}
        statusBarTranslucent
      >
        <Pressable
          style={styles.backdrop}
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel={t('tip.close')}
          testID="info-tip-backdrop"
        >
          <View
            style={[
              styles.bubble,
              place,
              { left, width: bubbleW, opacity: placed ? 1 : 0 },
            ]}
            accessibilityLiveRegion="polite"
            testID="info-tip-bubble"
          >
            {below ? (
              <View
                style={[styles.arrow, styles.arrowTop, { left: arrowLeft }]}
              />
            ) : (
              <View
                style={[styles.arrow, styles.arrowBottom, { left: arrowLeft }]}
              />
            )}
            {text.map((l, i) => (
              <Text
                key={i}
                style={[styles.line, i > 0 && styles.lineGap]}
                maxFontSizeMultiplier={1.4}
              >
                {l}
              </Text>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    icon: {
      width: SIZE,
      height: SIZE,
      borderRadius: SIZE / 2,
      borderWidth: 1.5,
      borderColor: c.accent,
      backgroundColor: c.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
      marginLeft: spacing.sm,
    },
    iconText: {
      color: c.accent,
      fontSize: 17,
      lineHeight: 20,
      fontWeight: '800',
      fontStyle: 'italic',
    },
    backdrop: { flex: 1, backgroundColor: 'transparent' },
    bubble: {
      position: 'absolute',
      backgroundColor: c.surface,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.accentLine,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      shadowColor: c.shadow,
      shadowOpacity: 0.18,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    line: { color: c.text, fontSize: 17, lineHeight: 24 },
    lineGap: { marginTop: spacing.sm },
    arrow: {
      position: 'absolute',
      width: 12,
      height: 12,
      backgroundColor: c.surface,
      borderColor: c.accentLine,
      transform: [{ rotate: '45deg' }],
    },
    arrowTop: { top: -7, borderLeftWidth: 1, borderTopWidth: 1 },
    arrowBottom: { bottom: -7, borderRightWidth: 1, borderBottomWidth: 1 },
  });

/** The ⓘ for a screen-level guide (see `guideLines`); used where `<Screen guide>` is not available. */
function GuideTipImpl({
  guide,
  about,
  style,
}: {
  guide: GuideSpec;
  about?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = usePrefs();
  return (
    <InfoTip
      lines={guideLines(guide, t)}
      about={about}
      style={style}
      testID={`guide-open-${guide.key}`}
    />
  );
}

/**
 * The ⓘ tooltip was removed from the product on the owner's request (19 Dec 2026): it draws nothing.
 * The call sites are being deleted screen by screen; until then they are harmless no-ops.
 */
export function InfoTip(_props: InfoTipProps): null {
  return null;
}

export function GuideTip(_props: Record<string, unknown>): null {
  return null;
}

// keep the old implementations referenced so the file still compiles; they are deleted with the call sites
void InfoTipImpl;
void GuideTipImpl;
