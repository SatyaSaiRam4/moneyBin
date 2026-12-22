import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Transaction } from '../api/types';
import { CARD_BORDER, CARD_PAD, radii, spacing, toneColors, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import type { ToneName } from '../theme';
import type { StringKey } from '../i18n';
import { formatTime } from '../utils/date';
import { useT } from '../state/PrefsContext';
import { APP_LABELS, txnTitle } from '../utils/labels';
import { AmountText } from './AmountText';
import { Avatar } from './Avatar';
import { sourceTone } from './Tag';

/** Which tag says where a payment came from (null for payments you typed in yourself). */
export function txnSourceTag(
  t: Pick<Transaction, 'app_source' | 'source'>,
  tr: (k: StringKey) => string,
): { label: string; tone: ToneName } | null {
  const app = t.app_source;
  if (app === 'phonepe' || app === 'gpay' || app === 'paytm') {
    return { label: APP_LABELS[app], tone: sourceTone(app) };
  }
  if (t.source === 'email') {
    return { label: tr('d6.src.email'), tone: sourceTone('email') };
  }
  if (t.source === 'receipt') {
    return { label: tr('d6.src.receipt'), tone: sourceTone('receipt') };
  }
  if (app === 'bank' || t.source === 'sms') {
    return {
      label: t.source === 'sms' && app !== 'bank' ? tr('d6.src.sms') : tr('d6.src.bank'),
      tone: sourceTone(app === 'bank' ? 'bank' : 'sms'),
    };
  }
  if (app === 'cash') {
    return { label: tr('d6.src.cash'), tone: sourceTone('cash') };
  }
  return null;
}

/**
 * One payment, the same row everywhere (Home, payments list, person timeline, reports, search,
 * needs-answer). Two clean columns, nothing piled on one line:
 *   LEFT  · line 1 NAME (bold) · line 2 what it was for (grey), or "Add what for" (accent) when empty
 *   RIGHT · line 1 AMOUNT with ↑/↓ in the money colour · line 2 "3:50 PM · Bank" with a tiny source dot
 * Tapping ANYWHERE on the row opens that payment (never the person page).
 */
export function TxnRow({
  t,
  onPress,
  showDate,
  showSource = true,
  divider,
  inCard,
}: {
  t: Transaction;
  onPress?: () => void;
  /** Replace the time with this text (e.g. a date in search results). */
  showDate?: string;
  /** @deprecated rows never open the person page any more; ignored. */
  onPressName?: () => void;
  /** Show the source (Bank / PhonePe / Email …). Default true. */
  showSource?: boolean;
  /** Draw the inset hairline above this row (TxnList sets it for every row but the first). */
  divider?: boolean;
  /** Inside a bordered TxnList card: pad the row to the card edge. */
  inCard?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const tr = useT();
  const title = txnTitle(t);
  const unnamed = !t.person_name && !t.counterparty_raw;
  const purpose = t.purpose || t.note || t.category_name || '';
  const a11yPurpose = purpose || tr(`ui.kind.${t.kind}`);
  const source = showSource ? txnSourceTag(t, tr) : null;
  const counts = t.status === 'success';
  const a11y = tr(
    t.direction === 'in' ? 'ui.txnA11yIn' : 'ui.txnA11yOut',
    { name: title, purpose: a11yPurpose, status: tr(`ui.status.${t.status}`) },
  );
  const status = t.pending_sync
    ? { label: 'Pending sync', color: colors.warning }
    : t.status !== 'success'
    ? {
        label: tr(`ui.status.${t.status}`),
        color: t.status === 'pending' ? colors.warning : colors.textMuted,
      }
    : t.needs_review
    ? { label: tr('ui.review'), color: colors.warning }
    : null;
  const time = showDate ?? formatTime(t.occurred_at);
  const meta = [time, source?.label].filter(Boolean).join(' · ');
  const body = (
    <>
      <Avatar name={title} size={40} muted={!t.person_id} unknown={unnamed} />
      <View style={styles.left} testID="txn-left">
        <Text style={styles.name} numberOfLines={1} testID="txn-name">
          {title}
        </Text>
        {purpose ? (
          <Text style={styles.purpose} numberOfLines={1} testID="txn-purpose">
            {purpose}
          </Text>
        ) : (
          <Text style={styles.hint} numberOfLines={1} testID="txn-purpose-hint">
            {tr('pl.addWhatFor')}
          </Text>
        )}
      </View>
      <View style={styles.right} testID="txn-right">
        <AmountText
          paise={t.amount_paise}
          direction={t.direction}
          size="md"
          muted={!counts}
          strike={t.status === 'failed'}
          style={styles.amount}
        />
        <View style={styles.metaLine}>
          {status ? (
            <Text
              style={[styles.meta, styles.status, { color: status.color }]}
              numberOfLines={1}
              testID="txn-status"
            >
              {status.label}
            </Text>
          ) : null}
          {source ? (
            <View
              style={[styles.dot, { backgroundColor: toneColors(colors, source.tone).fg }]}
              testID="txn-source-dot"
            />
          ) : null}
          <Text style={styles.meta} numberOfLines={1} testID="txn-meta">
            {meta}
          </Text>
        </View>
      </View>
    </>
  );
  const rowStyle = [
    styles.row,
    inCard ? styles.inCard : !divider && styles.legacyLine,
  ];
  const line = divider ? (
    <View
      pointerEvents="none"
      style={[styles.divider, { left: (inCard ? CARD_PAD : 0) + 40 + spacing.md }]}
    />
  ) : null;
  if (!onPress) {
    return (
      <View style={rowStyle} accessible accessibilityLabel={a11y} testID="txn-row">
        {line}
        {body}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      testID="txn-row"
      style={({ pressed }) => [rowStyle, pressed && styles.pressed]}
    >
      {line}
      {body}
    </Pressable>
  );
}
(TxnRow as unknown as { isTxnRow: boolean }).isTxnRow = true;

/**
 * A bordered card of payment rows (radius 16, 1 px border, inset hairlines after the avatar).
 * Children are `TxnRow`s; other children are rendered as they are.
 */
export function TxnList({
  children,
  testID = 'txn-list',
  style,
}: {
  children: React.ReactNode;
  testID?: string;
  style?: object;
}) {
  const styles = useStyles(makeStyles);
  const items = React.Children.toArray(children).filter(Boolean);
  let n = 0;
  return (
    <View style={[styles.card, style]} testID={testID}>
      {items.map(child => {
        if (
          React.isValidElement(child) &&
          (child.type as unknown as { isTxnRow?: boolean }).isTxnRow
        ) {
          const divider = n > 0;
          n += 1;
          return React.cloneElement(
            child as React.ReactElement<{ divider?: boolean; inCard?: boolean }>,
            { divider, inCard: true },
          );
        }
        return child;
      })}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 64,
      paddingVertical: spacing.sm + 2,
    },
    inCard: { paddingHorizontal: CARD_PAD },
    legacyLine: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.divider,
    },
    divider: {
      position: 'absolute',
      top: 0,
      right: 0,
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.divider,
    },
    pressed: { opacity: 0.7 },
    left: { flex: 1, minWidth: 0, gap: 2 },
    name: { ...type.rowTitle, color: c.text },
    purpose: { ...type.rowSub, color: c.textMuted },
    hint: { ...type.rowSub, color: c.accent, fontWeight: '600' },
    right: { alignItems: 'flex-end', maxWidth: '48%', gap: 2 },
    amount: { ...type.rowAmount },
    metaLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    meta: { ...type.rowSub, color: c.textMuted, flexShrink: 1 },
    status: { fontWeight: '700' },
    dot: { width: 7, height: 7, borderRadius: 4 },
    card: {
      backgroundColor: c.surface,
      borderRadius: radii.card,
      borderWidth: CARD_BORDER,
      borderColor: c.border,
      overflow: 'hidden',
    },
  });
