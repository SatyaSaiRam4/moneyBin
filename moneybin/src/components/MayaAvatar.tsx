/**
 * Maya's face. ONE file on purpose: today a calm animated orb in the brand colour; later an animated
 * character replaces this file only (same props), and the Maya screen, the Maya tab and the chat
 * bubbles all pick it up.
 *
 *   idle      still, soft glow
 *   listening a ring that grows and fades (she is hearing you)
 *   thinking  three dots in the orb
 *   speaking  the orb breathes with her voice
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';

export type MayaAvatarState = 'idle' | 'listening' | 'thinking' | 'speaking';

const ANIMATE = !(globalThis as { process?: { env?: Record<string, string | undefined> } })
  .process?.env?.JEST_WORKER_ID;

export function MayaAvatar({
  state = 'idle',
  size = 44,
}: {
  state?: MayaAvatarState;
  size?: number;
}) {
  const { colors } = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;
  const dots = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!ANIMATE) {
      return;
    }
    pulse.setValue(0);
    dots.setValue(0);
    let loop: Animated.CompositeAnimation | null = null;
    if (state === 'listening' || state === 'speaking') {
      loop = Animated.loop(
        Animated.timing(pulse, {
          toValue: 1,
          duration: state === 'listening' ? 1400 : 900,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      );
    } else if (state === 'thinking') {
      loop = Animated.loop(
        Animated.timing(dots, {
          toValue: 1,
          duration: 1000,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      );
    }
    loop?.start();
    return () => loop?.stop();
  }, [state, pulse, dots]);

  const core = size * 0.72;
  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });
  const breathe = pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.08, 1] });
  const dotOpacity = (i: number) =>
    dots.interpolate({
      inputRange: [0, i / 3, i / 3 + 0.17, Math.min(i / 3 + 0.34, 1), 1],
      outputRange: [0.35, 0.35, 1, 0.35, 0.35],
    });

  return (
    <View
      style={[styles.wrap, { width: size, height: size }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`maya-avatar-${state}`}
    >
      {state === 'listening' ? (
        <Animated.View
          style={[
            styles.abs,
            {
              width: core,
              height: core,
              borderRadius: core / 2,
              backgroundColor: colors.accent,
              opacity: ringOpacity,
              transform: [{ scale: ringScale }],
            },
          ]}
        />
      ) : null}
      <Animated.View
        style={[
          styles.core,
          {
            width: core,
            height: core,
            borderRadius: core / 2,
            backgroundColor: colors.accent,
            shadowColor: colors.accent,
            transform: [{ scale: state === 'speaking' ? breathe : 1 }],
          },
        ]}
      >
        {state === 'thinking' ? (
          <View style={styles.dots}>
            {[0, 1, 2].map(i => (
              <Animated.View
                key={i}
                style={[
                  styles.dot,
                  {
                    width: Math.max(4, size * 0.1),
                    height: Math.max(4, size * 0.1),
                    borderRadius: size * 0.05,
                    backgroundColor: colors.onAccent,
                    opacity: ANIMATE ? dotOpacity(i) : 1,
                  },
                ]}
              />
            ))}
          </View>
        ) : (
          <View
            style={{
              width: core * 0.34,
              height: core * 0.34,
              borderRadius: core * 0.17,
              backgroundColor: colors.onAccent,
              opacity: 0.9,
            }}
          />
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  core: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  dots: { flexDirection: 'row', gap: 3 },
  dot: {},
});
