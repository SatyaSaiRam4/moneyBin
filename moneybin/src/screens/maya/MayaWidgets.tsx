/** Maya's building blocks: the big mic, the confirmation card, the review bar, the debug panel. */
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { MayaChanges } from '../../api/mayaTypes';
import type { AiCitation } from '../../api/types';
import { BigActionButton, Card, MayaAvatar, TextField } from '../../components';
import { useT } from '../../state/PrefsContext';
import {
  MIN_TOUCH,
  radii,
  spacing,
  type,
  useStyles,
  useTheme,
} from '../../theme';
import type { Palette } from '../../theme';
import { formatTimings, type Timings } from '../../maya/timings';
import type { ReviewState } from '../../maya/reviewSession';
import { formatPaise, MASK, parseRupeesToPaise } from '../../utils/money';
import { maskAmounts } from '../ai/aiShared';
import type { ConvState, MayaItem, MayaPhase } from './useMaya';

// ---------------- mic ----------------
/** "Listening… / Thinking… / Speaking…" line plus the "🎤 microphone is on" pill. */
export function MayaStatus({
  phase,
  micOn,
  convState,
  conversation,
}: {
  phase: MayaPhase;
  micOn: boolean;
  convState?: ConvState;
  conversation?: boolean;
}) {
  const t = useT();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const label =
    convState === 'AWAITING_CONFIRMATION'
      ? t('mv.state.confirm')
      : convState === 'FOLLOW_UP_LISTENING'
      ? t('mv.state.follow')
      : phase === 'listening'
      ? t('maya.mic.listening')
      : phase === 'thinking'
      ? t('maya.mic.thinking')
      : phase === 'speaking'
      ? t('maya.mic.speaking')
      : t('maya.mic.tap');
  return (
    <View style={styles.statusRow}>
      {micOn ? (
        <View
          style={styles.micOn}
          accessibilityLiveRegion="polite"
          testID="maya-mic-on"
        >
          <Text style={[type.caption, { color: colors.moneyOut }]}>
            {t('maya.mic.on')}
          </Text>
        </View>
      ) : null}
      <Text
        style={[
          type.caption,
          { color: phase === 'idle' ? colors.textMuted : colors.text },
        ]}
        accessibilityLiveRegion="polite"
        testID="maya-phase"
      >
        {label}
      </Text>
      {conversation && phase !== 'idle' ? (
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {t('mv.conv.hint')}
        </Text>
      ) : null}
    </View>
  );
}

/** Big calm mic (the orb): idle / listening ring / thinking dots / speaking. Tap = talk, done, or interrupt. */
export function MicButton({
  phase,
  onPress,
}: {
  phase: MayaPhase;
  micOn?: boolean;
  onPress: () => void;
}) {
  const t = useT();
  const styles = useStyles(makeStyles);
  const a11y =
    phase === 'listening'
      ? t('maya.mic.a11yStop')
      : phase === 'speaking' || phase === 'thinking'
      ? t('maya.mic.a11yInterrupt')
      : t('maya.mic.a11yTalk');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ busy: phase === 'thinking' }}
      style={({ pressed }) => [styles.mic, pressed && styles.pressed]}
      testID="maya-mic"
    >
      <MayaAvatar state={phase} size={MIN_TOUCH + 12} />
    </Pressable>
  );
}

// ---------------- chat bubbles ----------------
export function UserBubble({
  text,
  hidden,
}: {
  text: string;
  hidden: boolean;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  return (
    <View style={styles.userRow}>
      <View
        style={styles.userBubble}
        accessibilityLabel={`${t('maya.you')}: ${text}`}
      >
        <Text style={[type.body, { color: colors.onGold }]}>
          {maskAmounts(text, hidden)}
        </Text>
      </View>
    </View>
  );
}

export function MayaBubble({
  item,
  hidden,
  onCitation,
  onRetry,
  onSuggestion,
  onChoice,
  onOpenSettings,
  onInstallVoice,
}: {
  item: MayaItem;
  hidden: boolean;
  onCitation: (c: AiCitation) => void;
  onRetry: (text: string) => void;
  onSuggestion: (text: string) => void;
  onChoice?: (item: MayaItem, choice: { label: string; value: unknown }) => void;
  onOpenSettings: () => void;
  onInstallVoice?: () => void;
}) {
  const t = useT();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [undone, setUndone] = useState(false);
  return (
    <View style={styles.mayaRow} testID="maya-bubble">
      <MayaAvatar size={36} />
      <View style={[styles.bubble, item.error && styles.bubbleError]}>
        <Text style={styles.answerHeading} accessibilityRole="header">
          {item.error ? `⚠ ${t('maya.name')}` : t('maya.name')}
        </Text>
        <Text
          style={[
            type.body,
            { color: item.error ? colors.warning : colors.text },
          ]}
          selectable
        >
          {maskAmounts(item.text, hidden)}
        </Text>
        {item.citations?.length ? (
          <View style={styles.citeWrap}>
            <Text style={[type.label, { color: colors.textMuted }]}>
              {t('ask.evidence')}
            </Text>
            <View style={styles.chips}>
              {item.citations.map((c, i) => {
                const amount =
                  c.amount_paise !== undefined && c.amount_paise !== null
                    ? hidden
                      ? MASK
                      : formatPaise(c.amount_paise)
                    : null;
                const label = `${c.label}${amount ? ` · ${amount}` : ''}`;
                return (
                  <Pressable
                    key={`${c.type}-${c.id ?? c.label}-${i}`}
                    onPress={() => onCitation(c)}
                    accessibilityRole="link"
                    accessibilityLabel={t(
                      c.type === 'person'
                        ? 'ask.cite.person'
                        : c.type === 'transaction'
                        ? 'ask.cite.transaction'
                        : 'ask.cite.other',
                      { label: hidden ? c.label : label },
                    )}
                    style={({ pressed }) => [
                      styles.cite,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        type.caption,
                        styles.flexShrink,
                        { color: colors.text },
                      ]}
                      numberOfLines={2}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
        {item.fallback?.length ? (
          <View style={styles.citeWrap}>
            <Text style={[type.label, { color: colors.textMuted }]}>
              {t('maya.offlineTitle')}
            </Text>
            <View style={styles.chips}>
              {item.fallback.map(s => (
                <Pressable
                  key={s}
                  onPress={() => onSuggestion(s)}
                  accessibilityRole="button"
                  accessibilityLabel={t('maya.trySay', { q: s })}
                  style={({ pressed }) => [
                    styles.suggestion,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[type.body, { color: colors.text }]}>
                    💬 {s}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        {item.choices?.length ? (
          <View style={styles.chips} testID="maya-choices">
            {item.choices.map(c => (
              <Pressable
                key={c.label}
                onPress={() => onChoice?.(item, c)}
                accessibilityRole="button"
                accessibilityLabel={c.label}
                style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}
              >
                <Text style={[type.body, { color: colors.text }]}>{c.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {item.retryText ? (
          <BigActionButton
            label={t('maya.err.retry')}
            variant="secondary"
            onPress={() => onRetry(item.retryText!)}
            style={styles.mtS}
            testID="maya-retry"
          />
        ) : null}
        {item.openSettings ? (
          <BigActionButton
            label={t('maya.err.openSettings')}
            variant="secondary"
            onPress={onOpenSettings}
            style={styles.mtS}
          />
        ) : null}
        {item.installVoice && onInstallVoice ? (
          <BigActionButton
            label={t('mv.err.installVoice')}
            variant="secondary"
            onPress={onInstallVoice}
            style={styles.mtS}
            testID="maya-install-voice"
          />
        ) : null}
        {item.undo && !undone ? (
          <BigActionButton
            label={t('maya.undo')}
            variant="secondary"
            onPress={async () => {
              await item.undo?.();
              setUndone(true);
            }}
            style={styles.mtS}
            testID="maya-undo"
          />
        ) : null}
        {undone ? (
          <Text style={[type.body, styles.mtS, { color: colors.textMuted }]}>
            {t('maya.undone')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

// ---------------- confirmation card ----------------
export function ConfirmCard({
  item,
  hidden,
  onYes,
  onNo,
  onOpen,
}: {
  item: MayaItem;
  hidden: boolean;
  onYes: (changes?: MayaChanges) => void;
  onNo: () => void;
  onOpen: (txId: string) => void;
}) {
  const t = useT();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const p = item.proposal!;
  const f = p.fields;
  const state = item.proposalState ?? 'open';
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState(
    f.amount_paise ? String(f.amount_paise / 100) : '',
  );
  const [who, setWho] = useState(String(f.person_name ?? ''));
  const [purpose, setPurpose] = useState(String(f.purpose ?? ''));
  const [err, setErr] = useState<string | null>(null);
  const canEditWho =
    p.kind === 'create_cash_transaction' || p.kind === 'add_due';
  const canEditAmount = f.amount_paise !== undefined;

  const saveChanged = () => {
    const changes: MayaChanges = {};
    if (canEditAmount) {
      const paise = parseRupeesToPaise(amount);
      if (!paise) {
        setErr(t('maya.confirm.badAmount'));
        return;
      }
      if (paise !== f.amount_paise) {
        changes.amount_paise = paise;
      }
    }
    if (canEditWho && who.trim() && who.trim() !== f.person_name) {
      changes.person_name = who.trim();
    }
    if (
      p.kind === 'create_cash_transaction' &&
      purpose.trim() !== String(f.purpose ?? '')
    ) {
      changes.purpose = purpose.trim();
    }
    setErr(null);
    setEditing(false);
    onYes(changes);
  };

  return (
    <View testID="maya-confirm-card" style={styles.mayaRow}>
      <MayaAvatar size={36} />
      <View style={styles.bubble}>
        <Text style={styles.confirmQ} accessibilityRole="header">
          {maskAmounts(item.text, hidden)}
        </Text>
        {f.purpose ? (
          <Text style={[type.body, { color: colors.textMuted }]}>
            {t('maya.confirm.for', { purpose: String(f.purpose) })}
          </Text>
        ) : null}
        {f.new_person && f.person_name ? (
          <Text style={[type.body, styles.mtS, { color: colors.textMuted }]}>
            {t('maya.confirm.newPerson', { who: String(f.person_name) })}
          </Text>
        ) : null}

        {state === 'open' && !editing ? (
          <>
            <BigActionButton
              label={t('maya.confirm.yes')}
              onPress={() => onYes()}
              style={styles.mtL}
              testID="maya-yes"
            />
            <View style={styles.row}>
              <BigActionButton
                label={t('maya.confirm.no')}
                variant="secondary"
                onPress={onNo}
                style={styles.half}
                testID="maya-no"
              />
              <BigActionButton
                label={t('maya.confirm.change')}
                variant="secondary"
                onPress={() => setEditing(true)}
                style={styles.half}
                testID="maya-change"
              />
            </View>
          </>
        ) : null}

        {state === 'open' && editing ? (
          <View style={styles.mtS}>
            {canEditAmount ? (
              <TextField
                label={t('maya.confirm.amountLabel')}
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                error={err}
                prefix="₹"
                testID="maya-edit-amount"
              />
            ) : null}
            {canEditWho ? (
              <TextField
                label={t('maya.confirm.whoLabel')}
                value={who}
                onChangeText={setWho}
                testID="maya-edit-who"
              />
            ) : null}
            {p.kind === 'create_cash_transaction' ? (
              <TextField
                label={t('maya.confirm.purposeLabel')}
                value={purpose}
                onChangeText={setPurpose}
                testID="maya-edit-purpose"
              />
            ) : null}
            <BigActionButton
              label={t('maya.confirm.saveChanged')}
              onPress={saveChanged}
              style={styles.mtS}
              testID="maya-save-changed"
            />
            <BigActionButton
              label={t('common.cancel')}
              variant="secondary"
              onPress={() => setEditing(false)}
              style={styles.mtS}
            />
          </View>
        ) : null}

        {state === 'saving' ? (
          <View
            style={[styles.row, styles.center]}
            accessibilityLiveRegion="polite"
          >
            <ActivityIndicator color={colors.gold} />
            <Text style={[type.body, styles.mlS, { color: colors.textMuted }]}>
              {t('maya.confirm.saving')}
            </Text>
          </View>
        ) : null}
        {state === 'saved' ? (
          <>
            <Text
              style={[type.bodyStrong, styles.mtS, { color: colors.moneyIn }]}
              accessibilityLiveRegion="polite"
            >
              {t('maya.confirm.saved')}
            </Text>
            {item.savedTxId ? (
              <BigActionButton
                label={t('maya.confirm.open')}
                variant="secondary"
                onPress={() => onOpen(item.savedTxId!)}
                style={styles.mtS}
              />
            ) : null}
          </>
        ) : null}
        {state === 'cancelled' ? (
          <Text style={[type.body, styles.mtS, { color: colors.textMuted }]}>
            {t('maya.confirm.cancelled')}
          </Text>
        ) : null}
        {state === 'expired' ? (
          <Text style={[type.body, styles.mtS, { color: colors.warning }]}>
            ⚠ {t('maya.confirm.expired')}
          </Text>
        ) : null}
        {state === 'failed' ? (
          <>
            <Text style={[type.body, styles.mtS, { color: colors.warning }]}>
              ⚠ {t('maya.confirm.failed')}
            </Text>
            <BigActionButton
              label={t('maya.err.retry')}
              variant="secondary"
              onPress={() => onYes()}
              style={styles.mtS}
              testID="maya-yes-retry"
            />
          </>
        ) : null}
      </View>
    </View>
  );
}

// ---------------- review bar ----------------
export function ReviewBar({
  review,
  onSkip,
  onStop,
}: {
  review: ReviewState;
  onSkip: () => void;
  onStop: () => void;
}) {
  const t = useT();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const i = Math.min(review.index + 1, review.items.length);
  return (
    <View testID="maya-review-bar">
      <Card style={styles.answer}>
        <Text style={[type.bodyStrong, { color: colors.gold }]}>
          {t('maya.review.progress', { i, n: review.items.length })}
        </Text>
        <Text style={[type.body, styles.mtS, { color: colors.textMuted }]}>
          {t('maya.review.hint')}
        </Text>
        <View style={styles.row}>
          <BigActionButton
            label={t('maya.review.skip')}
            variant="secondary"
            onPress={onSkip}
            style={styles.half}
            testID="maya-review-skip"
          />
          <BigActionButton
            label={t('maya.review.stopBtn')}
            variant="secondary"
            onPress={onStop}
            style={styles.half}
            testID="maya-review-stop"
          />
        </View>
      </Card>
    </View>
  );
}

export function DebugPanel({ timings }: { timings: Timings }) {
  const { colors } = useTheme();
  const t = useT();
  const s = formatTimings(timings);
  if (!s) {
    return null;
  }
  return (
    <Text
      style={[type.caption, { color: colors.textMuted }]}
      testID="maya-debug"
    >
      {t('maya.debug')}: {s}
    </Text>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flexShrink: { flexShrink: 1 },
    pressed: { opacity: 0.7 },
    mtS: { marginTop: spacing.sm },
    mtL: { marginTop: spacing.lg },
    mlS: { marginLeft: spacing.sm },
    row: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.sm,
      flexWrap: 'wrap',
    },
    center: { alignItems: 'center' },
    half: { flexGrow: 1, flexBasis: 140 },
    micWrap: { alignItems: 'center' },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      flexWrap: 'wrap',
      gap: spacing.sm,
      minHeight: 28,
    },
    micOn: {
      paddingHorizontal: spacing.md,
      justifyContent: 'center',
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.moneyOut,
    },
    mayaRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: spacing.md,
    },
    avatar: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: c.gold,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.sm,
      marginTop: 2,
    },
    avatarText: { ...type.caption, color: c.onGold, fontWeight: '700' },
    bubble: {
      flexShrink: 1,
      maxWidth: '88%',
      backgroundColor: c.surface3,
      borderRadius: radii.lg,
      borderTopLeftRadius: 4,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    bubbleError: { borderWidth: 1, borderColor: c.warning },
    mic: {
      width: MIN_TOUCH + 12,
      height: MIN_TOUCH + 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    micLabel: {
      ...type.bodyStrong,
      color: c.text,
      marginTop: spacing.sm,
      textAlign: 'center',
    },
    userRow: { alignItems: 'flex-end', marginTop: spacing.lg },
    userBubble: {
      maxWidth: '86%',
      backgroundColor: c.gold,
      borderRadius: radii.lg,
      borderTopRightRadius: 4,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    answer: { marginTop: spacing.md },
    answerHeading: {
      fontFamily: type.serif,
      fontSize: 18,
      lineHeight: 24,
      color: c.textMuted,
      marginBottom: spacing.xs,
    },
    confirmQ: { ...type.heading, color: c.text, marginBottom: spacing.sm },
    citeWrap: { marginTop: spacing.md },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginTop: spacing.sm,
      gap: spacing.sm,
    },
    cite: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: MIN_TOUCH,
      maxWidth: '100%',
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.hairlineGold,
      backgroundColor: c.surface2,
    },
    suggestion: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.hairlineGold,
      backgroundColor: c.surface,
    },
  });
