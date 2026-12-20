import type { StringKey } from '../i18n';
import type { StyleProp, ViewStyle } from 'react-native';

export interface InfoTipProps {
  tipKeys?: StringKey[];
  lines?: string[];
  about?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * The ⓘ tooltip was removed from the product on the owner's request (19 Dec 2026): it draws nothing.
 * These two no-ops stay only so old call sites (`<Screen guide=...>`) keep compiling.
 */
export function InfoTip(_props: InfoTipProps): null {
  return null;
}

export function GuideTip(_props: Record<string, unknown>): null {
  return null;
}
