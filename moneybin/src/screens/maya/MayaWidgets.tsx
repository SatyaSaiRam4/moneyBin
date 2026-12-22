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
import { MayaAvatar, TextField } from '../../components';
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

// ---------------- small pieces ----------------
/** A small pill button (36 px tall, 48 px touch area). `solid` = accent fill, otherwise a quiet outline. */
export function PillButton({
  label,
  onPress,
  solid,
  testID,
  disabled,
}: {
  label: string;
  onPress: () => void;
  solid?: boolean;
  testID?: string;
  disabled?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={6}
      style={({ pressed }) => [
        styles.pill,
        solid ? styles.pillSolid : styles.pillOutline,
        pressed && styles.pressed,
        disabled && styles.pillOff,
      ]}
      testID={testID}
    >
      <Text
        style={[
          type.bodyStrong,
          { color: solid ? colors.onAccent : colors.text },
        ]}
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// ---------------- mic ----------------
/** Quiet status pill: "● Listening", "Thinking", "Speaking", "One moment…". Nothing at all when idle. */
export function MayaStatus({
  phase,
  micOn,
  convState,
  moment,
}: {
  phase: MayaPhase;
  micOn: boolean;
  convState?: ConvState;
  conversation?: boolean;
  /** the reply is slower than ~1.5 s */
  moment?: boolean;
}) {
  const t = useT();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const label =
    convState === 'AWAITING_CONFIRMATION'
      ? t('mv.state.confirm')
      : phase === 'listening'
      ? t('mq.st.listening')
      : phase === 'thinking'
      ? moment
        ? t('mq.st.moment')
        : t('mq.st.thinking')
      : phase === 'speaking'
      ? t('mq.st.speaking')
      : convState === 'FOLLOW_UP_LISTENING'
      ? t('mq.st.listening')
      : null;
  if (!label) {
    return <View style={styles.statusSlot} />;
  }
  return (
    <View style={styles.statusSlot}>
      <View style={styles.statusPill} accessibilityLiveRegion="polite">
        {micOn ? (
          <View
            style={[styles.dot, { backgroundColor: colors.moneyOut }]}
            accessibilityLabel={t('maya.mic.on')}
            testID="maya-mic-on"
          />
        ) : null}
        <Text
          style={[type.caption, { color: colors.textMuted }]}
          testID="maya-phase"
        >
          {label}
        </Text>
      </View>
    </View>
  );
}

/** The round mic in the composer: Maya's orb (idle / listening ring / thinking dots / speaking). Tap = talk, done, or interrupt. */
export function MicButton({
  phase,
  onPress,
  size = 40,
}: {
  phase: MayaPhase;
  micOn?: boolean;
  onPress: () => void;
  size?: number;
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
      hitSlop={4}
      style={({ pressed }) => [
        styles.mic,
        { width: size + 8, height: size + 8 },
        pressed && styles.pressed,
      ]}
      testID="maya-mic"
    >
      <MayaAvatar state={phase} size={size} />
    </Pressable>
  );
}

// ---------------- chat bubbles ----------------
export function UserBubble({
  text,
  hidden,
  faint,
}: {
  text: string;
  hidden: boolean;
  /** live words while listening */
  faint?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  return (
    <View style={styles.userRow}>
      <View
        style={[styles.userBubble, faint && styles.faint]}
        accessibilityLabel={`${t('maya.you')}: ${text}`}
      >
        <Text style={[type.body, { color: colors.onAccent }]}>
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
  onAllowOnline,
}: {
  item: MayaItem;
  hidden: boolean;
  onCitation: (c: AiCitation) => void;
  onRetry: (text: string) => void;
  onSuggestion: (text: string) => void;
  onChoice?: (item: MayaItem, choice: { label: string; value: unknown }) => void;
  onOpenSettings: () => void;
  onInstallVoice?: () => void;
  onAllowOnline?: () => void;
}) {
  const t = useT();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [undone, setUndone] = useState(false);
  return (
    <View style={styles.mayaRow} testID="maya-bubble">
      <MayaAvatar size={28} />
      <View style={[styles.bubble, item.error && styles.bubbleError]}>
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
                  style={({ pressed }) => [styles.cite, pressed && styles.pressed]}
                >
                  <Text
                    style={[type.caption, styles.flexShrink, { color: colors.text }]}
                    numberOfLines={2}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {item.fallback?.length ? (
          <View style={styles.chips}>
            {item.fallback.map(s => (
              <Pressable
                key={s}
                onPress={() => onSuggestion(s)}
                accessibilityRole="button"
                accessibilityLabel={t('maya.trySay', { q: s })}
                style={({ pressed }) => [styles.cite, pressed && styles.pressed]}
              >
                <Text style={[type.caption, { color: colors.text }]}>{s}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {item.choices?.length ? (
          <View style={styles.chips} testID="maya-choices">
            {item.choices.map(c => (
              <PillButton
                key={c.label}
                label={c.label}
                onPress={() => onChoice?.(item, c)}
              />
            ))}
          </View>
        ) : null}
        {item.retryText || item.openSettings || item.allowOnline || (item.installVoice && onInstallVoice) || (item.undo && !undone) ? (
          <View style={styles.chips}>
            {item.retryText ? (
              <PillButton
                label={t('mq.retry')}
                onPress={() => onRetry(item.retryText!)}
                testID="maya-retry"
              />
            ) : null}
            {item.openSettings ? (
              <PillButton
                label={t('mq.openSettings')}
                onPress={onOpenSettings}
                testID="maya-open-settings"
              />
            ) : null}
            {item.allowOnline && onAllowOnline ? (
              <PillButton
                label={t('mq.allowOnline')}
                onPress={onAllowOnline}
                solid
                testID="maya-allow-online"
              />
            ) : null}
            {item.installVoice && onInstallVoice ? (
              <PillButton
                label={t('mv.err.installVoice')}
                onPress={onInstallVoice}
                testID="maya-install-voice"
              />
            ) : null}
            {item.undo && !undone ? (
              <PillButton
                label={t('maya.undo')}
                onPress={async () => {
                  await item.undo?.();
                  setUndone(true);
                }}
                testID="maya-undo"
              />
            ) : null}
          </View>
        ) : null}
        {undone ? (
          <Text style={[type.caption, styles.mtS, { color: colors.textMuted }]}>
            {t('maya.undone')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

// ---------------- confirmation card ----------------
/** A compact Maya bubble with the question and two small buttons: Yes · No (and a quiet "Change"). */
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
      <MayaAvatar size={28} />
      <View style={styles.bubble}>
        <Text style={[type.bodyStrong, { color: colors.text }]}>
          {maskAmounts(item.text, hidden)}
        </Text>
        {f.purpose ? (
          <Text style={[type.small, { color: colors.textMuted }]}>
            {t('maya.confirm.for', { purpose: String(f.purpose) })}
          </Text>
        ) : null}
        {f.new_person && f.person_name ? (
          <Text style={[type.small, { color: colors.textMuted }]}>
            {t('maya.confirm.newPerson', { who: String(f.person_name) })}
          </Text>
        ) : null}

        {state === 'open' && !editing ? (
          <View style={styles.chips}>
            <PillButton
              label={t('mq.yes')}
              onPress={() => onYes()}
              solid
              testID="maya-yes"
            />
            <PillButton label={t('mq.no')} onPress={onNo} testID="maya-no" />
            <Pressable
              onPress={() => setEditing(true)}
              accessibilityRole="button"
              accessibilityLabel={t('mq.change')}
              hitSlop={8}
              style={styles.linkBtn}
              testID="maya-change"
            >
              <Text style={[type.bodyStrong, { color: colors.accent }]}>
                {t('mq.change')}
              </Text>
            </Pressable>
          </View>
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
            <View style={styles.chips}>
              <PillButton
                label={t('maya.confirm.saveChanged')}
                onPress={saveChanged}
                solid
                testID="maya-save-changed"
              />
              <PillButton
                label={t('common.cancel')}
                onPress={() => setEditing(false)}
              />
            </View>
          </View>
        ) : null}

        {state === 'saving' ? (
          <View
            style={[styles.row, styles.center]}
            accessibilityLiveRegion="polite"
          >
            <ActivityIndicator color={colors.accent} />
            <Text style={[type.small, styles.mlS, { color: colors.textMuted }]}>
              {t('maya.confirm.saving')}
            </Text>
          </View>
        ) : null}
        {state === 'saved' ? (
          <View style={styles.chips}>
            <Text
              style={[type.bodyStrong, styles.savedText, { color: colors.moneyIn }]}
              accessibilityLiveRegion="polite"
            >
              {t('maya.confirm.saved')}
            </Text>
            {item.savedTxId ? (
              <PillButton
                label={t('maya.confirm.open')}
                onPress={() => onOpen(item.savedTxId!)}
              />
            ) : null}
          </View>
        ) : null}
        {state === 'cancelled' ? (
          <Text style={[type.small, styles.mtS, { color: colors.textMuted }]}>
            {t('maya.confirm.cancelled')}
          </Text>
        ) : null}
        {state === 'expired' ? (
          <Text style={[type.small, styles.mtS, { color: colors.warning }]}>
            {t('maya.confirm.expired')}
          </Text>
        ) : null}
        {state === 'failed' ? (
          <View style={styles.chips}>
            <Text style={[type.small, styles.savedText, { color: colors.warning }]}>
              {t('maya.confirm.failed')}
            </Text>
            <PillButton
              label={t('mq.retry')}
              onPress={() => onYes()}
              testID="maya-yes-retry"
            />
          </View>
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
    <View testID="maya-review-bar" style={styles.reviewBar}>
      <Text style={[type.bodyStrong, { color: colors.accent }]}>
        {t('maya.review.progress', { i, n: review.items.length })}
      </Text>
      <View style={styles.chips}>
        <PillButton
          label={t('maya.review.skip')}
          onPress={onSkip}
          testID="maya-review-skip"
        />
        <PillButton
          label={t('maya.review.stopBtn')}
          onPress={onStop}
          testID="maya-review-stop"
        />
      </View>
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
      gap: spacing.sm,
      marginTop: spacing.md,
    },
    pill: {
      minHeight: 36,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pillSolid: { backgroundColor: c.accent },
    pillOutline: {
      borderWidth: 1,
      borderColor: c.borderStrong,
      backgroundColor: c.surface,
    },
    pillOff: { opacity: 0.4 },
    linkBtn: { minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.sm },
    reviewBar: { marginTop: spacing.lg, alignItems: 'center' },
    savedText: { alignSelf: 'center' },
    faint: { opacity: 0.55 },
    statusSlot: {
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: 3,
      borderRadius: radii.pill,
      backgroundColor: c.surface2,
    },
    dot: { width: 7, height: 7, borderRadius: 4 },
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
      backgroundColor: c.name === 'pearl' ? c.surface2 : c.surface3,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 16,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    bubbleError: { borderWidth: 1, borderColor: c.warning },
    mic: {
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
      backgroundColor: c.accent,
      borderRadius: 20,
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
      borderWidth: 1,
      borderColor: c.hairlineGold,
      backgroundColor: c.surface2,
    },
    suggestion: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.hairlineGold,
      backgroundColor: c.surface,
    },
  });
