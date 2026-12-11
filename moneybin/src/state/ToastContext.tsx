import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH, radii, spacing, type, useStyles } from '../theme';
import type { Palette } from '../theme';

export interface ToastOptions {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Called when the toast closes without the action being pressed. */
  onTimeout?: () => void;
  tone?: 'default' | 'error';
  durationMs?: number;
}

interface ToastValue {
  show: (t: ToastOptions) => void;
}

const Ctx = createContext<ToastValue>({ show: () => undefined });

export function ToastProvider({
  children,
  bottomOffset = 110,
}: {
  children: React.ReactNode;
  bottomOffset?: number;
}) {
  const [toast, setToast] = useState<(ToastOptions & { key: number }) | null>(
    null,
  );
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = useRef<ToastOptions | null>(null);
  const styles = useStyles(makeStyles);

  /** Resolve the current toast's callbacks without touching the UI. */
  const settle = useCallback((actioned: boolean) => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const t = current.current;
    current.current = null;
    if (t) {
      if (actioned) {
        t.onAction?.();
      } else {
        t.onTimeout?.();
      }
    }
  }, []);

  const finish = useCallback(
    (actioned: boolean) => {
      settle(actioned);
      Animated.timing(anim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start(() => {
        // a newer toast may have been shown meanwhile
        if (!current.current) {
          setToast(null);
        }
      });
    },
    [anim, settle],
  );

  const show = useCallback(
    (t: ToastOptions) => {
      if (current.current) {
        settle(false);
      }
      current.current = t;
      setToast({ ...t, key: Date.now() });
      anim.setValue(0);
      Animated.timing(anim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
      timer.current = setTimeout(
        () => finish(false),
        t.durationMs ?? (t.actionLabel ? 5000 : 3000),
      );
    },
    [anim, finish, settle],
  );

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const value = useMemo(() => ({ show }), [show]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.wrap,
            {
              bottom: bottomOffset,
              opacity: anim,
              transform: [
                {
                  translateY: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [16, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <View
            style={[styles.toast, toast.tone === 'error' && styles.error]}
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
          >
            <Text style={styles.msg} numberOfLines={2}>
              {toast.message}
            </Text>
            {toast.actionLabel ? (
              <Pressable
                onPress={() => finish(true)}
                accessibilityRole="button"
                accessibilityLabel={toast.actionLabel}
                style={styles.action}
                hitSlop={8}
              >
                <Text style={styles.actionText}>{toast.actionLabel}</Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: { position: 'absolute', left: spacing.lg, right: spacing.lg },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.surface3,
      borderRadius: radii.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.hairlineGold,
      paddingLeft: spacing.lg,
      paddingRight: spacing.xs,
      minHeight: 52,
      shadowColor: c.shadow,
      shadowOpacity: 0.35,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 8,
    },
    error: { borderColor: c.moneyOut },
    msg: { ...type.small, color: c.text, flex: 1, paddingVertical: spacing.md },
    action: {
      minHeight: MIN_TOUCH,
      minWidth: MIN_TOUCH,
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
    },
    actionText: { ...type.label, color: c.gold },
  });
