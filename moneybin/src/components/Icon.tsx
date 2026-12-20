import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { drawExtra, type ExtraIconName } from './iconExtra';

export type IconName =
  | 'home'
  | 'list'
  | 'people'
  | 'plan'
  | 'settings'
  | 'plus'
  | 'close'
  | 'chevronRight'
  | 'chevronLeft'
  | 'chevronDown'
  | 'search'
  | 'check'
  | 'arrowUp'
  | 'arrowDown'
  | 'alert'
  | 'filter'
  | 'dots'
  | 'swap'
  | 'inbox'
  | 'bell'
  | 'mic'
  | 'contact'
  | 'bank'
  | 'phone'
  | 'calendar'
  | 'receipt'
  | 'arrowIn'
  | 'arrowOut'
  | 'merge'
  | 'edit'
  | 'share'
  | ExtraIconName;

interface Props {
  name: IconName;
  size?: number;
  color?: string;
  style?: ViewStyle;
}

/**
 * Geometric icons drawn with Views only (no icon fonts, no SVG).
 * Purely decorative: callers provide accessibility labels on the touchable.
 */
export function Icon({ name, size = 22, color, style }: Props) {
  const { colors } = useTheme();
  const c = color ?? colors.text;
  const s = size;
  const sw = Math.max(1.5, Math.round((s / 12) * 10) / 10);
  const abs = (st: ViewStyle): ViewStyle => ({ position: 'absolute', ...st });
  const bar = (st: ViewStyle): ViewStyle =>
    abs({ backgroundColor: c, borderRadius: sw, ...st });

  let content: React.ReactNode = null;
  switch (name) {
    case 'home':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.56,
              height: s * 0.56,
              left: s * 0.22,
              top: s * 0.18,
              borderTopWidth: sw,
              borderLeftWidth: sw,
              borderColor: c,
              transform: [{ rotate: '45deg' }],
              borderTopLeftRadius: sw,
            })}
          />
          <View
            style={abs({
              width: s * 0.58,
              height: s * 0.4,
              left: s * 0.21,
              bottom: s * 0.1,
              borderLeftWidth: sw,
              borderRightWidth: sw,
              borderBottomWidth: sw,
              borderColor: c,
              borderBottomLeftRadius: sw * 1.5,
              borderBottomRightRadius: sw * 1.5,
            })}
          />
        </>
      );
      break;
    case 'list':
      content = [0.24, 0.48, 0.72].map((t, i) => (
        <React.Fragment key={t}>
          <View
            style={bar({
              width: sw * 1.4,
              height: sw * 1.4,
              left: s * 0.1,
              top: s * t - sw * 0.2,
            })}
          />
          <View
            style={bar({
              width: s * (i === 2 ? 0.45 : 0.6),
              height: sw,
              left: s * 0.3,
              top: s * t,
            })}
          />
        </React.Fragment>
      ));
      break;
    case 'people':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.38,
              height: s * 0.38,
              borderRadius: s,
              borderWidth: sw,
              borderColor: c,
              left: s * 0.31,
              top: s * 0.08,
            })}
          />
          <View
            style={abs({
              width: s * 0.72,
              height: s * 0.34,
              left: s * 0.14,
              bottom: s * 0.08,
              borderTopLeftRadius: s * 0.36,
              borderTopRightRadius: s * 0.36,
              borderTopWidth: sw,
              borderLeftWidth: sw,
              borderRightWidth: sw,
              borderColor: c,
            })}
          />
        </>
      );
      break;
    case 'plan':
      content = [0.4, 0.66, 0.86].map((h, i) => (
        <View
          key={h}
          style={bar({
            width: sw * 1.7,
            height: s * h,
            bottom: s * 0.07,
            left: s * (0.18 + i * 0.25),
          })}
        />
      ));
      break;
    case 'settings':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.78,
              height: s * 0.78,
              borderRadius: s,
              borderWidth: sw,
              borderColor: c,
              left: s * 0.11,
              top: s * 0.11,
            })}
          />
          <View
            style={abs({
              width: s * 0.26,
              height: s * 0.26,
              borderRadius: s,
              backgroundColor: c,
              left: s * 0.37,
              top: s * 0.37,
            })}
          />
        </>
      );
      break;
    case 'plus':
      content = (
        <>
          <View
            style={bar({
              width: s * 0.7,
              height: sw * 1.2,
              left: s * 0.15,
              top: s / 2 - sw * 0.6,
            })}
          />
          <View
            style={bar({
              height: s * 0.7,
              width: sw * 1.2,
              top: s * 0.15,
              left: s / 2 - sw * 0.6,
            })}
          />
        </>
      );
      break;
    case 'close':
      content = (
        <>
          <View
            style={bar({
              width: s * 0.72,
              height: sw,
              left: s * 0.14,
              top: s / 2 - sw / 2,
              transform: [{ rotate: '45deg' }],
            })}
          />
          <View
            style={bar({
              width: s * 0.72,
              height: sw,
              left: s * 0.14,
              top: s / 2 - sw / 2,
              transform: [{ rotate: '-45deg' }],
            })}
          />
        </>
      );
      break;
    case 'chevronRight':
    case 'chevronLeft':
    case 'chevronDown': {
      const rot =
        name === 'chevronRight'
          ? '45deg'
          : name === 'chevronLeft'
          ? '-135deg'
          : '135deg';
      const dx =
        name === 'chevronRight'
          ? -s * 0.08
          : name === 'chevronLeft'
          ? s * 0.08
          : 0;
      const dy = name === 'chevronDown' ? -s * 0.08 : 0;
      content = (
        <View
          style={abs({
            width: s * 0.42,
            height: s * 0.42,
            left: s * 0.29 + dx,
            top: s * 0.29 + dy,
            borderTopWidth: sw,
            borderRightWidth: sw,
            borderColor: c,
            transform: [{ rotate: rot }],
          })}
        />
      );
      break;
    }
    case 'search':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.58,
              height: s * 0.58,
              borderRadius: s,
              borderWidth: sw,
              borderColor: c,
              left: s * 0.1,
              top: s * 0.1,
            })}
          />
          <View
            style={bar({
              width: s * 0.3,
              height: sw * 1.2,
              left: s * 0.58,
              top: s * 0.74,
              transform: [{ rotate: '45deg' }],
            })}
          />
        </>
      );
      break;
    case 'check':
      content = (
        <View
          style={abs({
            width: s * 0.3,
            height: s * 0.58,
            left: s * 0.36,
            top: s * 0.1,
            borderBottomWidth: sw * 1.2,
            borderRightWidth: sw * 1.2,
            borderColor: c,
            transform: [{ rotate: '45deg' }],
          })}
        />
      );
      break;
    case 'arrowUp':
    case 'arrowDown': {
      const up = name === 'arrowUp';
      content = (
        <>
          <View
            style={bar({
              width: sw,
              height: s * 0.66,
              left: s / 2 - sw / 2,
              top: s * 0.17,
            })}
          />
          <View
            style={abs({
              width: s * 0.38,
              height: s * 0.38,
              left: s * 0.31,
              top: up ? s * 0.2 : s * 0.42,
              borderTopWidth: sw,
              borderLeftWidth: sw,
              borderColor: c,
              transform: [{ rotate: up ? '45deg' : '-135deg' }],
            })}
          />
        </>
      );
      break;
    }
    case 'alert':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.84,
              height: s * 0.84,
              borderRadius: s,
              borderWidth: sw,
              borderColor: c,
              left: s * 0.08,
              top: s * 0.08,
            })}
          />
          <View
            style={bar({
              width: sw * 1.1,
              height: s * 0.28,
              left: s / 2 - sw * 0.55,
              top: s * 0.26,
            })}
          />
          <View
            style={bar({
              width: sw * 1.3,
              height: sw * 1.3,
              left: s / 2 - sw * 0.65,
              top: s * 0.64,
            })}
          />
        </>
      );
      break;
    case 'filter':
      content = [0.72, 0.48, 0.24].map((w, i) => (
        <View
          key={w}
          style={bar({
            width: s * w,
            height: sw,
            left: (s - s * w) / 2,
            top: s * (0.26 + i * 0.22),
          })}
        />
      ));
      break;
    case 'dots':
      content = [0.2, 0.5, 0.8].map(x => (
        <View
          key={x}
          style={bar({
            width: sw * 2,
            height: sw * 2,
            borderRadius: sw * 2,
            left: s * x - sw,
            top: s / 2 - sw,
          })}
        />
      ));
      break;
    case 'swap':
      content = (
        <>
          <View
            style={bar({
              width: s * 0.66,
              height: sw,
              left: s * 0.17,
              top: s * 0.32,
            })}
          />
          <View
            style={bar({
              width: s * 0.66,
              height: sw,
              left: s * 0.17,
              top: s * 0.66,
            })}
          />
          <View
            style={abs({
              width: s * 0.22,
              height: s * 0.22,
              left: s * 0.6,
              top: s * 0.32 - s * 0.11 + sw / 2,
              borderTopWidth: sw,
              borderRightWidth: sw,
              borderColor: c,
              transform: [{ rotate: '45deg' }],
            })}
          />
          <View
            style={abs({
              width: s * 0.22,
              height: s * 0.22,
              left: s * 0.18,
              top: s * 0.66 - s * 0.11 + sw / 2,
              borderBottomWidth: sw,
              borderLeftWidth: sw,
              borderColor: c,
              transform: [{ rotate: '45deg' }],
            })}
          />
        </>
      );
      break;
    case 'bell':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.6,
              height: s * 0.6,
              left: s * 0.2,
              top: s * 0.1,
              borderTopLeftRadius: s * 0.3,
              borderTopRightRadius: s * 0.3,
              borderWidth: sw,
              borderBottomWidth: 0,
              borderColor: c,
            })}
          />
          <View
            style={bar({
              width: s * 0.78,
              height: sw,
              left: s * 0.11,
              top: s * 0.7,
            })}
          />
          <View
            style={bar({
              width: s * 0.2,
              height: s * 0.12,
              left: s * 0.4,
              top: s * 0.82,
              borderRadius: s * 0.1,
            })}
          />
        </>
      );
      break;
    case 'mic':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.32,
              height: s * 0.5,
              left: s * 0.34,
              top: s * 0.04,
              borderRadius: s * 0.16,
              borderWidth: sw,
              borderColor: c,
            })}
          />
          <View
            style={abs({
              width: s * 0.58,
              height: s * 0.3,
              left: s * 0.21,
              top: s * 0.36,
              borderBottomLeftRadius: s * 0.29,
              borderBottomRightRadius: s * 0.29,
              borderWidth: sw,
              borderTopWidth: 0,
              borderColor: c,
            })}
          />
          <View
            style={bar({
              width: sw,
              height: s * 0.16,
              left: s * 0.5 - sw / 2,
              top: s * 0.68,
            })}
          />
          <View
            style={bar({
              width: s * 0.34,
              height: sw,
              left: s * 0.33,
              top: s * 0.86,
            })}
          />
        </>
      );
      break;
    case 'arrowOut':
    case 'arrowIn': {
      const out = name === 'arrowOut';
      content = (
        <>
          <View
            style={bar({
              width: s * 0.78,
              height: sw,
              left: s * 0.11,
              top: s / 2 - sw / 2,
              transform: [{ rotate: '-45deg' }],
            })}
          />
          <View
            style={bar({
              width: s * 0.4,
              height: sw,
              left: out ? s * 0.5 : s * 0.1,
              top: out ? s * 0.12 : s * 0.88 - sw,
            })}
          />
          <View
            style={bar({
              width: sw,
              height: s * 0.4,
              left: out ? s * 0.9 - sw : s * 0.1,
              top: out ? s * 0.12 : s * 0.5,
            })}
          />
        </>
      );
      break;
    }
    case 'contact':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.84,
              height: s * 0.68,
              left: s * 0.08,
              top: s * 0.16,
              borderWidth: sw,
              borderColor: c,
              borderRadius: s * 0.1,
            })}
          />
          <View
            style={abs({
              width: s * 0.2,
              height: s * 0.2,
              left: s * 0.2,
              top: s * 0.3,
              borderRadius: s,
              borderWidth: sw,
              borderColor: c,
            })}
          />
          <View
            style={bar({
              width: s * 0.2,
              height: sw,
              left: s * 0.54,
              top: s * 0.38,
            })}
          />
          <View
            style={bar({
              width: s * 0.2,
              height: sw,
              left: s * 0.54,
              top: s * 0.54,
            })}
          />
        </>
      );
      break;
    case 'bank':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.5,
              height: s * 0.5,
              left: s * 0.25,
              top: s * 0.1,
              borderTopWidth: sw,
              borderLeftWidth: sw,
              borderColor: c,
              transform: [{ rotate: '45deg' }],
            })}
          />
          {[0.22, 0.46, 0.7].map(x => (
            <View
              key={x}
              style={bar({
                width: sw * 1.4,
                height: s * 0.34,
                left: s * x,
                top: s * 0.42,
              })}
            />
          ))}
          <View
            style={bar({
              width: s * 0.8,
              height: sw,
              left: s * 0.1,
              top: s * 0.82,
            })}
          />
        </>
      );
      break;
    case 'phone':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.5,
              height: s * 0.84,
              left: s * 0.25,
              top: s * 0.08,
              borderWidth: sw,
              borderColor: c,
              borderRadius: s * 0.12,
            })}
          />
          <View
            style={bar({
              width: s * 0.16,
              height: sw,
              left: s * 0.42,
              top: s * 0.76,
            })}
          />
        </>
      );
      break;
    case 'calendar':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.8,
              height: s * 0.72,
              left: s * 0.1,
              top: s * 0.18,
              borderWidth: sw,
              borderColor: c,
              borderRadius: s * 0.1,
            })}
          />
          <View
            style={bar({
              width: s * 0.8,
              height: sw,
              left: s * 0.1,
              top: s * 0.36,
            })}
          />
          <View
            style={bar({
              width: sw,
              height: s * 0.2,
              left: s * 0.3,
              top: s * 0.08,
            })}
          />
          <View
            style={bar({
              width: sw,
              height: s * 0.2,
              left: s * 0.7 - sw,
              top: s * 0.08,
            })}
          />
        </>
      );
      break;
    case 'receipt':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.6,
              height: s * 0.84,
              left: s * 0.2,
              top: s * 0.08,
              borderWidth: sw,
              borderColor: c,
              borderRadius: s * 0.08,
            })}
          />
          {[0.28, 0.44, 0.6].map(y => (
            <View
              key={y}
              style={bar({
                width: s * 0.3,
                height: sw,
                left: s * 0.35,
                top: s * y,
              })}
            />
          ))}
        </>
      );
      break;
    case 'merge':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.54,
              height: s * 0.54,
              left: s * 0.06,
              top: s * 0.23,
              borderRadius: s,
              borderWidth: sw,
              borderColor: c,
            })}
          />
          <View
            style={abs({
              width: s * 0.54,
              height: s * 0.54,
              left: s * 0.4,
              top: s * 0.23,
              borderRadius: s,
              borderWidth: sw,
              borderColor: c,
            })}
          />
        </>
      );
      break;
    case 'edit':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.26,
              height: s * 0.8,
              left: s * 0.37,
              top: s * 0.1,
              borderWidth: sw,
              borderColor: c,
              borderRadius: sw,
              transform: [{ rotate: '45deg' }],
            })}
          />
          <View
            style={bar({
              width: s * 0.3,
              height: sw,
              left: s * 0.1,
              top: s * 0.88 - sw,
            })}
          />
        </>
      );
      break;
    case 'share':
      content = (
        <>
          <View
            style={bar({
              width: sw,
              height: s * 0.56,
              left: s / 2 - sw / 2,
              top: s * 0.1,
            })}
          />
          <View
            style={abs({
              width: s * 0.3,
              height: s * 0.3,
              left: s * 0.35,
              top: s * 0.1,
              borderTopWidth: sw,
              borderLeftWidth: sw,
              borderColor: c,
              transform: [{ rotate: '45deg' }],
            })}
          />
          <View
            style={abs({
              width: s * 0.7,
              height: s * 0.36,
              left: s * 0.15,
              top: s * 0.52,
              borderWidth: sw,
              borderTopWidth: 0,
              borderColor: c,
              borderBottomLeftRadius: s * 0.1,
              borderBottomRightRadius: s * 0.1,
            })}
          />
        </>
      );
      break;
    case 'inbox':
      content = (
        <>
          <View
            style={abs({
              width: s * 0.8,
              height: s * 0.6,
              left: s * 0.1,
              top: s * 0.24,
              borderWidth: sw,
              borderColor: c,
              borderRadius: sw * 2,
            })}
          />
          <View
            style={bar({
              width: s * 0.3,
              height: sw,
              left: s * 0.35,
              top: s * 0.52,
            })}
          />
        </>
      );
      break;
    default:
      content = drawExtra(name as ExtraIconName, s, sw, c);
  }

  return (
    <View
      style={[styles.box, { width: s, height: s }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {content}
    </View>
  );
}

const styles = StyleSheet.create({ box: { position: 'relative' } });
