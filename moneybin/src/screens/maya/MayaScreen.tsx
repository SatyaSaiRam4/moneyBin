/**
 * Maya — the voice-first money helper. The `Ask` route opens this screen too, so old links
 * ({ question }) still work.
 *
 * First open is never blocked: with `listen` the microphone starts at once (no waiting for the
 * history, the consent or the server), the permission prompt continues into listening by itself, and
 * the AI consent is asked only at the moment a turn really needs it (one compact sheet, one button).
 * Empty state: Maya, one line, four example chips. Nothing else.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AiCitation } from '../../api/types';
import {
  BigActionButton,
  Icon,
  MayaAvatar,
  Screen,
  Sheet,
  TAB_BAR_SPACE,
} from '../../components';
import { mayaPrefs } from '../../maya/prefs';
import { initialUtterance, type MayaParams } from '../../maya/trigger';
import { warmMaya } from '../../maya/warm';
import { getVoiceEngine } from '../../maya/voiceEngine';
import { mayaBus } from '../../native/wakeWord';
import { useNav } from '../../navigation/NavContext';
import { useData } from '../../state/DataContext';
import { usePrefs, useT } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { radii, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { formatPaise } from '../../utils/money';
import { AI_CONSENT_VERSION } from '../ai/aiShared';
import {
  ConfirmCard,
  DebugPanel,
  MayaBubble,
  MayaStatus,
  MicButton,
  ReviewBar,
  UserBubble,
} from './MayaWidgets';
import { useMaya } from './useMaya';

/** The four example chips of the empty state: [label key, what is said when tapped]. */
export const EMPTY_CHIPS = [
  ['mq.chip.spent', 'maya.sugg.today'],
  ['mq.chip.owe', 'maya.sugg.owe'],
  ['mq.chip.add', 'mq.chip.add'],
  ['mq.chip.reports', 'mq.chip.reports'],
] as const;

export function MayaScreen({ params }: { params?: MayaParams }) {
  const nav = useNav();
  const t = useT();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { api, online } = useSession();
  const { prefs, update } = usePrefs();
  const { invalidate } = useData();
  const mutate = useMutate();
  const consents = useQuery(a => a.listConsents(), []);
  const aiAllowed = !!consents.data?.find(c => c.scope === 'ai')?.granted;
  const [text, setText] = useState('');
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const started = useRef(false);
  const itemsRef = useRef(0);

  const grantConsent = async () => {
    const r = await mutate(
      a =>
        a.setConsent({
          scope: 'ai',
          granted: true,
          version: AI_CONSENT_VERSION,
        }),
      { success: t('ask.allowed') },
    );
    if (r) {
      consents.reload();
    }
    return !!r;
  };

  const maya = useMaya({
    api,
    lang: prefs.language,
    privacyMode: prefs.privacyMode,
    updatePrefs: update,
    nav,
    aiAllowed,
    online,
    voice: prefs.maya,
    onDataChanged: invalidate,
    grantConsent,
  });
  const vp = mayaPrefs(prefs.maya);
  const { items, phase, review } = maya;
  itemsRef.current = items.length;
  const hidden = prefs.privacyMode;

  // Get everything ready the moment the screen opens (also done when the app opens): servers awake,
  // speech recogniser created, voice engine started.
  useEffect(() => {
    warmMaya(api, { voice: vp.enabled });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  // "Hey Maya" heard by the listener while this screen is open: start a turn
  useEffect(() => {
    mayaBus.setWakeHandler(() =>
      maya.runner.dispatch({ type: 'WAKE_DETECTED' }),
    );
    return () => mayaBus.setWakeHandler(null);
  }, [maya.runner]);

  // Opened with something to do: start AT ONCE. Nothing here waits for the network, the history or
  // the consent (they used to, which is why the first open felt dead).
  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    const u = initialUtterance(params);
    if (params?.transactionId && api) {
      maya.setContextTxId(params.transactionId);
      api
        .getTransaction(params.transactionId)
        .then(tx => {
          if (u) {
            maya.handleUtterance(u);
          } else {
            maya.say(
              t('maya.payment.hello', { amount: formatPaise(tx.amount_paise) }),
            );
          }
        })
        .catch(() => {
          // the payment is not on the server (yet) or there is no network: never send a context that cannot be
          // checked; Maya simply starts as a normal conversation
          maya.setContextTxId(undefined);
          if (u) {
            maya.handleUtterance(u);
          }
        });
      if (params.listen && vp.enabled && !u) {
        maya.startListening('notification');
      }
      return;
    }
    if (u) {
      maya.handleUtterance(u, { voice: params?.source === 'wake' });
    } else if (params?.listen && vp.enabled) {
      maya.startListening(
        params.source === 'wake'
          ? 'wake'
          : params.source === 'assist' ||
            params.source === 'tile' ||
            params.source === 'shortcut' ||
            params.source === 'notification'
          ? params.source
          : 'screen',
      );
    } else if (api && !params?.listen) {
      // plain open (the tab): bring back the last chat in the background; never replaces a new one
      let alive = true;
      api
        .getAiHistory()
        .then(list => {
          if (!alive || !list.length || itemsRef.current > 0) {
            return;
          }
          const last = list[list.length - 1].conversation_id;
          maya.setConversationId(last);
          maya.setItems(
            list
              .filter(m => m.conversation_id === last)
              .map(m => ({
                id: m.id,
                role: m.role === 'user' ? 'user' : 'maya',
                text: m.content,
                citations: m.citations ?? [],
              })),
          );
        })
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const h = setTimeout(
      () => scrollRef.current?.scrollToEnd({ animated: true }),
      50,
    );
    return () => clearTimeout(h);
  }, [items.length, phase, maya.partial]);

  const send = (q: string) => {
    if (!q.trim()) {
      return;
    }
    setText('');
    maya.handleUtterance(q);
  };

  const openCitation = (c: AiCitation) => {
    if (c.type === 'transaction' && c.id) {
      nav.push('TransactionDetail', { id: c.id });
    } else if (c.type === 'person' && c.id) {
      nav.push('PersonDetail', { id: c.id });
    } else if (c.label === 'Budgets') {
      nav.push('Budgets');
    } else if (c.label === 'Recurring bills') {
      nav.push('Recurring');
    } else if (c.label === 'Safe to spend') {
      nav.push('SafeToSpend');
    } else {
      nav.push('Reports');
    }
  };

  const empty = items.length === 0 && !maya.partial;
  const listening = phase === 'listening';

  return (
    <Screen
      back
      title={t('ask.title')}
      scroll={false}
      tabBarSpace={false}
      right={
        items.length ? (
          <Pressable
            onPress={maya.reset}
            accessibilityRole="button"
            accessibilityLabel={t('maya.newA11y')}
            style={styles.newChat}
            hitSlop={8}
            testID="ask-new"
          >
            <Icon name="plus" size={18} color={colors.accent} />
          </Pressable>
        ) : null
      }
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={[styles.scroll, empty && styles.scrollEmpty]}
          keyboardShouldPersistTaps="handled"
        >
          {empty ? (
            <View style={styles.emptyWrap} testID="maya-empty">
              <Pressable
                onPress={maya.listen}
                accessibilityRole="button"
                accessibilityLabel={t('maya.mic.a11yTalk')}
                hitSlop={12}
                testID="maya-hero"
              >
                <MayaAvatar state={phase} size={96} />
              </Pressable>
              <Text style={styles.emptyLine} accessibilityRole="header">
                {t('mq.empty')}
              </Text>
              {online ? null : (
                <Text style={[type.small, styles.offlineLine]}>
                  {t('maya.err.offline')}
                </Text>
              )}
              <View style={styles.emptyChips} testID="maya-suggestions">
                {EMPTY_CHIPS.map(([label, say]) => (
                  <Pressable
                    key={label}
                    onPress={() => maya.handleUtterance(t(say))}
                    accessibilityRole="button"
                    accessibilityLabel={t(label)}
                    style={({ pressed }) => [
                      styles.chip,
                      pressed && styles.pressed,
                    ]}
                    testID={`maya-chip-${label}`}
                  >
                    <Text style={[type.body, { color: colors.text }]}>
                      {t(label)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {items.map(m =>
            m.role === 'user' ? (
              <UserBubble key={m.id} text={m.text} hidden={hidden} />
            ) : m.proposal ? (
              <ConfirmCard
                key={m.id}
                item={m}
                hidden={hidden}
                onYes={changes => maya.confirm(m.id, changes)}
                onNo={() => maya.decline(m.id)}
                onOpen={id => nav.push('TransactionDetail', { id })}
              />
            ) : (
              <MayaBubble
                key={m.id}
                item={m}
                hidden={hidden}
                onCitation={openCitation}
                onRetry={q => maya.handleUtterance(q)}
                onSuggestion={q => maya.handleUtterance(q)}
                onChoice={maya.pickChoice}
                onOpenSettings={maya.openSettings}
                onInstallVoice={() => getVoiceEngine().installVoiceData()}
                onAllowOnline={() => {
                  update({ maya: { ...prefs.maya, onlineListening: true } });
                  maya.startListening('screen');
                }}
              />
            ),
          )}

          {review && review.index < review.items.length && !review.stopped ? (
            <ReviewBar
              review={review}
              onSkip={maya.skipReview}
              onStop={maya.stopReview}
            />
          ) : null}

          {listening && maya.partial ? (
            <UserBubble text={maya.partial} hidden={hidden} faint />
          ) : null}

          {__DEV__ ? <DebugPanel timings={maya.timings} /> : null}
        </ScrollView>

        <View
          style={[
            styles.composer,
            { paddingBottom: TAB_BAR_SPACE - spacing.lg + insets.bottom },
          ]}
        >
          <MayaStatus
            phase={phase}
            micOn={maya.micOn}
            convState={maya.convState}
            conversation={vp.conversation}
            moment={maya.moment}
          />
          <View style={styles.pillBox}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t('mq.placeholder')}
              placeholderTextColor={colors.textFaint}
              style={styles.input}
              maxLength={500}
              multiline
              accessibilityLabel={t('maya.input.a11y')}
              onSubmitEditing={() => send(text)}
              submitBehavior="blurAndSubmit"
              returnKeyType="send"
              editable={phase !== 'thinking'}
              testID="ai-input"
            />
            {text.trim() ? (
              <Pressable
                onPress={() => send(text)}
                disabled={phase === 'thinking'}
                accessibilityRole="button"
                accessibilityLabel={t('maya.sendA11y')}
                accessibilityState={{ disabled: phase === 'thinking' }}
                style={[styles.send, phase === 'thinking' && styles.sendOff]}
                testID="ai-send"
              >
                <Icon name="arrowUp" size={20} color={colors.onAccent} />
              </Pressable>
            ) : (
              <MicButton phase={phase} onPress={maya.listen} />
            )}
          </View>
        </View>
      </KeyboardAvoidingView>

      <Sheet
        visible={!!maya.consentAsk}
        onClose={maya.dismissConsent}
        title={t('mq.consent.title')}
        footer={
          <BigActionButton
            label={t('mq.consent.allow')}
            onPress={maya.allowConsent}
            testID="ai-allow"
          />
        }
      >
        <Text style={[type.body, { color: colors.text }]}>
          {t('mq.consent.body')}
        </Text>
        <Text style={[type.small, styles.fine]}>{t('mq.consent.free')}</Text>
      </Sheet>
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
    scrollEmpty: { flexGrow: 1, justifyContent: 'center' },
    emptyWrap: { alignItems: 'center', paddingVertical: spacing.xxl },
    emptyLine: {
      ...type.heading,
      color: c.text,
      textAlign: 'center',
      marginTop: spacing.xl,
    },
    offlineLine: {
      color: c.warning,
      textAlign: 'center',
      marginTop: spacing.sm,
    },
    emptyChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: spacing.sm,
      marginTop: spacing.xl,
    },
    chip: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    fine: { color: c.textMuted, marginTop: spacing.md },
    pressed: { opacity: 0.7 },
    newChat: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20,
      backgroundColor: c.accentSoft,
    },
    composer: {
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.xs,
      backgroundColor: c.bg,
    },
    pillBox: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      borderRadius: 28,
      borderWidth: 1,
      borderColor: c.borderStrong,
      backgroundColor: c.surface,
      paddingLeft: spacing.lg,
      paddingRight: 4,
      paddingVertical: 4,
    },
    input: {
      ...type.body,
      flex: 1,
      color: c.text,
      minHeight: 44,
      maxHeight: 120,
      paddingTop: 10,
      paddingBottom: 10,
    },
    send: {
      width: 40,
      height: 40,
      borderRadius: 20,
      margin: 4,
      backgroundColor: c.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendOff: { opacity: 0.4 },
  });
