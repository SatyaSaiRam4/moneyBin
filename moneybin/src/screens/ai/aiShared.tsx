import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import { spacing, type, useTheme } from '../../theme';
import { MASK } from '../../utils/money';

/** Consent version recorded when the user allows the assistant. */
export const AI_CONSENT_VERSION = 'ai-gemini-1';

export const AI_SENT: string[] = [
  'Your question',
  'Only the figures needed to answer it — totals, amounts, dates, people’s names and categories',
  'Payment notes, only when you ask what a payment was for',
];

export const AI_NEVER_SENT: string[] = [
  'Your email, login or account numbers',
  'Payment reference / UTR numbers',
  'Full UPI IDs or phone numbers (masked, e.g. sa****@okaxis)',
];

export const AI_FACTS: string[] = [
  'Read-only: it can’t add, edit or move money.',
  'Every figure is calculated by MoneyTrack from your records; Gemini only words the answer.',
  'If a purpose was never recorded, it says “unknown” — it never guesses.',
  'Your last 40 messages are kept for up to 30 days so follow-ups make sense. Clear them any time.',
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

export function aiErrorText(e: unknown): string {
  switch (aiErrorKind(e)) {
    case 'offline':
      return 'You’re offline. Reconnect and ask again.';
    case 'limit':
      return 'You’ve reached today’s question limit. It resets at midnight.';
    case 'unavailable':
      return 'The assistant is unavailable right now. Your data is fine — try again in a little while.';
    case 'consent':
      return 'Allow the AI assistant to ask questions.';
    default:
      return e instanceof Error ? e.message : 'Something went wrong.';
  }
}

/** A bulleted list with champagne markers. */
export function Bullets({
  items,
  marker = '•',
  tone = 'text',
}: {
  items: string[];
  marker?: string;
  tone?: 'text' | 'muted';
}) {
  const { colors } = useTheme();
  return (
    <View>
      {items.map(item => (
        <View key={item} style={styles.row}>
          <Text style={[type.small, styles.marker, { color: colors.gold }]}>
            {marker}
          </Text>
          <Text
            style={[
              type.small,
              styles.flex,
              { color: tone === 'text' ? colors.text : colors.textMuted },
            ]}
          >
            {item}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginBottom: spacing.xs + 2 },
  marker: { width: 18 },
  flex: { flex: 1 },
});
