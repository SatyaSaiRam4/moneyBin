import React from 'react';
import { View, type ViewStyle } from 'react-native';
import { withAlpha } from '../../theme/tones';

/**
 * Icon system v2: duotone glyphs drawn with Views only (no font, no SVG, no emoji).
 * Each glyph has an outline in `c` and a soft inner fill (`fill`, default `c` at 14 %) so it reads
 * as a real object with a little depth. Everything is a fraction of the box `s`.
 */
export const V2_ICON_NAMES = [
  'home', 'people', 'search', 'bell', 'eye', 'eyeOff', 'reports', 'maya', 'profile', 'sms',
] as const;
export type V2IconName = (typeof V2_ICON_NAMES)[number];

export function isV2Icon(name: string): name is V2IconName {
  return (V2_ICON_NAMES as readonly string[]).includes(name);
}

export function drawV2(
  name: V2IconName,
  s: number,
  sw: number,
  c: string,
  fillIn?: string,
): React.ReactNode {
  const fill = fillIn ?? withAlpha(c, 0.14);
  const soft = withAlpha(c, 0.5);
  const abs = (st: ViewStyle): ViewStyle => ({ position: 'absolute', ...st });
  const box = (l: number, t: number, w: number, h: number, st: ViewStyle) => (
    <View style={abs({ left: s * l, top: s * t, width: s * w, height: s * h, ...st })} />
  );
  const circle = (l: number, t: number, d: number, st: ViewStyle) =>
    box(l, t, d, d, { borderRadius: s, ...st });
  const outline: ViewStyle = { borderWidth: sw, borderColor: c, backgroundColor: fill };

  switch (name) {
    case 'home':
      return (
        <>
          {box(0.2, 0.44, 0.6, 0.42, {
            ...outline,
            borderTopWidth: 0,
            borderBottomLeftRadius: s * 0.08,
            borderBottomRightRadius: s * 0.08,
          })}
          {box(0.25, 0.17, 0.5, 0.5, {
            borderTopWidth: sw,
            borderLeftWidth: sw,
            borderColor: c,
            backgroundColor: fill,
            borderTopLeftRadius: s * 0.08,
            transform: [{ rotate: '45deg' }],
          })}
          {box(0.43, 0.6, 0.14, 0.26, {
            backgroundColor: c,
            borderTopLeftRadius: s * 0.07,
            borderTopRightRadius: s * 0.07,
          })}
        </>
      );
    case 'people':
      return (
        <>
          {circle(0.06, 0.2, 0.22, { ...outline, borderColor: soft })}
          {box(0.0, 0.5, 0.4, 0.34, {
            ...outline,
            borderColor: soft,
            borderBottomWidth: 0,
            borderTopLeftRadius: s * 0.2,
            borderTopRightRadius: s * 0.2,
          })}
          {circle(0.42, 0.12, 0.28, outline)}
          {box(0.28, 0.46, 0.64, 0.4, {
            ...outline,
            borderBottomWidth: 0,
            borderTopLeftRadius: s * 0.3,
            borderTopRightRadius: s * 0.3,
          })}
        </>
      );
    case 'profile':
      return (
        <>
          {circle(0.32, 0.1, 0.36, outline)}
          {box(0.16, 0.54, 0.68, 0.34, {
            ...outline,
            borderBottomWidth: 0,
            borderTopLeftRadius: s * 0.32,
            borderTopRightRadius: s * 0.32,
          })}
        </>
      );
    case 'reports':
      return (
        <>
          {box(0.14, 0.52, 0.2, 0.34, { backgroundColor: soft, borderRadius: s * 0.05 })}
          {box(0.4, 0.3, 0.2, 0.56, { backgroundColor: c, borderRadius: s * 0.05 })}
          {box(0.66, 0.12, 0.2, 0.74, { backgroundColor: soft, borderRadius: s * 0.05 })}
        </>
      );
    case 'maya':
      return (
        <>
          {box(0.34, 0.06, 0.3, 0.48, {
            ...outline,
            backgroundColor: c,
            borderRadius: s * 0.15,
          })}
          {box(0.2, 0.28, 0.58, 0.4, {
            borderWidth: sw,
            borderColor: c,
            borderTopWidth: 0,
            borderBottomLeftRadius: s * 0.29,
            borderBottomRightRadius: s * 0.29,
          })}
          {box(0.49 - sw / s / 2, 0.68, sw / s, 0.14, { backgroundColor: c })}
          {box(0.32, 0.82, 0.34, sw / s, { backgroundColor: c, borderRadius: sw })}
          {circle(0.76, 0.06, 0.14, { backgroundColor: c })}
        </>
      );
    case 'search':
      return (
        <>
          {circle(0.1, 0.1, 0.56, outline)}
          {box(0.58, 0.72 - sw / s, 0.34, (sw * 1.4) / s, {
            backgroundColor: c,
            borderRadius: sw,
            transform: [{ rotate: '45deg' }],
          })}
        </>
      );
    case 'bell':
      return (
        <>
          {box(0.2, 0.1, 0.6, 0.56, {
            ...outline,
            borderTopLeftRadius: s * 0.3,
            borderTopRightRadius: s * 0.3,
            borderBottomLeftRadius: s * 0.06,
            borderBottomRightRadius: s * 0.06,
          })}
          {box(0.1, 0.62, 0.8, (sw * 1.3) / s, { backgroundColor: c, borderRadius: sw })}
          {box(0.4, 0.74, 0.2, 0.14, {
            backgroundColor: c,
            borderBottomLeftRadius: s * 0.1,
            borderBottomRightRadius: s * 0.1,
          })}
        </>
      );
    case 'sms':
      return (
        <>
          {box(0.08, 0.14, 0.84, 0.56, { ...outline, borderRadius: s * 0.14 })}
          {box(0.24, 0.6, 0.16, 0.16, {
            backgroundColor: c,
            transform: [{ rotate: '45deg' }],
          })}
          {circle(0.28, 0.36, 0.1, { backgroundColor: c })}
          {circle(0.45, 0.36, 0.1, { backgroundColor: c })}
          {circle(0.62, 0.36, 0.1, { backgroundColor: c })}
        </>
      );
    case 'eye':
    case 'eyeOff': {
      const off = name === 'eyeOff';
      const w = 0.88;
      const lidH = 0.27;
      // Each lid is an arc of one big circle, clipped by a short box: together they make an almond.
      const R = (w * w) / 4 / lidH / 2 + lidH / 2;
      const D = R * 2;
      const lid = (top: boolean) => (
        <View
          style={abs({
            left: s * 0.06,
            top: s * (top ? 0.5 - lidH : 0.5),
            width: s * w,
            height: s * lidH,
            overflow: 'hidden',
          })}
        >
          <View
            style={abs({
              left: s * ((w - D) / 2),
              top: top ? 0 : -s * (D - lidH),
              width: s * D,
              height: s * D,
              borderRadius: s * R,
              borderWidth: sw,
              borderColor: off ? soft : c,
              backgroundColor: fill,
            })}
          />
        </View>
      );
      return (
        <>
          {lid(true)}
          {lid(false)}
          {circle(0.34, 0.34, 0.32, {
            borderWidth: sw,
            borderColor: off ? soft : c,
            backgroundColor: off ? fill : withAlpha(c, 0.3),
          })}
          {circle(0.44, 0.44, 0.12, { backgroundColor: off ? soft : c })}
          {off
            ? box(0.04, 0.5 - (sw * 0.8) / s, 0.92, (sw * 1.6) / s, {
                backgroundColor: c,
                borderRadius: sw,
                transform: [{ rotate: '-42deg' }],
              })
            : null}
        </>
      );
    }
  }
  return null;
}
