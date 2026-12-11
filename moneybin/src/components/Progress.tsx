import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme';

interface BarProps {
  progress: number; // 0..1 (can exceed 1)
  color?: string;
  height?: number;
  /** 0..1 marker position (e.g. alert threshold). */
  marker?: number;
  accessibilityLabel?: string;
}

export function ProgressBar({
  progress,
  color,
  height = 6,
  marker,
  accessibilityLabel,
}: BarProps) {
  const { colors } = useTheme();
  const p = Math.max(0, Math.min(1, progress));
  const over = progress > 1;
  return (
    <View
      style={[
        styles.track,
        { height, borderRadius: height, backgroundColor: colors.surface3 },
      ]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
    >
      <View
        style={{
          width: `${p * 100}%`,
          height,
          borderRadius: height,
          backgroundColor: over ? colors.moneyOut : color ?? colors.gold,
        }}
      />
      {marker !== undefined ? (
        <View
          style={[
            styles.marker,
            {
              left: `${Math.min(1, marker) * 100}%`,
              height: height + 6,
              top: -3,
              backgroundColor: colors.text,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

interface RingProps {
  size: number;
  thickness?: number;
  progress: number;
  color?: string;
  trackColor?: string;
  children?: React.ReactNode;
  accessibilityLabel?: string;
}

/**
 * Circular progress using the two-half-circle rotation trick (Views only).
 * Each half is a clipped half-ring rotated around the centre.
 */
export function ProgressRing({
  size,
  thickness = 8,
  progress,
  color,
  trackColor,
  children,
  accessibilityLabel,
}: RingProps) {
  const { colors } = useTheme();
  const p = Math.max(0, Math.min(1, progress));
  const c = color ?? colors.gold;
  const half = size / 2;
  const ring = {
    width: size,
    height: size,
    borderRadius: half,
    borderWidth: thickness,
    borderColor: c,
  };
  const rightDeg = Math.min(p, 0.5) * 360; // 0..180
  const leftDeg = Math.max(0, p - 0.5) * 360; // 0..180

  return (
    <View
      style={{ width: size, height: size }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(p * 100) }}
    >
      <View
        style={[
          ring,
          styles.abs,
          { borderColor: trackColor ?? colors.surface3 },
        ]}
      />
      {/* right half: shows 0–50% */}
      <View
        style={[
          styles.abs,
          { left: half, width: half, height: size, overflow: 'hidden' },
        ]}
      >
        <View
          style={[
            styles.abs,
            {
              left: -half,
              width: size,
              height: size,
              transform: [{ rotate: `${rightDeg}deg` }],
            },
          ]}
        >
          <View
            style={[
              styles.abs,
              { left: 0, width: half, height: size, overflow: 'hidden' },
            ]}
          >
            <View style={[ring, rightDeg === 0 && styles.hidden]} />
          </View>
        </View>
      </View>
      {/* left half: shows 50–100% */}
      <View
        style={[
          styles.abs,
          { left: 0, width: half, height: size, overflow: 'hidden' },
        ]}
      >
        <View
          style={[
            styles.abs,
            {
              left: 0,
              width: size,
              height: size,
              transform: [{ rotate: `${leftDeg}deg` }],
            },
          ]}
        >
          <View
            style={[
              styles.abs,
              { left: half, width: half, height: size, overflow: 'hidden' },
            ]}
          >
            <View
              style={[
                ring,
                { marginLeft: -half },
                leftDeg === 0 && styles.hidden,
              ]}
            />
          </View>
        </View>
      </View>
      <View style={[styles.abs, styles.center, { width: size, height: size }]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: '100%', overflow: 'visible', justifyContent: 'center' },
  marker: { position: 'absolute', width: 2, borderRadius: 1, opacity: 0.6 },
  abs: { position: 'absolute', top: 0 },
  center: { left: 0, alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
});
