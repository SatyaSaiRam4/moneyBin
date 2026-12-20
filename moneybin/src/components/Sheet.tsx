import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { useT } from '../state/PrefsContext';
import { Icon } from './Icon';

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Fill most of the screen (lists, pickers). */
  tall?: boolean;
  scroll?: boolean;
}

/** Bottom sheet built on RN Modal (Android back closes it via onRequestClose). */
export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  tall,
  scroll = true,
}: Props) {
  const styles = useStyles(makeStyles);
  const t = useT();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const anim = useRef(new Animated.Value(0)).current;
  // While the keyboard is open the sheet moves to the TOP of the screen, so what you type is always visible.
  const [kbTop, setKbTop] = useState<number | null>(null);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', e =>
      setKbTop(
        e.endCoordinates.screenY ||
          Dimensions.get('screen').height - e.endCoordinates.height,
      ),
    );
    const hide = Keyboard.addListener('keyboardDidHide', () => setKbTop(null));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const topPad = insets.top + spacing.sm;
  const atTop = kbTop !== null;

  useEffect(() => {
    if (visible) {
      anim.setValue(0);
      Animated.spring(anim, {
        toValue: 1,
        useNativeDriver: true,
        damping: 22,
        stiffness: 220,
        mass: 0.9,
      }).start();
    }
  }, [visible, anim]);

  const Body = scroll ? ScrollView : View;
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.flex}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
        />
        <Animated.View
          style={[
            styles.sheet,
            tall && styles.tall,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) },
            atTop && {
              top: topPad,
              bottom: undefined,
              height: tall
                ? Math.max(220, (kbTop as number) - topPad - spacing.sm)
                : undefined,
              maxHeight: Math.max(220, (kbTop as number) - topPad - spacing.sm),
              borderRadius: 28,
              paddingBottom: spacing.md,
            },
            {
              transform: [
                {
                  translateY: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [400, 0],
                  }),
                },
              ],
            },
          ]}
          accessibilityViewIsModal
        >
          <View style={styles.grabber} />
          {title ? (
            <View style={styles.header}>
              <View style={styles.flex}>
                <Text style={styles.title} accessibilityRole="header">
                  {title}
                </Text>
                {subtitle ? (
                  <Text style={styles.subtitle}>{subtitle}</Text>
                ) : null}
              </View>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                style={({ pressed }) => [
                  styles.close,
                  pressed && styles.pressed,
                ]}
                testID="sheet-close"
              >
                <Icon name="close" size={14} color={colors.text} />
              </Pressable>
            </View>
          ) : null}
          <Body
            style={tall ? styles.flex : undefined}
            contentContainerStyle={scroll ? styles.content : undefined}
            keyboardShouldPersistTaps="handled"
          >
            {scroll ? (
              children
            ) : (
              <View style={[styles.content, styles.flex]}>{children}</View>
            )}
          </Body>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    backdrop: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: c.overlay,
    },
    sheet: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      maxHeight: '88%',
      backgroundColor: c.surface,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      shadowColor: c.shadow,
      shadowOpacity: 0.12,
      shadowRadius: 16,
      elevation: 12,
    },
    tall: { height: '88%' },
    grabber: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: c.borderStrong,
      marginTop: spacing.sm,
      marginBottom: spacing.xs,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.xxl,
      paddingTop: spacing.sm,
      paddingBottom: spacing.md,
    },
    title: { ...type.heading, color: c.text },
    subtitle: { ...type.body, color: c.textMuted, marginTop: 2 },
    close: {
      flexDirection: 'row',
      width: 40,
      height: 40,
      marginLeft: spacing.sm,
      borderRadius: 20,
      backgroundColor: c.surface2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: { opacity: 0.7 },
    content: { paddingHorizontal: spacing.xxl, paddingBottom: spacing.lg },
    footer: { paddingHorizontal: spacing.xxl, paddingTop: spacing.sm },
  });

/** v4 name for the bottom sheet (the only other place besides the FAB that has a shadow). */
export const BottomSheet = Sheet;
