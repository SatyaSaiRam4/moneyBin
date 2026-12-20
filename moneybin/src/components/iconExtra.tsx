import React from 'react';
import { Text, View, type ViewStyle } from 'react-native';

/** Extra drawn glyphs for `Icon` (Views only: no icon font, no SVG). Fractions of the box `s`. */
export const EXTRA_ICON_NAMES = [
  'minus', 'lock', 'unlock', 'eye', 'eyeOff', 'shield', 'key', 'language', 'palette', 'help',
  'info', 'send', 'camera', 'image', 'trash', 'download', 'upload', 'refresh', 'wallet', 'goal',
  'repeat', 'voice', 'sparkle', 'group', 'clock', 'tag', 'link', 'mail', 'cash', 'store',
  'scissors', 'undo', 'pause', 'play', 'stop', 'calculator', 'speaker', 'folder', 'health',
  'flag', 'logout', 'bolt', 'moon', 'sun', 'checkCircle', 'chat', 'backspace', 'user', 'file',
  'note', 'chart', 'google', 'checkbox', 'checkboxOn', 'copy',
] as const;
export type ExtraIconName = (typeof EXTRA_ICON_NAMES)[number];

export function drawExtra(name: ExtraIconName, s: number, sw: number, c: string): React.ReactNode {
  const abs = (st: ViewStyle): ViewStyle => ({ position: 'absolute', ...st });
  const bar = (st: ViewStyle): ViewStyle =>
    abs({ backgroundColor: c, borderRadius: sw, ...st });
  const ring = (l: number, t: number, w: number, h: number, r?: number, extra?: ViewStyle) => (
    <View
      style={abs({
        left: s * l,
        top: s * t,
        width: s * w,
        height: s * h,
        borderWidth: sw,
        borderColor: c,
        borderRadius: r === undefined ? s * 0.08 : r * s,
        ...extra,
      })}
    />
  );
  const circle = (l: number, t: number, d: number) => ring(l, t, d, d, 1);
  const dot = (l: number, t: number, d: number) => (
    <View
      style={abs({
        left: s * l,
        top: s * t,
        width: s * d,
        height: s * d,
        borderRadius: s,
        backgroundColor: c,
      })}
    />
  );
  const h = (l: number, t: number, w: number, extra?: ViewStyle) => (
    <View style={bar({ left: s * l, top: s * t, width: s * w, height: sw, ...extra })} />
  );
  const v = (l: number, t: number, hh: number, extra?: ViewStyle) => (
    <View style={bar({ left: s * l, top: s * t, width: sw, height: s * hh, ...extra })} />
  );
  const letter = (ch: string) => (
    <View style={abs({ left: 0, top: 0, width: s, height: s, alignItems: 'center', justifyContent: 'center' })}>
      <Text
        allowFontScaling={false}
        style={{ color: c, fontSize: s * 0.5, lineHeight: s * 0.62, fontWeight: '700', includeFontPadding: false }}
      >
        {ch}
      </Text>
    </View>
  );
  const head = (l: number, t: number, w: number, rot: string, extra?: ViewStyle) => (
    <View
      style={abs({
        left: s * l,
        top: s * t,
        width: s * w,
        height: s * w,
        borderTopWidth: sw,
        borderRightWidth: sw,
        borderColor: c,
        transform: [{ rotate: rot }],
        ...extra,
      })}
    />
  );
  const person = (l: number, scale: number) => (
    <>
      {ring(l + 0.17 * scale, 0.1, 0.3 * scale, 0.3 * scale, 1)}
      <View
        style={abs({
          left: s * l,
          bottom: s * 0.1,
          width: s * 0.64 * scale,
          height: s * 0.3,
          borderTopLeftRadius: s * 0.3,
          borderTopRightRadius: s * 0.3,
          borderTopWidth: sw,
          borderLeftWidth: sw,
          borderRightWidth: sw,
          borderColor: c,
        })}
      />
    </>
  );
  switch (name) {
    case 'minus':
      return h(0.15, 0.5 - sw / s / 2, 0.7);
    case 'lock':
    case 'unlock':
      return (
        <>
          {ring(0.2, 0.44, 0.6, 0.44, 0.1)}
          <View
            style={abs({
              left: s * 0.3,
              top: s * (name === 'lock' ? 0.12 : 0.06),
              width: s * 0.4,
              height: s * 0.4,
              borderTopLeftRadius: s * 0.2,
              borderTopRightRadius: s * 0.2,
              borderTopWidth: sw,
              borderLeftWidth: sw,
              borderRightWidth: name === 'lock' ? sw : 0,
              borderColor: c,
            })}
          />
          {dot(0.45, 0.62, 0.1)}
        </>
      );
    case 'eye':
    case 'eyeOff':
      return (
        <>
          <View
            style={abs({
              left: s * 0.2,
              top: s * 0.2,
              width: s * 0.6,
              height: s * 0.6,
              borderWidth: sw,
              borderColor: c,
              borderTopLeftRadius: s * 0.6,
              borderBottomRightRadius: s * 0.6,
              transform: [{ rotate: '45deg' }, { scaleX: 1.25 }, { scaleY: 0.8 }],
            })}
          />
          {dot(0.38, 0.38, 0.24)}
          {name === 'eyeOff'
            ? h(0.1, 0.5 - sw / s / 2, 0.8, { transform: [{ rotate: '-40deg' }] })
            : null}
        </>
      );
    case 'shield':
      return (
        <>
          <View
            style={abs({
              left: s * 0.2,
              top: s * 0.1,
              width: s * 0.6,
              height: s * 0.78,
              borderWidth: sw,
              borderColor: c,
              borderTopLeftRadius: s * 0.1,
              borderTopRightRadius: s * 0.1,
              borderBottomLeftRadius: s * 0.3,
              borderBottomRightRadius: s * 0.3,
            })}
          />
          <View
            style={abs({
              left: s * 0.36,
              top: s * 0.34,
              width: s * 0.14,
              height: s * 0.26,
              borderBottomWidth: sw,
              borderRightWidth: sw,
              borderColor: c,
              transform: [{ rotate: '45deg' }],
            })}
          />
        </>
      );
    case 'key':
      return (
        <>
          {circle(0.08, 0.3, 0.38)}
          {h(0.44, 0.49 - sw / s / 2, 0.46)}
          {v(0.74, 0.5, 0.18)}
          {v(0.86, 0.5, 0.14)}
        </>
      );
    case 'language':
      return (
        <>
          {circle(0.1, 0.1, 0.8)}
          {ring(0.3, 0.1, 0.4, 0.8, 1)}
          {h(0.1, 0.5 - sw / s / 2, 0.8)}
        </>
      );
    case 'palette':
      return (
        <>
          {circle(0.08, 0.1, 0.84)}
          {dot(0.3, 0.3, 0.12)}
          {dot(0.56, 0.3, 0.12)}
          {dot(0.34, 0.56, 0.12)}
        </>
      );
    case 'help':
      return (
        <>
          {circle(0.08, 0.08, 0.84)}
          {letter('?')}
        </>
      );
    case 'info':
      return (
        <>
          {circle(0.08, 0.08, 0.84)}
          {letter('i')}
        </>
      );
    case 'google':
      return letter('G');
    case 'send':
      return (
        <>
          {h(0.14, 0.5 - sw / s / 2, 0.7)}
          {head(0.42, 0.29, 0.42, '45deg')}
        </>
      );
    case 'camera':
      return (
        <>
          {ring(0.08, 0.26, 0.84, 0.6, 0.1)}
          {circle(0.34, 0.4, 0.32)}
          {h(0.3, 0.16, 0.4)}
        </>
      );
    case 'image':
      return (
        <>
          {ring(0.1, 0.16, 0.8, 0.68, 0.1)}
          {dot(0.26, 0.3, 0.14)}
          {head(0.38, 0.56, 0.22, '-45deg', { borderRightWidth: sw })}
        </>
      );
    case 'trash':
      return (
        <>
          {h(0.14, 0.24, 0.72)}
          {ring(0.38, 0.1, 0.24, 0.14, 0.04, { borderBottomWidth: 0 })}
          <View
            style={abs({
              left: s * 0.24,
              top: s * 0.3,
              width: s * 0.52,
              height: s * 0.58,
              borderWidth: sw,
              borderTopWidth: 0,
              borderColor: c,
              borderBottomLeftRadius: s * 0.1,
              borderBottomRightRadius: s * 0.1,
            })}
          />
          {v(0.42, 0.42, 0.32)}
          {v(0.56, 0.42, 0.32)}
        </>
      );
    case 'download':
    case 'upload': {
      const up = name === 'upload';
      return (
        <>
          {v(0.5 - sw / s / 2, 0.14, 0.52)}
          {head(0.31, up ? 0.14 : 0.36, 0.38, up ? '-45deg' : '135deg')}
          {h(0.2, 0.84, 0.6)}
        </>
      );
    }
    case 'refresh':
      return (
        <>
          {ring(0.14, 0.14, 0.72, 0.72, 1, { borderTopColor: 'transparent' })}
          {head(0.5, 0.06, 0.24, '0deg')}
        </>
      );
    case 'repeat':
      return (
        <>
          {h(0.12, 0.32, 0.66)}
          {head(0.58, 0.2, 0.26, '45deg')}
          {h(0.22, 0.68, 0.66)}
          {head(0.18, 0.56, 0.26, '-135deg')}
        </>
      );
    case 'wallet':
      return (
        <>
          {ring(0.08, 0.22, 0.84, 0.6, 0.1)}
          {h(0.08, 0.36, 0.84)}
          {dot(0.68, 0.52, 0.1)}
        </>
      );
    case 'goal':
      return (
        <>
          {circle(0.08, 0.08, 0.84)}
          {circle(0.28, 0.28, 0.44)}
          {dot(0.44, 0.44, 0.12)}
        </>
      );
    case 'voice':
      return (
        <>
          {[0.3, 0.5, 0.8, 0.5, 0.3].map((hh, i) => (
            <View
              key={i}
              style={bar({
                width: sw * 1.4,
                height: s * hh,
                left: s * (0.12 + i * 0.17),
                top: s * ((1 - hh) / 2),
              })}
            />
          ))}
        </>
      );
    case 'sparkle':
      return (
        <>
          {v(0.42, 0.08, 0.6)}
          {h(0.12, 0.38, 0.6)}
          {v(0.78, 0.1, 0.24)}
          {h(0.66, 0.22, 0.24)}
        </>
      );
    case 'user':
      return person(0.18, 1);
    case 'group':
      return (
        <>
          {person(0.04, 0.8)}
          {person(0.42, 0.8)}
        </>
      );
    case 'clock':
      return (
        <>
          {circle(0.08, 0.08, 0.84)}
          {v(0.5 - sw / s / 2, 0.24, 0.28)}
          {h(0.5, 0.5 - sw / s / 2, 0.22)}
        </>
      );
    case 'tag':
      return (
        <>
          {ring(0.18, 0.18, 0.5, 0.5, 0.08, { transform: [{ rotate: '45deg' }] })}
          {dot(0.4, 0.4, 0.1)}
        </>
      );
    case 'link':
      return (
        <>
          {ring(0.06, 0.38, 0.5, 0.24, 0.12, { transform: [{ rotate: '-45deg' }] })}
          {ring(0.44, 0.38, 0.5, 0.24, 0.12, { transform: [{ rotate: '-45deg' }] })}
        </>
      );
    case 'mail':
      return (
        <>
          {ring(0.08, 0.22, 0.84, 0.56, 0.08)}
          <View
            style={abs({
              left: s * 0.34,
              top: s * 0.26,
              width: s * 0.32,
              height: s * 0.32,
              borderRightWidth: sw,
              borderBottomWidth: sw,
              borderColor: c,
              transform: [{ rotate: '45deg' }],
            })}
          />
        </>
      );
    case 'cash':
      return (
        <>
          {ring(0.06, 0.26, 0.88, 0.48, 0.08)}
          {circle(0.38, 0.38, 0.24)}
        </>
      );
    case 'store':
      return (
        <>
          {ring(0.1, 0.16, 0.8, 0.22, 0.06)}
          {ring(0.16, 0.38, 0.68, 0.46, 0.04, { borderTopWidth: 0 })}
          {ring(0.42, 0.56, 0.16, 0.28, 0.02)}
        </>
      );
    case 'scissors':
      return (
        <>
          {circle(0.1, 0.1, 0.26)}
          {circle(0.1, 0.64, 0.26)}
          {h(0.2, 0.5 - sw / s / 2, 0.7, { transform: [{ rotate: '28deg' }] })}
          {h(0.2, 0.5 - sw / s / 2, 0.7, { transform: [{ rotate: '-28deg' }] })}
        </>
      );
    case 'undo':
      return (
        <>
          {head(0.08, 0.3, 0.3, '-135deg')}
          <View
            style={abs({
              left: s * 0.2,
              top: s * 0.36,
              width: s * 0.66,
              height: s * 0.4,
              borderTopWidth: sw,
              borderRightWidth: sw,
              borderBottomWidth: sw,
              borderColor: c,
              borderTopRightRadius: s * 0.2,
              borderBottomRightRadius: s * 0.2,
            })}
          />
        </>
      );
    case 'pause':
      return (
        <>
          {v(0.3, 0.2, 0.6, { width: sw * 1.6 })}
          {v(0.58, 0.2, 0.6, { width: sw * 1.6 })}
        </>
      );
    case 'play':
      return (
        <View
          style={abs({
            left: s * 0.32,
            top: s * 0.2,
            width: 0,
            height: 0,
            borderTopWidth: s * 0.3,
            borderBottomWidth: s * 0.3,
            borderLeftWidth: s * 0.48,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
            borderLeftColor: c,
          })}
        />
      );
    case 'stop':
      return (
        <View
          style={abs({
            left: s * 0.24,
            top: s * 0.24,
            width: s * 0.52,
            height: s * 0.52,
            borderRadius: s * 0.08,
            backgroundColor: c,
          })}
        />
      );
    case 'calculator':
      return (
        <>
          {ring(0.2, 0.08, 0.6, 0.84, 0.08)}
          {h(0.3, 0.2, 0.4, { height: sw * 1.6 })}
          {[0.34, 0.5, 0.66].map(x => dot(x, 0.5, 0.1))}
          {[0.34, 0.5, 0.66].map(x => dot(x, 0.68, 0.1))}
        </>
      );
    case 'speaker':
      return (
        <>
          {ring(0.1, 0.38, 0.2, 0.24, 0.02)}
          <View
            style={abs({
              left: s * 0.18,
              top: s * 0.26,
              width: 0,
              height: 0,
              borderTopWidth: s * 0.24,
              borderBottomWidth: s * 0.24,
              borderRightWidth: s * 0.3,
              borderTopColor: 'transparent',
              borderBottomColor: 'transparent',
              borderRightColor: c,
            })}
          />
          {ring(0.5, 0.3, 0.32, 0.4, 1, { borderLeftWidth: 0, borderTopLeftRadius: 0, borderBottomLeftRadius: 0 })}
        </>
      );
    case 'folder':
      return (
        <>
          {ring(0.08, 0.28, 0.84, 0.56, 0.08)}
          {ring(0.08, 0.16, 0.36, 0.14, 0.04, { borderBottomWidth: 0 })}
        </>
      );
    case 'health':
      return (
        <>
          {circle(0.08, 0.08, 0.84)}
          {h(0.3, 0.5 - sw / s / 2, 0.4)}
          {v(0.5 - sw / s / 2, 0.3, 0.4)}
        </>
      );
    case 'flag':
      return (
        <>
          {v(0.24, 0.1, 0.8)}
          {ring(0.24, 0.12, 0.54, 0.34, 0.04, { borderLeftWidth: 0 })}
        </>
      );
    case 'logout':
      return (
        <>
          {ring(0.12, 0.14, 0.4, 0.72, 0.06, { borderRightWidth: 0 })}
          {h(0.36, 0.5 - sw / s / 2, 0.5)}
          {head(0.5, 0.34, 0.32, '45deg')}
        </>
      );
    case 'bolt':
      return (
        <>
          {h(0.3, 0.3, 0.5, { transform: [{ rotate: '-60deg' }] })}
          {h(0.22, 0.62, 0.5, { transform: [{ rotate: '-60deg' }] })}
          {h(0.34, 0.46, 0.3)}
        </>
      );
    case 'moon':
      return (
        <View
          style={abs({
            left: s * 0.14,
            top: s * 0.14,
            width: s * 0.72,
            height: s * 0.72,
            borderRadius: s,
            borderWidth: sw * 1.6,
            borderColor: c,
            borderRightColor: 'transparent',
            borderTopColor: 'transparent',
            transform: [{ rotate: '45deg' }],
          })}
        />
      );
    case 'sun':
      return (
        <>
          {circle(0.3, 0.3, 0.4)}
          {[0, 45, 90, 135].map(a => (
            <View
              key={a}
              style={bar({
                left: s * 0.5 - sw / 2,
                top: s * 0.04,
                width: sw,
                height: s * 0.92,
                transform: [{ rotate: `${a}deg` }],
              })}
            />
          ))}
          <View
            style={abs({
              left: s * 0.26,
              top: s * 0.26,
              width: s * 0.48,
              height: s * 0.48,
              borderRadius: s,
              backgroundColor: 'transparent',
            })}
          />
        </>
      );
    case 'checkCircle':
      return (
        <>
          {circle(0.08, 0.08, 0.84)}
          <View
            style={abs({
              left: s * 0.4,
              top: s * 0.28,
              width: s * 0.2,
              height: s * 0.38,
              borderBottomWidth: sw * 1.2,
              borderRightWidth: sw * 1.2,
              borderColor: c,
              transform: [{ rotate: '45deg' }],
            })}
          />
        </>
      );
    case 'checkbox':
    case 'checkboxOn':
      return (
        <>
          {ring(0.14, 0.14, 0.72, 0.72, 0.12)}
          {name === 'checkboxOn' ? (
            <View
              style={abs({
                left: s * 0.42,
                top: s * 0.26,
                width: s * 0.18,
                height: s * 0.38,
                borderBottomWidth: sw * 1.2,
                borderRightWidth: sw * 1.2,
                borderColor: c,
                transform: [{ rotate: '45deg' }],
              })}
            />
          ) : null}
        </>
      );
    case 'copy':
      return (
        <>
          {ring(0.3, 0.1, 0.56, 0.62, 0.1)}
          {ring(0.12, 0.28, 0.56, 0.62, 0.1, { backgroundColor: 'transparent' })}
        </>
      );
    case 'chat':
      return (
        <>
          {ring(0.08, 0.14, 0.84, 0.54, 0.14)}
          {head(0.26, 0.58, 0.2, '135deg', { borderTopWidth: 0, borderRightWidth: 0, borderBottomWidth: sw, borderLeftWidth: sw, transform: [{ rotate: '0deg' }] })}
        </>
      );
    case 'backspace':
      return (
        <>
          {ring(0.3, 0.24, 0.62, 0.52, 0.08, { borderLeftWidth: 0 })}
          {head(0.1, 0.32, 0.36, '-135deg', { borderTopWidth: sw, borderRightWidth: 0, borderLeftWidth: sw, borderBottomWidth: 0, transform: [{ rotate: '45deg' }] })}
          {h(0.48, 0.5 - sw / s / 2, 0.28, { transform: [{ rotate: '45deg' }] })}
          {h(0.48, 0.5 - sw / s / 2, 0.28, { transform: [{ rotate: '-45deg' }] })}
        </>
      );
    case 'file':
    case 'note':
      return (
        <>
          {ring(0.2, 0.08, 0.6, 0.84, 0.08)}
          {h(0.34, 0.32, 0.32)}
          {h(0.34, 0.48, 0.32)}
          {h(0.34, 0.64, 0.2)}
        </>
      );
    case 'chart':
      return (
        <>
          {v(0.12, 0.12, 0.76)}
          {h(0.12, 0.88 - sw / s, 0.78)}
          {h(0.2, 0.6, 0.32, { transform: [{ rotate: '-25deg' }] })}
          {h(0.46, 0.46, 0.4, { transform: [{ rotate: '-45deg' }] })}
        </>
      );
  }
  return null;
}
