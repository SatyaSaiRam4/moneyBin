import React, { useEffect, useRef } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MIN_TOUCH, radii, spacing, type, useStyles, useTheme } from '../theme';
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
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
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
                style={({ pressed }) => [styles.close, pressed && styles.pressed]}
                testID="sheet-close"
              >
                <Icon name="close" size={14} color={colors.text} />
                <Text style={styles.closeText}>{t('common.close')}</Text>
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
      </KeyboardAvoidingView>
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
      borderTopLeftRadius: radii.xl,
      borderTopRightRadius: radii.xl,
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
      minHeight: MIN_TOUCH - 8,
      paddingHorizontal: spacing.md,
      marginLeft: spacing.sm,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeText: { ...type.small, fontWeight: '600', color: c.text, marginLeft: spacing.xs },
    pressed: { opacity: 0.7 },
    content: { paddingHorizontal: spacing.xxl, paddingBottom: spacing.lg },
    footer: { paddingHorizontal: spacing.xxl, paddingTop: spacing.sm },
  });
