import React from 'react';
import { spacing } from '../theme';
import type { IconName } from './Icon';
import { Row, IconTile } from './Premium';

/** @deprecated v4: use `Row` (glyph/icon tile + title + value + chevron). Kept so old screens compile. */
export function MenuRow({
  glyph,
  title,
  subtitle,
  right,
  onPress,
  danger,
  testID,
}: {
  glyph: IconName;
  title: string;
  /** shown as the single muted value (v4 rows have no second line) */
  subtitle?: string | null;
  right?: React.ReactNode;
  onPress?: () => void;
  divider?: boolean;
  danger?: boolean;
  testID?: string;
}) {
  return (
    <Row
      testID={testID}
      glyph={glyph}
      title={title}
      value={subtitle ?? undefined}
      right={right}
      onPress={onPress}
      danger={danger}
    />
  );
}

/** @deprecated the tile on its own. */
export function Medal({ glyph }: { glyph: IconName; size?: number }) {
  return <IconTile glyph={glyph} />;
}

/** Card padding that lines rows up with the page edge. */
export const menuCardStyle = { paddingHorizontal: spacing.lg } as const;
