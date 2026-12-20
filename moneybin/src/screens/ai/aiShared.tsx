import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import type { StringKey } from '../../i18n';
import { useT } from '../../state/PrefsContext';
import { spacing, type, useTheme } from '../../theme';
import { Icon } from '../../components';
import { MASK } from '../../utils/money';

/** Consent version recorded when the user allows the assistant. */
export const AI_CONSENT_VERSION = 'ai-gemini-1';

/** What goes to Google's AI, what never goes, and how it behaves (string keys, en/te/hi). */
export const AI_SENT: StringKey[] = ['ask.sent.1', 'ask.sent.2', 'ask.sent.3'];

export const AI_NEVER_SENT: StringKey[] = [
  'ask.never.1',
  'ask.never.2',
  'ask.never.3',
];

export const AI_FACTS: StringKey[] = [
  'ask.fact.1',
  'ask.fact.2',
  'ask.fact.3',
  'ask.fact.4',
];

const AMOUNT_RE = /(₹|\bRs\.?\s?|\bINR\s?)\s?-?\d[\d,]*(\.\d{1,2})?/g;

/** Hide rupee amounts inside free text when privacy mode is on. */
export function maskAmounts(text: string, hidden: boolean): string {
  return hidden ? text.replace(AMOUNT_RE, MASK) : text;
}

export function aiErrorKind(
  e: unknown,
): 'consent' | 'unavailable' | 'limit' | 'offline' | 'other' {
  if (!(e instanceof ApiError)) {
    return 'other';
  }
  if (e.isOffline) {
    return 'offline';
  }
  if (e.status === 403) {
    return 'consent';
  }
  if (e.status === 429) {
    return 'limit';
  }
  if (e.status === 503) {
    return 'unavailable';
  }
  return 'other';
}

export function aiErrorText(e: unknown, t: (k: StringKey) => string): string {
  switch (aiErrorKind(e)) {
    case 'offline':
      return t('ask.err.offline');
    case 'limit':
      return t('ask.err.limit');
    case 'unavailable':
      return t('ask.err.unavailable');
    case 'consent':
      return t('ask.err.consent');
    default:
      return e instanceof Error && e.message ? e.message : t('ask.err.other');
  }
}

/** A bulleted list with champagne markers (items are string keys). */
export function Bullets({
  items,
  marker = '•',
  tone = 'text',
}: {
  items: StringKey[];
  marker?: string;
  tone?: 'text' | 'muted';
}) {
  const { colors } = useTheme();
  const t = useT();
  return (
    <View>
      {items.map(item => (
        <View key={item} style={styles.row}>
          {marker === 'close' ? (
            <View style={styles.marker}>
              <Icon name="close" size={14} color={colors.gold} />
            </View>
          ) : (
            <Text style={[type.body, styles.marker, { color: colors.gold }]}>
              {marker}
            </Text>
          )}
          <Text
            style={[
              type.body,
              styles.flex,
              { color: tone === 'text' ? colors.text : colors.textMuted },
            ]}
          >
            {t(item)}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginBottom: spacing.sm },
  marker: { width: 24 },
  flex: { flex: 1 },
});
