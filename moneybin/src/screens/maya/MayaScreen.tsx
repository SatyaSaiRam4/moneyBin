/**
 * Maya — the voice-first money helper. Replaces "Ask"; the `Ask` route opens this screen too, so
 * old links ({ question }) still work.
 *
 * Big gold mic (Listening / Thinking / Speaking, "🎤 Microphone is on"), Stop, tap-to-interrupt,
 * text input, history, suggested commands, confirmation cards, "Review pending payments".
 * Everything from the old Ask screen stays: consent details, "Things we noticed", server
 * suggestions, citations, disclaimer, New chat, history resume, offline / not-switched-on notes.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import type { AiCitation, AiInsight } from '../../api/types';
import {
  BigActionButton,
  Card,
  MayaAvatar,
  Icon,
  InfoNote,
  MoreOptions,
  PlainEmptyState,
  QueryView,
  Screen,
  SectionHeader,
  Skeleton,
  TAB_BAR_SPACE,
} from '../../components';
import type { StringKey } from '../../i18n';
import { mayaPrefs } from '../../maya/prefs';
import { initialUtterance, type MayaParams } from '../../maya/trigger';
import { getVoiceEngine } from '../../maya/voiceEngine';
import { mayaBus } from '../../native/wakeWord';
import { shouldShowMayaTour } from './firstRun';
import { useNav } from '../../navigation/NavContext';
import { useData } from '../../state/DataContext';
import { usePrefs, useT } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useMutate, useQuery } from '../../state/useQuery';
import {
  MIN_TOUCH,
  radii,
  spacing,
  type,
  useStyles,
  useTheme,
} from '../../theme';
import type { Palette } from '../../theme';
import { formatPaise } from '../../utils/money';
import {
  AI_CONSENT_VERSION,
  AI_FACTS,
  AI_NEVER_SENT,
  AI_SENT,
  Bullets,
  maskAmounts,
} from '../ai/aiShared';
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

const LOCAL_SUGGESTIONS: StringKey[] = [
  'maya.sugg.today',
  'maya.sugg.month',
  'maya.sugg.review',
  'maya.sugg.cash',
  'maya.sugg.owe',
  'maya.sugg.people',
];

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
  const [simpleOnly, setSimpleOnly] = useState(false);
  const suggestions = useQuery(a => a.getAiSuggestions(), [aiAllowed]);
  const insights = useQuery(a => a.getAiInsights(), []);
  const [text, setText] = useState('');
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [allowing, setAllowing] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const started = useRef(false);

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
  });
  const vp = mayaPrefs(prefs.maya);
  // future: a tour for new users (see firstRun.ts); nothing is drawn yet
  const showTour = shouldShowMayaTour();
  const tourHook = showTour;
  if (tourHook) {
    // the tour is not built yet
  }
  const { items, phase, review } = maya;
  const hidden = prefs.privacyMode;
  const demo = api?.mode === 'demo';

  // wake the server while the user is still deciding what to say (Render free plan cold start)
  useEffect(() => {
    maya.warmup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  // "Hey Maya" heard by the listener while this screen is open: start a turn
  useEffect(() => {
    mayaBus.setWakeHandler(() => maya.runner.dispatch({ type: 'WAKE_DETECTED' }));
    return () => mayaBus.setWakeHandler(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maya.runner]);

  // resume the most recent conversation (unless opened with a fresh utterance / payment)
  useEffect(() => {
    let alive = true;
    const fresh = !!initialUtterance(params) || !!params?.transactionId;
    if (fresh || !api) {
      setHistoryLoaded(true);
      return;
    }
    api
      .getAiHistory()
      .then(list => {
        if (!alive || !list.length) {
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
      .catch(() => undefined)
      .finally(() => alive && setHistoryLoaded(true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  // opened with something to do: a wake-trigger utterance, an old Ask question, "about this payment"
  useEffect(() => {
    if (!historyLoaded || started.current || consents.loading) {
      return;
    }
    started.current = true;
    if (params?.transactionId && api) {
      maya.setContextTxId(params.transactionId);
      api
        .getTransaction(params.transactionId)
        .then(tx => {
          const u = initialUtterance(params);
          if (u) {
            maya.handleUtterance(u);
          } else {
            maya.say(
              t('maya.payment.hello', { amount: formatPaise(tx.amount_paise) }),
            );
            if (params.listen && vp.enabled) {
              maya.startListening('notification'); // "Ask Maya" on the payment notification
            }
          }
        })
        .catch(() => undefined);
      return;
    }
    const u = initialUtterance(params);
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
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyLoaded, consents.loading]);

  useEffect(() => {
    const h = setTimeout(
      () => scrollRef.current?.scrollToEnd({ animated: true }),
      50,
    );
    return () => clearTimeout(h);
  }, [items.length, phase]);

  const allow = async () => {
    setAllowing(true);
    const r = await mutate(
      a =>
        a.setConsent({
          scope: 'ai',
          granted: true,
          version: AI_CONSENT_VERSION,
        }),
      {
        success: t('ask.allowed'),
      },
    );
    setAllowing(false);
    if (r) {
      consents.reload();
    }
  };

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

  const openInsight = (i: AiInsight) => {
    const a = i.action;
    if (!a) {
      return;
    }
    if (a.type === 'person' && a.id) {
      nav.push('PersonDetail', { id: a.id });
    } else if (a.type === 'review') {
      nav.push('Review');
    } else if (a.type === 'plan') {
      nav.push('Recurring');
    } else {
      nav.push('Reports');
    }
  };

  const empty = historyLoaded && items.length === 0;
  const busy = phase !== 'idle';
  const unavailable = suggestions.data && !suggestions.data.available;
  const showConsent = consents.data && !aiAllowed && !simpleOnly;
  const tryList = useMemo(() => {
    const local = LOCAL_SUGGESTIONS.map(k => t(k));
    const server = aiAllowed ? suggestions.data?.items ?? [] : [];
    return [...local, ...server.filter(s => !local.includes(s))].slice(0, 9);
  }, [aiAllowed, suggestions.data, t]);

  return (
    <Screen
      back
      guide={{ key: 'maya' }}
      title={t('ask.title')}
      subtitle={demo ? t('maya.subDemo') : t('maya.sub')}
      scroll={false}
      tabBarSpace={false}
      right={
        items.length ? (
          <Pressable
            onPress={maya.reset}
            accessibilityRole="button"
            accessibilityLabel={t('maya.newA11y')}
            style={styles.newChat}
            hitSlop={6}
            testID="ask-new"
          >
            <Text style={[type.bodyStrong, { color: colors.goldLight }]}>
              {t('maya.new')}
            </Text>
          </Pressable>
        ) : null
      }
    >
      <KeyboardAvoidingView
        style={[styles.flex, styles.chatBg]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {showConsent ? (
            <Card variant="gold" style={styles.mtS}>
              <Text style={styles.gateTitle} accessibilityRole="header">
                {t('maya.consent.head')}
              </Text>
              <Text style={[type.body, { color: colors.text }]}>
                {t('maya.consent.body')}
              </Text>
              {demo ? (
                <Text
                  style={[type.body, styles.mtS, { color: colors.textMuted }]}
                >
                  {t('ask.gate.demo')}
                </Text>
              ) : (
                <Text
                  style={[type.body, styles.mtS, { color: colors.textMuted }]}
                >
                  {t('maya.consent.freeTier')}
                </Text>
              )}
              <BigActionButton
                glyph="✓"
                label={t('maya.consent.allow')}
                hint={t('ask.allowHint')}
                onPress={allow}
                loading={allowing}
                style={styles.mtL}
                testID="ai-allow"
              />
              <BigActionButton
                label={t('maya.consent.simple')}
                variant="secondary"
                onPress={() => setSimpleOnly(true)}
                style={styles.mtS}
                testID="ai-not-now"
              />
              <MoreOptions label={t('maya.consent.what')} testID="ask-facts">
                <SectionHeader title={t('ask.sentTitle')} />
                <Bullets items={AI_SENT} marker="↑" />
                <SectionHeader title={t('ask.neverTitle')} />
                <Bullets items={AI_NEVER_SENT} marker="✕" tone="muted" />
                <SectionHeader title={t('ask.factsTitle')} />
                <Bullets items={AI_FACTS} marker="✓" tone="muted" />
                <Text style={styles.fine}>{t('ask.fine')}</Text>
              </MoreOptions>
            </Card>
          ) : null}

          {aiAllowed && unavailable ? (
            <InfoNote tone="warning" text={t('ask.offServer')} />
          ) : null}

          {empty ? (
            <>
              <View style={styles.hero}>
                <MayaAvatar state={phase} size={88} />
              </View>
              <Card style={styles.mtS}>
                <Text style={[type.body, { color: colors.text }]}>
                  {t('maya.greeting')}
                </Text>
              </Card>
              <BigActionButton
                label={t('maya.reviewEntry')}
                hint={t('maya.reviewEntrySub')}
                variant="secondary"
                onPress={() =>
                  maya.handleUtterance(
                    t('maya.reviewEntry').replace(/^✅\s*/, ''),
                  )
                }
                style={styles.mtS}
                testID="maya-review-entry"
              />
              <SectionHeader title={t('ask.noticed')} />
              <QueryView query={insights} skeleton={<Skeleton height={84} />}>
                {list =>
                  list.length ? (
                    <View>
                      {list.map(i => (
                        <Card
                          key={i.id}
                          style={styles.insight}
                          onPress={i.action ? () => openInsight(i) : undefined}
                          accessibilityLabel={`${i.title}. ${maskAmounts(
                            i.body,
                            hidden,
                          )}`}
                        >
                          <View style={styles.flex}>
                            <Text style={styles.insightTitle}>{i.title}</Text>
                            <Text
                              style={[type.small, { color: colors.textMuted }]}
                            >
                              {maskAmounts(i.body, hidden)}
                            </Text>
                          </View>
                          {i.action ? (
                            <Icon
                              name="chevronRight"
                              size={12}
                              color={colors.textMuted}
                            />
                          ) : null}
                        </Card>
                      ))}
                    </View>
                  ) : (
                    <PlainEmptyState
                      glyph="🔎"
                      title={t('ask.noticedNone')}
                      body={t('ask.noticedNoneBody')}
                    />
                  )
                }
              </QueryView>
            </>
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

          {maya.waking ? (
            <InfoNote tone="gold" text={t('maya.waking')} />
          ) : null}
          {phase === 'listening' && maya.partial ? (
            <Text
              style={[type.body, styles.mtS, { color: colors.textMuted }]}
              accessibilityLiveRegion="polite"
            >
              “{maya.partial}”
            </Text>
          ) : null}
          {!historyLoaded ? <Skeleton height={60} /> : null}

          {__DEV__ ? <DebugPanel timings={maya.timings} /> : null}
        </ScrollView>

        <View
          style={[
            styles.composer,
            { paddingBottom: TAB_BAR_SPACE - spacing.lg + insets.bottom },
          ]}
        >
          {!online ? (
            <Text
              style={[type.caption, styles.offline, { color: colors.warning }]}
            >
              {t('maya.err.offline')}
            </Text>
          ) : null}
          {!busy && !review && empty ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
              keyboardShouldPersistTaps="handled"
              testID="maya-suggestions"
            >
              {tryList.slice(0, 4).map(s => (
                <Pressable
                  key={s}
                  onPress={() => maya.handleUtterance(s)}
                  accessibilityRole="button"
                  accessibilityLabel={t('maya.trySay', { q: s })}
                  style={({ pressed }) => [
                    styles.suggestion,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[type.body, { color: colors.text }]}>{s}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <MayaStatus
            phase={phase}
            micOn={maya.micOn}
            convState={maya.convState}
            conversation={vp.conversation}
          />
          <View style={styles.inputRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t('maya.input.placeholder')}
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
            {busy ? (
              <Pressable
                onPress={maya.stopAll}
                accessibilityRole="button"
                accessibilityLabel={t('maya.stopA11y')}
                style={({ pressed }) => [
                  styles.stop,
                  pressed && styles.pressed,
                ]}
                testID="maya-stop"
              >
                <Text style={[type.button, { color: colors.text }]}>
                  {t('maya.stop')}
                </Text>
              </Pressable>
            ) : null}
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
                <Icon name="arrowUp" size={22} color={colors.onGold} />
              </Pressable>
            ) : (
              <MicButton phase={phase} onPress={maya.listen} />
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    chatBg: { backgroundColor: c.surface2 },
    scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
    mtL: { marginTop: spacing.xl },
    mtS: { marginTop: spacing.sm },
    hero: { alignItems: 'center', marginTop: spacing.lg },
    gateTitle: { ...type.heading, color: c.text, marginBottom: spacing.sm },
    fine: { ...type.caption, color: c.textMuted, marginTop: spacing.md },
    newChat: {
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.md,
      justifyContent: 'center',
      borderRadius: radii.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.hairlineGold,
    },
    chips: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingBottom: spacing.sm,
      gap: spacing.sm,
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
    pressed: { opacity: 0.7 },
    insight: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.sm,
    },
    insightTitle: {
      fontFamily: type.serif,
      fontSize: 17,
      lineHeight: 22,
      color: c.text,
      marginBottom: 2,
    },
    composer: {
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
      backgroundColor: c.surface,
    },
    offline: { marginBottom: spacing.xs },
    stop: {
      minHeight: MIN_TOUCH,
      marginLeft: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.hairlineGold,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inputRow: { flexDirection: 'row', alignItems: 'flex-end' },
    input: {
      ...type.body,
      flex: 1,
      color: c.text,
      minHeight: MIN_TOUCH + 4,
      maxHeight: 120,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.md,
      borderRadius: radii.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borderStrong,
      backgroundColor: c.surface,
    },
    send: {
      width: MIN_TOUCH + 4,
      height: MIN_TOUCH + 4,
      borderRadius: (MIN_TOUCH + 4) / 2,
      marginLeft: spacing.sm,
      backgroundColor: c.gold,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    sendOff: { opacity: 0.4 },
  });
