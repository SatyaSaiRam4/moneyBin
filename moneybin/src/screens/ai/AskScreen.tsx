import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import type { AiCitation, AiInsight, AiMessage, UUID } from '../../api/types';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  InfoNote,
  QueryView,
  Screen,
  SectionHeader,
  Skeleton,
  TAB_BAR_SPACE,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { usePrefs } from '../../state/PrefsContext';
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
import { formatPaise, MASK } from '../../utils/money';
import {
  AI_CONSENT_VERSION,
  AI_FACTS,
  AI_NEVER_SENT,
  AI_SENT,
  aiErrorKind,
  aiErrorText,
  Bullets,
  maskAmounts,
} from './aiShared';

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: AiCitation[];
  disclaimer?: string;
  failed?: boolean;
}

const toItem = (m: AiMessage): ChatItem => ({
  id: m.id,
  role: m.role,
  content: m.content,
  citations: m.citations ?? [],
});

/** "Ask MoneyTrack" — evidence-based assistant (Google Gemini on the server, canned in demo). */
export function AskScreen({ params }: { params?: { question?: string } }) {
  const consents = useQuery(api => api.listConsents(), []);
  const granted = !!consents.data?.find(c => c.scope === 'ai')?.granted;
  return (
    <QueryView query={consents} skeleton={<AskSkeleton />}>
      {() =>
        granted ? <Chat initialQuestion={params?.question} /> : <ConsentGate />
      }
    </QueryView>
  );
}

function AskSkeleton() {
  return (
    <Screen back title="Ask MoneyTrack" eyebrow="Assistant">
      <Skeleton height={120} />
    </Screen>
  );
}

// ---------------- consent gate ----------------
export function ConsentGate({ onAllowed }: { onAllowed?: () => void }) {
  const nav = useNav();
  const mutate = useMutate();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { api } = useSession();
  const [busy, setBusy] = useState(false);
  const allow = async () => {
    setBusy(true);
    const r = await mutate(
      a =>
        a.setConsent({
          scope: 'ai',
          granted: true,
          version: AI_CONSENT_VERSION,
        }),
      { success: 'AI assistant allowed' },
    );
    setBusy(false);
    if (r) {
      onAllowed?.();
    }
  };
  return (
    <Screen back title="Ask MoneyTrack" eyebrow="Before you start">
      <Card variant="gold">
        <View style={styles.medal}>
          <Text style={[type.heading, { color: colors.gold }]}>✦</Text>
        </View>
        <Text style={styles.gateTitle} accessibilityRole="header">
          Answers from your own records
        </Text>
        <Text style={[type.body, { color: colors.textMuted }]}>
          Ask things like “How much did I spend on food this month?” The
          assistant uses Google Gemini to understand your question and word the
          answer.
          {api?.mode === 'demo'
            ? ' In demo mode nothing leaves your phone — answers come from sample data.'
            : ''}
        </Text>
      </Card>

      <SectionHeader title="Sent to Google Gemini" />
      <Card>
        <Bullets items={AI_SENT} marker="↑" />
      </Card>

      <SectionHeader title="Never sent" />
      <Card>
        <Bullets items={AI_NEVER_SENT} marker="✕" tone="muted" />
      </Card>

      <SectionHeader title="How it behaves" />
      <Card>
        <Bullets items={AI_FACTS} marker="✓" tone="muted" />
      </Card>

      <Button
        label="Allow AI assistant"
        onPress={allow}
        loading={busy}
        style={styles.mtL}
        accessibilityHint="Records your consent. You can withdraw it in Settings, AI assistant."
      />
      <Button
        label="Not now"
        variant="ghost"
        onPress={nav.pop}
        style={styles.mtS}
      />
      <Text style={styles.fine}>
        You can withdraw this any time in Settings → AI assistant. Withdrawing
        stops new questions; insights stay on-device calculations.
      </Text>
    </Screen>
  );
}

// ---------------- chat ----------------
function Chat({ initialQuestion }: { initialQuestion?: string }) {
  const nav = useNav();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { api, online } = useSession();
  const { prefs } = usePrefs();
  const suggestions = useQuery(a => a.getAiSuggestions(), []);
  const insights = useQuery(a => a.getAiInsights(), []);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [conversationId, setConversationId] = useState<UUID | undefined>();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const askedInitial = useRef(false);

  // Resume the most recent conversation.
  useEffect(() => {
    let alive = true;
    api
      ?.getAiHistory()
      .then(list => {
        if (!alive || !list.length) {
          return;
        }
        const last = list[list.length - 1].conversation_id;
        setConversationId(last);
        setItems(list.filter(m => m.conversation_id === last).map(toItem));
      })
      .catch(() => undefined)
      .finally(() => alive && setHistoryLoaded(true));
    return () => {
      alive = false;
    };
  }, [api]);

  const ask = useCallback(
    async (q: string) => {
      const question = q.trim();
      if (!question || sending || !api) {
        return;
      }
      setText('');
      setSending(true);
      const local: ChatItem = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: question,
        citations: [],
      };
      setItems(prev => [...prev, local]);
      try {
        const r = await api.askAi(question, conversationId);
        setConversationId(r.conversation_id);
        setItems(prev => [
          ...prev,
          {
            id: r.message_id,
            role: 'assistant',
            content: r.answer,
            citations: r.citations,
            disclaimer: r.disclaimer,
          },
        ]);
      } catch (e) {
        setItems(prev => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            content: aiErrorText(e),
            citations: [],
            failed: true,
          },
        ]);
        if (aiErrorKind(e) === 'consent') {
          suggestions.reload();
        }
      } finally {
        setSending(false);
      }
    },
    [api, conversationId, sending, suggestions],
  );

  useEffect(() => {
    if (initialQuestion && historyLoaded && !askedInitial.current) {
      askedInitial.current = true;
      ask(initialQuestion);
    }
  }, [initialQuestion, historyLoaded, ask]);

  useEffect(() => {
    const t = setTimeout(
      () => scrollRef.current?.scrollToEnd({ animated: true }),
      50,
    );
    return () => clearTimeout(t);
  }, [items.length, sending]);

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

  const unavailable = suggestions.data && !suggestions.data.available;
  const empty = historyLoaded && items.length === 0;

  return (
    <Screen
      back
      title="Ask MoneyTrack"
      eyebrow={
        api?.mode === 'demo'
          ? 'Assistant · demo answers'
          : 'Assistant · Google Gemini'
      }
      scroll={false}
      tabBarSpace={false}
      right={
        items.length ? (
          <Pressable
            onPress={() => {
              setItems([]);
              setConversationId(undefined);
            }}
            accessibilityRole="button"
            accessibilityLabel="Start a new conversation"
            style={styles.newChat}
            hitSlop={6}
          >
            <Text style={[type.caption, { color: colors.gold }]}>New chat</Text>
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
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {unavailable ? (
            <InfoNote
              tone="warning"
              text="The assistant isn't switched on for this server yet. Insights below still work."
            />
          ) : null}

          {empty ? (
            <>
              <SectionHeader title="Insights" />
              <QueryView query={insights} skeleton={<Skeleton height={84} />}>
                {list =>
                  list.length ? (
                    <View>
                      {list.map(i => (
                        <InsightCard
                          key={i.id}
                          insight={i}
                          hidden={prefs.privacyMode}
                          onPress={i.action ? () => openInsight(i) : undefined}
                        />
                      ))}
                    </View>
                  ) : (
                    <EmptyState
                      compact
                      title="No insights yet"
                      body="Add or capture a few payments and they'll appear here."
                    />
                  )
                }
              </QueryView>
            </>
          ) : null}

          {items.map(m =>
            m.role === 'user' ? (
              <View key={m.id} style={styles.userRow}>
                <View style={styles.userBubble}>
                  <Text style={[type.body, { color: colors.text }]}>
                    {maskAmounts(m.content, prefs.privacyMode)}
                  </Text>
                </View>
              </View>
            ) : (
              <AnswerCard
                key={m.id}
                item={m}
                hidden={prefs.privacyMode}
                onCitation={openCitation}
              />
            ),
          )}

          {sending ? (
            <View
              style={styles.thinking}
              accessibilityLiveRegion="polite"
              accessibilityLabel="Checking your records"
            >
              <ActivityIndicator color={colors.gold} size="small" />
              <Text
                style={[type.small, styles.mlS, { color: colors.textMuted }]}
              >
                Checking your records…
              </Text>
            </View>
          ) : null}

          {!historyLoaded ? <Skeleton height={60} /> : null}

          {!sending && (empty || items.length < 2) ? (
            <>
              <SectionHeader title="Try asking" />
              {suggestions.error && !suggestions.data ? (
                <ErrorState
                  compact
                  error={suggestions.error}
                  onRetry={suggestions.reload}
                />
              ) : (
                <View style={styles.chips}>
                  {(suggestions.data?.items ?? []).map(s => (
                    <Pressable
                      key={s}
                      onPress={() => ask(s)}
                      accessibilityRole="button"
                      accessibilityLabel={`Ask: ${s}`}
                      style={({ pressed }) => [
                        styles.suggestion,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[type.small, { color: colors.goldLight }]}>
                        {s}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </>
          ) : null}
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
              Offline — questions need a connection.
            </Text>
          ) : null}
          <View style={styles.inputRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Ask about your money…"
              placeholderTextColor={colors.textFaint}
              style={styles.input}
              maxLength={500}
              multiline
              accessibilityLabel="Your question"
              onSubmitEditing={() => ask(text)}
              submitBehavior="blurAndSubmit"
              returnKeyType="send"
              editable={!sending}
              testID="ai-input"
            />
            <Pressable
              onPress={() => ask(text)}
              disabled={!text.trim() || sending || !online}
              accessibilityRole="button"
              accessibilityLabel="Send question"
              accessibilityState={{
                disabled: !text.trim() || sending || !online,
              }}
              style={[
                styles.send,
                (!text.trim() || sending || !online) && styles.sendOff,
              ]}
            >
              <Icon name="arrowUp" size={18} color={colors.onGold} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function AnswerCard({
  item,
  hidden,
  onCitation,
}: {
  item: ChatItem;
  hidden: boolean;
  onCitation: (c: AiCitation) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <Card variant={item.failed ? 'flat' : 'gold'} style={styles.answer}>
      <Text style={styles.answerHeading} accessibilityRole="header">
        {item.failed ? 'Couldn’t answer' : 'From your records'}
      </Text>
      <Text
        style={[
          type.body,
          { color: item.failed ? colors.warning : colors.text },
        ]}
        selectable
      >
        {maskAmounts(item.content, hidden)}
      </Text>
      {item.citations.length ? (
        <View style={styles.citeWrap}>
          <Text style={[type.label, { color: colors.textFaint }]}>
            Evidence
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
                  accessibilityLabel={`Open ${c.type}: ${
                    hidden ? c.label : label
                  }`}
                  style={({ pressed }) => [
                    styles.cite,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[type.caption, { color: colors.gold }]}>
                    {c.type === 'person'
                      ? '◉ '
                      : c.type === 'transaction'
                      ? '₹ '
                      : '▤ '}
                  </Text>
                  <Text
                    style={[type.caption, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      {item.disclaimer ? (
        <Text
          style={[type.caption, styles.disclaimer, { color: colors.textFaint }]}
        >
          {item.disclaimer}
        </Text>
      ) : null}
    </Card>
  );
}

function InsightCard({
  insight,
  hidden,
  onPress,
}: {
  insight: AiInsight;
  hidden: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const accent =
    insight.tone === 'warning'
      ? colors.warning
      : insight.tone === 'positive'
      ? colors.moneyIn
      : colors.gold;
  const body = maskAmounts(insight.body, hidden);
  return (
    <Card
      style={styles.insight}
      onPress={onPress}
      accessibilityLabel={`${insight.title}. ${body}`}
    >
      <View style={[styles.insightRule, { backgroundColor: accent }]} />
      <View style={styles.flex}>
        <Text style={styles.insightTitle}>{insight.title}</Text>
        <Text style={[type.small, { color: colors.textMuted }]}>{body}</Text>
      </View>
      {onPress ? (
        <Icon name="chevronRight" size={12} color={colors.textMuted} />
      ) : null}
    </Card>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
    mtL: { marginTop: spacing.xl },
    mtS: { marginTop: spacing.sm },
    mlS: { marginLeft: spacing.sm },
    medal: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.hairlineGold,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.md,
    },
    gateTitle: { ...type.heading, color: c.text, marginBottom: spacing.sm },
    fine: {
      ...type.caption,
      color: c.textFaint,
      textAlign: 'center',
      marginTop: spacing.md,
    },
    newChat: {
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.md,
      justifyContent: 'center',
      borderRadius: radii.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.hairlineGold,
    },
    userRow: { alignItems: 'flex-end', marginTop: spacing.lg },
    userBubble: {
      maxWidth: '86%',
      backgroundColor: c.goldMuted,
      borderRadius: radii.lg,
      borderBottomRightRadius: radii.sm / 2,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    answer: { marginTop: spacing.md },
    answerHeading: {
      fontFamily: type.serif,
      fontSize: 17,
      lineHeight: 22,
      color: c.gold,
      marginBottom: spacing.sm,
    },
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
      minHeight: 36,
      maxWidth: '100%',
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.hairlineGold,
      backgroundColor: c.surface2,
    },
    disclaimer: { marginTop: spacing.md },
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
    thinking: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: spacing.lg,
    },
    insight: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.sm,
    },
    insightRule: {
      width: 3,
      alignSelf: 'stretch',
      borderRadius: 2,
      marginRight: spacing.md,
    },
    insightTitle: {
      fontFamily: type.serif,
      fontSize: 16,
      lineHeight: 21,
      color: c.text,
      marginBottom: 2,
    },
    composer: {
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
      backgroundColor: c.bg,
    },
    offline: { marginBottom: spacing.xs },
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
      borderRadius: radii.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.hairlineGold,
      backgroundColor: c.surface,
    },
    send: {
      width: MIN_TOUCH + 4,
      height: MIN_TOUCH + 4,
      borderRadius: (MIN_TOUCH + 4) / 2,
      marginLeft: spacing.sm,
      backgroundColor: c.gold,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendOff: { opacity: 0.4 },
  });
