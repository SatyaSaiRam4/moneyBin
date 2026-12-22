/**
 * Maya's controller: one place that runs a turn end to end.
 *
 *   mic (on-device STT) -> local intent router (no network) -> [backend Maya if needed] -> reply -> TTS
 *
 * States: idle | listening | thinking | speaking. Tapping the mic while Maya speaks stops her
 * (barge-in) and listens. Stop cancels everything; a late backend reply after Stop is ignored.
 */
import { currentCaptureState } from '../../services/captureState';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Vibration } from 'react-native';
import type { Api } from '../../api/Api';
import { ApiError } from '../../api/client';
import type {
  MayaChanges,
  MayaChoice,
  MayaConfirmMeta,
  MayaFallbackReason,
  MayaProposal,
  MayaStt,
} from '../../api/mayaTypes';
import type { AiCitation, UUID } from '../../api/types';
import { translate, type Lang, type StringKey, type Vars } from '../../i18n';
import {
  answerReview,
  currentItem,
  startReview,
  type ReviewItem,
  type ReviewState,
} from '../../maya/reviewSession';
import { offlineBlock } from '../../maya/offline';
import { routeIntent, type MayaIntent } from '../../maya/router';
import { StageTimer, formatTimings, type Timings } from '../../maya/timings';
import { speechToText } from '../../native/speechToText';
import { wakeWord } from '../../native/wakeWord';
import {
  ConversationRunner,
  type HeardMeta,
} from '../../maya/conversationRunner';
import { isListening, type ConvSource } from '../../maya/conversation';
import { mayaPrefs, type MayaPrefs } from '../../maya/prefs';
import { spokenText } from '../../maya/spokenText';
import { getVoiceEngine } from '../../maya/voiceEngine';
import { isAppLocked, onLockChange } from '../../state/lockState';
import type { useNav } from '../../navigation/NavContext';
import type { RouteName, TabKey } from '../../navigation/routes';
import { addDaysToKey, formatDate, istDayKey } from '../../utils/date';
import { uuid } from '../../utils/id';
import { formatPaise } from '../../utils/money';

export type { ConvState } from '../../maya/conversation';

type ConvModelState = import('../../maya/conversation').ConvState;

export type MayaPhase = 'idle' | 'listening' | 'thinking' | 'speaking';

export type ProposalState =
  | 'open'
  | 'saving'
  | 'saved'
  | 'cancelled'
  | 'expired'
  | 'failed';

export interface MayaItem {
  id: string;
  role: 'user' | 'maya';
  text: string;
  citations?: AiCitation[];
  proposal?: MayaProposal;
  proposalState?: ProposalState;
  /** idempotency key for the Yes of this card (kept across retries) */
  proposalKey?: string;
  savedTxId?: string;
  fallback?: string[];
  /** tappable answers to a question Maya asked (two people with that name, which amount...) */
  choices?: { label: string; value: unknown }[];
  choiceSlot?: MayaChoice['slot'];
  /** the original words, sent again with the chosen answer */
  choiceText?: string;
  /** error with an optional retry of the same text */
  error?: boolean;
  retryText?: string;
  consentNeeded?: boolean;
  openSettings?: boolean;
  /** offer "Allow online listening" (this phone has no offline pack for the language) */
  allowOnline?: boolean;
  /** offer "Install voice" (no voice for this language on the phone) */
  installVoice?: boolean;
  undo?: () => Promise<void> | void;
}

/** How sure the phone's recogniser was, in the shape the server expects (it also sends other guesses). */
function toMayaStt(h?: HeardMeta): MayaStt | undefined {
  if (!h || (h.confidence === undefined && !h.alternatives?.length)) {
    return undefined;
  }
  return {
    confidence: h.confidence,
    alternatives: (h.alternatives ?? []).map(a =>
      typeof a === 'string'
        ? { text: a }
        : (a as { text: string; confidence?: number }),
    ),
  };
}

const TAB_FOR: Partial<Record<RouteName, TabKey>> = {
  Home: 'home',
  Transactions: 'transactions',
  People: 'people',
  Plan: 'plan',
  Settings: 'settings',
};

export interface MayaDeps {
  api: Api | null;
  lang: Lang;
  privacyMode: boolean;
  updatePrefs: (p: { language?: Lang; privacyMode?: boolean }) => void;
  nav: Pick<ReturnType<typeof useNav>, 'push' | 'switchTab'>;
  aiAllowed: boolean;
  online: boolean;
  /** Settings → Maya (voice); defaults when omitted */
  voice?: Partial<MayaPrefs>;
  /** Called after any money change so lists refresh. */
  onDataChanged?: () => void;
  /** Saves the "ai" consent (the one-tap "Allow" sheet). Resolves true when it was saved. */
  grantConsent?: () => Promise<boolean>;
  now?: () => Date;
  /** Delay before "One moment…" (ms). */
  oneMomentMs?: number;
}

const FALLBACK_KEY: Record<MayaFallbackReason, StringKey> = {
  unavailable: 'maya.err.unavailable',
  unreachable: 'maya.err.unavailable',
  limit: 'maya.err.limit',
  timeout: 'maya.err.timeout',
};

const OFFLINE_SUGGESTIONS: StringKey[] = [
  'maya.sugg.today',
  'maya.sugg.review',
  'maya.sugg.cash',
  'maya.sugg.people',
];

export function proposalQuestion(
  p: MayaProposal,
  t: (k: StringKey, v?: Vars) => string,
  money: (paise: number) => string,
): string {
  const f = p.fields;
  const amount = money(Number(f.amount_paise ?? 0));
  const who = f.person_name ?? '';
  switch (p.kind) {
    case 'create_cash_transaction':
      if (f.direction === 'in') {
        return who
          ? t('maya.confirm.cashIn', { amount, who })
          : t('maya.confirm.cashInNoOne', { amount });
      }
      return who
        ? t('maya.confirm.cashOut', { amount, who })
        : t('maya.confirm.cashOutNoOne', { amount });
    case 'add_due':
      return f.direction === 'receivable'
        ? t('maya.confirm.dueIn', { amount, who })
        : t('maya.confirm.dueOut', { amount, who });
    case 'create_person':
      return t('maya.confirm.person', { who });
    default:
      // correct / link: the server's own sentence (it names the exact payment)
      return `${t('maya.confirm.check')} ${p.summary}`;
  }
}

export function useMaya(deps: MayaDeps) {
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const [phase, setPhase] = useState<MayaPhase>('idle');
  const [micOn, setMicOn] = useState(false);
  const [partial, setPartial] = useState('');
  const [items, setItems] = useState<MayaItem[]>([]);
  const [conversationId, setConversationId] = useState<UUID | undefined>();
  const [review, setReview] = useState<ReviewState | null>(null);
  const reviewRef = useRef<ReviewState | null>(null);
  const [timings, setTimings] = useState<Timings>({});
  const [warm, setWarm] = useState(false);
  const [waking, setWaking] = useState(false);
  /** the reply is slower than ~1.5 s: the status pill says "One moment…" */
  const [moment, setMoment] = useState(false);
  /** a turn that needs the AI is waiting for the one-tap "Allow" */
  const [consentAsk, setConsentAsk] = useState<{
    text: string;
    choice?: MayaChoice;
    stt?: HeardMeta;
  } | null>(null);
  // a ref as well as state: the first utterance of a notification-opened Maya runs from the closure of the very first
  // render, which must still see the payment it was opened about
  const contextTxIdRef = useRef<string | undefined>(undefined);
  const [, setContextState] = useState<string | undefined>();
  const setContextTxId = useCallback((id: string | undefined) => {
    contextTxIdRef.current = id;
    setContextState(id);
  }, []);
  const [convState, setConvState] = useState<ConvModelState>('IDLE');
  const turnRef = useRef(0);
  /** bumps on every stop / barge-in: a turn that started before it must not speak any more */
  const speechEpochRef = useRef(0);
  const turnEpochRef = useRef(0);
  const lastReplyRef = useRef('');
  /** when Maya last finished speaking: a spoken "yes" right after it may be her own voice */
  const speechEndedAtRef = useRef(0);
  /** ms since Maya last stopped speaking (undefined if she has not spoken yet / long ago) */
  const speechEndedAgo = () =>
    speechEndedAtRef.current
      ? Date.now() - speechEndedAtRef.current
      : undefined;
  const noVoiceShownRef = useRef(false);
  const runnerRef = useRef<ConversationRunner | null>(null);
  const latest = useRef<Record<string, (...a: never[]) => unknown>>({});
  const voiceTurnRef = useRef(false);
  const busyRef = useRef(false);
  const warmRef = useRef(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const t = useCallback(
    (k: StringKey, v?: Vars) => translate(depsRef.current.lang, k, v),
    [],
  );
  const money = useCallback((p: number) => formatPaise(p), []);

  const push = useCallback((item: Omit<MayaItem, 'id'>) => {
    const id = uuid();
    setItems(prev => [...prev, { id, ...item }]);
    return id;
  }, []);

  const patchItem = useCallback((id: string, patch: Partial<MayaItem>) => {
    setItems(prev => prev.map(i => (i.id === id ? { ...i, ...patch } : i)));
  }, []);

  // ---------------- speaking ----------------
  const speak = useCallback(async (text: string, timer?: StageTimer) => {
    const d = depsRef.current;
    const v = mayaPrefs(d.voice);
    if (!voiceTurnRef.current || !text || !v.speak) {
      return;
    }
    if (speechEpochRef.current !== turnEpochRef.current) {
      return; // the user stopped / interrupted this turn: say nothing more
    }
    const spoken = spokenText(text, d.lang, {
      locked: isAppLocked(),
      privacyMode: d.privacyMode,
    });
    if (!spoken) {
      return;
    }
    const turn = turnRef.current;
    lastReplyRef.current = text;
    if (runnerRef.current) {
      runnerRef.current.model = { ...runnerRef.current.model, lastReply: text };
    }
    setPhase('speaking');
    runnerRef.current?.dispatch({ type: 'SPEAK_START' });
    timer?.start('tts_ms');
    const r = await getVoiceEngine().speak(spoken, d.lang, {
      voice: v.voice[d.lang],
      rate: v.rate,
      pitch: v.pitch,
      allowNetwork: !v.offlineVoiceOnly,
    });
    timer?.end('tts_ms');
    speechEndedAtRef.current = Date.now();
    if (timer) {
      setTimings({ ...timer.values });
    }
    if (!r.spoken && r.reason === 'no-voice' && !noVoiceShownRef.current) {
      noVoiceShownRef.current = true;
      setItems(prev => [
        ...prev,
        {
          id: uuid(),
          role: 'maya',
          text: translate(d.lang, 'mv.err.noVoice'),
          installVoice: true,
        },
      ]);
    }
    if (turnRef.current === turn) {
      setPhase(p => (p === 'speaking' ? 'idle' : p));
    }
  }, []);

  const say = useCallback(
    (text: string, extra: Partial<MayaItem> = {}, timer?: StageTimer) => {
      push({ role: 'maya', text, ...extra });
      return speak(text, timer);
    },
    [push, speak],
  );

  // ---------------- review walkthrough ----------------
  const askReviewItem = useCallback(
    (s: ReviewState, timer?: StageTimer) => {
      const cur = currentItem(s);
      if (!cur) {
        const done = Object.values(s.handled).filter(
          v => v === 'answered',
        ).length;
        reviewRef.current = null;
        setReview(null);
        return say(
          s.stopped
            ? t('maya.review.stopped')
            : t('maya.review.done', { n: done, total: s.items.length }),
          {},
          timer,
        );
      }
      const vars = {
        amount: money(cur.amount_paise),
        who: cur.who ?? t('maya.review.someone'),
        date: formatDate(cur.date),
      };
      return say(
        t(
          cur.direction === 'in' ? 'maya.review.askIn' : 'maya.review.askOut',
          vars,
        ),
        {},
        timer,
      );
    },
    [money, say, t],
  );

  const startReviewWalk = useCallback(
    async (timer?: StageTimer) => {
      const api = depsRef.current.api;
      if (!api) {
        return;
      }
      const page = await api.listTransactions({
        needs_review: true,
        limit: 50,
      });
      if (!page.items.length) {
        return say(t('maya.review.none'), {}, timer);
      }
      const list: ReviewItem[] = page.items.map(x => ({
        id: x.id,
        amount_paise: x.amount_paise,
        direction: x.direction,
        who: x.person_name ?? x.counterparty_raw ?? null,
        date: x.occurred_at,
        note: x.note,
      }));
      const s = startReview(list);
      reviewRef.current = s;
      setReview(s);
      return askReviewItem(s, timer);
    },
    [askReviewItem, say, t],
  );

  /** Apply an answer to EXACTLY the payment that was asked about. */
  const answerReviewItem = useCallback(
    async (askedId: string, text: string, timer?: StageTimer) => {
      const s = reviewRef.current;
      if (!s) {
        return;
      }
      const { state, action } = answerReview(s, askedId, text);
      reviewRef.current = state;
      setReview(state);
      if (action.type === 'purpose') {
        try {
          await depsRef.current.api?.updateTransaction(action.txId, {
            note: action.purpose,
            needs_review: false,
          });
          depsRef.current.onDataChanged?.();
          push({
            role: 'maya',
            text: t('maya.review.saved', { purpose: action.purpose }),
          });
        } catch {
          push({ role: 'maya', text: t('maya.confirm.failed'), error: true });
        }
      } else if (action.type === 'skip') {
        push({ role: 'maya', text: t('maya.review.skipped') });
      }
      if (action.type !== 'ignored') {
        await askReviewItem(state, timer);
      }
    },
    [askReviewItem, push, t],
  );

  // ---------------- local intents ----------------
  const spendFor = useCallback(
    async (period: 'today' | 'yesterday' | 'month') => {
      const api = depsRef.current.api!;
      const today = istDayKey((depsRef.current.now ?? (() => new Date()))());
      const from =
        period === 'today'
          ? today
          : period === 'yesterday'
          ? addDaysToKey(today, -1)
          : `${today.slice(0, 8)}01`;
      const to = period === 'yesterday' ? from : today;
      const r = await api.getReport({ from, to, group_by: 'category' });
      return r.expense_paise;
    },
    [],
  );

  const runLocal = useCallback(
    async (intent: MayaIntent, timer: StageTimer): Promise<void> => {
      const d = depsRef.current;
      switch (intent.type) {
        case 'stop':
          await getVoiceEngine().stop();
          setPhase('idle');
          return;
        case 'language': {
          d.updatePrefs({ language: intent.lang });
          depsRef.current = { ...depsRef.current, lang: intent.lang };
          return say(translate(intent.lang, 'maya.lang.changed'), {}, timer);
        }
        case 'privacy':
          d.updatePrefs({ privacyMode: intent.on });
          return say(
            t(intent.on ? 'maya.privacy.on' : 'maya.privacy.off'),
            {},
            timer,
          );
        case 'navigate': {
          await say(t('maya.opening'), {}, timer);
          const tab = TAB_FOR[intent.screen as RouteName];
          if (tab) {
            d.nav.switchTab(tab);
          } else {
            (d.nav.push as (n: RouteName) => void)(intent.screen as RouteName);
          }
          return;
        }
        case 'spend': {
          timer.start('backend_ms');
          const paise = await spendFor(intent.period);
          timer.end('backend_ms');
          const amount = money(paise);
          return say(
            t(`maya.spend.${intent.period}` as StringKey, { amount }),
            {},
            timer,
          );
        }
        case 'needsReview': {
          timer.start('backend_ms');
          const page = await d.api!.listTransactions({
            needs_review: true,
            limit: 1,
          });
          timer.end('backend_ms');
          const n = page.total ?? page.items.length;
          return say(
            n === 0
              ? t('maya.review.none')
              : n === 1
              ? t('maya.review.count.one')
              : t('maya.review.count.other', { n }),
            {},
            timer,
          );
        }
        case 'reviewWalkthrough':
          return startReviewWalk(timer);
        case 'greeting':
          return say(t('maya.greeting'), {}, timer);
        case 'addCash': {
          timer.start('backend_ms');
          const action = await d.api!.mayaPropose({
            kind: 'create_cash_transaction',
            args: {
              amount_rupees: intent.amountPaise / 100,
              direction: intent.direction,
              person_name: intent.person,
              purpose: intent.purpose,
            },
            conversation_id: conversationId,
          });
          timer.end('backend_ms');
          const q = proposalQuestion(action, t, money);
          return say(
            q,
            { proposal: action, proposalState: 'open', proposalKey: uuid() },
            timer,
          );
        }
      }
    },
    [conversationId, money, say, spendFor, startReviewWalk, t],
  );

  // ---------------- backend turn ----------------
  const errorItem = useCallback(
    (e: unknown, retryText?: string): Omit<MayaItem, 'id'> => {
      if (e instanceof ApiError) {
        if (e.status === 403) {
          return {
            role: 'maya',
            text: t('maya.consent.needed'),
            consentNeeded: true,
          };
        }
        if (e.isOffline) {
          return {
            role: 'maya',
            text:
              e.code === 'timeout'
                ? t('maya.err.timeout')
                : t('maya.err.offline'),
            error: true,
            retryText,
          };
        }
      }
      return {
        role: 'maya',
        text: t('maya.err.other'),
        error: true,
        retryText,
      };
    },
    [t],
  );

  const runBackend = useCallback(
    async (
      text: string,
      timer: StageTimer,
      turn: number,
      stt?: HeardMeta,
      choice?: MayaChoice,
    ) => {
      const d = depsRef.current;
      // No consent check here: the server answers simple things (totals, lists, "open reports") without
      // the AI and only says 403 when a turn would really reach the model. Then we ask, once, with one button.
      setPhase('thinking');
      runnerRef.current?.dispatch({ type: 'THINKING' });
      const slow = setTimeout(() => {
        if (turnRef.current !== turn) {
          return;
        }
        setMoment(true);
        if (!warmRef.current) {
          setWaking(true);
        }
        if (voiceTurnRef.current && mayaPrefs(d.voice).speak) {
          getVoiceEngine().speak(t('maya.oneMoment'), depsRef.current.lang, {
            voice: mayaPrefs(d.voice).voice[depsRef.current.lang],
            rate: mayaPrefs(d.voice).rate,
            pitch: mayaPrefs(d.voice).pitch,
          });
        }
      }, d.oneMomentMs ?? 1500);
      timer.start('backend_ms');
      try {
        const r = await d.api!.mayaChat({
          text,
          conversation_id: conversationId,
          lang: d.lang,
          context: contextTxIdRef.current
            ? { transaction_id: contextTxIdRef.current }
            : undefined,
          client_turn_id: uuid(),
          stt: toMayaStt(stt),
          choice,
          capture_state: await currentCaptureState(),
        });
        timer.end('backend_ms');
        timer.set('tool_ms', r.timings?.tool_ms);
        timer.set('llm_ms', r.timings?.llm_ms);
        if (turnRef.current !== turn) {
          return; // the user pressed Stop
        }
        warmRef.current = true;
        setWarm(true);
        setConversationId(r.conversation_id);
        if (!r.reply && !r.fallback && !r.proposals.length && !r.navigate) {
          await say(t('mq.cantDo'), {}, timer);
          return;
        }
        if (r.fallback) {
          await say(
            t(FALLBACK_KEY[r.fallback.reason]),
            {
              fallback: OFFLINE_SUGGESTIONS.map(k => t(k)),
            },
            timer,
          );
          return;
        }
        if (r.proposals.length) {
          for (const p of r.proposals) {
            push({
              role: 'maya',
              text: proposalQuestion(p, t, money),
              proposal: p,
              proposalState: 'open',
              proposalKey: uuid(),
            });
          }
        }
        await say(
          r.reply,
          {
            citations: r.citations,
            ...(r.clarification?.choices?.length
              ? {
                  choices: r.clarification.choices,
                  choiceSlot: r.clarification.slot as MayaChoice['slot'],
                  choiceText: text,
                }
              : {}),
          },
          timer,
        );
        // an action for the app itself that the server understood (language, privacy, stop)
        if (r.command?.type === 'language') {
          d.updatePrefs({ language: r.command.lang });
          depsRef.current = { ...depsRef.current, lang: r.command.lang };
        } else if (r.command?.type === 'privacy') {
          d.updatePrefs({ privacyMode: r.command.on });
        } else if (r.command?.type === 'stop') {
          runnerRef.current?.dispatch({ type: 'STOP' });
        }
        if (r.navigate?.screen) {
          const screen = r.navigate.screen as RouteName;
          const tab = TAB_FOR[screen];
          if (tab) {
            d.nav.switchTab(tab);
          } else {
            (d.nav.push as (n: RouteName) => void)(screen);
          }
        }
      } catch (e) {
        timer.end('backend_ms');
        if (turnRef.current === turn) {
          if (e instanceof ApiError && e.status === 403) {
            setConsentAsk({ text, choice, stt }); // ask once; "Allow" runs this same turn again
          } else {
            push(errorItem(e, text));
          }
        }
      } finally {
        clearTimeout(slow);
        setWaking(false);
        setMoment(false);
      }
    },
    [conversationId, errorItem, money, push, say, t],
  );

  // ---------------- one turn ----------------
  const handleUtterance = useCallback(
    async (
      raw: string,
      opts: { voice?: boolean; sttMs?: number; stt?: HeardMeta } = {},
    ) => {
      const text = raw.trim();
      if (!text || busyRef.current) {
        return;
      }
      busyRef.current = true;
      const turn = ++turnRef.current;
      voiceTurnRef.current = !!opts.voice;
      turnEpochRef.current = speechEpochRef.current;
      const timer = new StageTimer();
      timer.set('stt_ms', opts.sttMs);
      push({ role: 'user', text });
      try {
        const rs = reviewRef.current;
        const cur = rs ? currentItem(rs) : null;
        if (rs && cur) {
          // the answer belongs to the payment that is being asked about right now
          await answerReviewItem(cur.id, text, timer);
          return;
        }
        timer.start('router_ms');
        const intent = routeIntent(text);
        timer.end('router_ms');
        const blocked = offlineBlock(intent, depsRef.current.online);
        if (blocked) {
          // offline policy (src/maya/offline.ts): say plainly what needs internet; never guess or show stale totals
          await say(
            t(blocked as StringKey),
            { fallback: OFFLINE_SUGGESTIONS.map(k => t(k)) },
            timer,
          );
          return;
        }
        if (intent) {
          try {
            await runLocal(intent, timer);
          } catch (e) {
            push(errorItem(e, text));
          }
          return;
        }
        if (!depsRef.current.online) {
          await say(
            t('maya.err.offline'),
            {
              fallback: OFFLINE_SUGGESTIONS.map(k => t(k)),
            },
            timer,
          );
          return;
        }
        await runBackend(text, timer, turn, opts.stt);
      } finally {
        setTimings({ ...timer.values });
        if (__DEV__) {
          // timings only, never the words
          console.log(`[maya] ${formatTimings(timer.values)}`);
        }
        busyRef.current = false;
        setPhase(p => (p === 'thinking' ? 'idle' : p));
      }
    },
    [answerReviewItem, errorItem, push, runBackend, runLocal, say, t],
  );

  // ---------------- microphone: one controller (src/maya/conversation.ts) ----------------
  const errorKey = (code: string): StringKey | null =>
    code === 'PERMISSION_BLOCKED'
      ? 'mv.err.micBlocked'
      : code === 'PERMISSION_DENIED'
      ? 'mv.err.micDenied'
      : code === 'UNAVAILABLE'
      ? 'mv.err.noRecognizer'
      : code === 'LANG_UNAVAILABLE'
      ? 'mv.err.noPack'
      : code === 'NETWORK'
      ? 'mv.err.network'
      : code === 'BUSY'
      ? 'mv.err.busy'
      : 'mv.err.failed';

  /** Tap on the mic: start / "I'm done" / interrupt (see conversation.ts for every case). */
  const listen = useCallback(async () => {
    runnerRef.current?.dispatch({ type: 'TAP' });
  }, []);

  /** Open listening from an entry point (app bar, tile, assistant, wake word, notification). */
  const startListening = useCallback((source: ConvSource) => {
    if (isAppLocked()) {
      return; // never open the microphone behind the lock screen
    }
    runnerRef.current?.dispatch({ type: 'START', source });
  }, []);

  /** Stop button: stop listening, speaking, and ignore any reply still on its way. */
  const stopAll = useCallback(async () => {
    speechEpochRef.current += 1;
    turnRef.current += 1;
    busyRef.current = false;
    runnerRef.current?.dispatch({ type: 'STOP' });
    await Promise.all([speechToText.cancel(), getVoiceEngine().stop()]);
    setMicOn(false);
    setPartial('');
    setWaking(false);
    setPhase('idle');
  }, []);

  // ---------------- confirmation cards ----------------
  const confirm = useCallback(
    async (itemId: string, changes?: MayaChanges, meta?: MayaConfirmMeta) => {
      const item = itemsRef.current.find(i => i.id === itemId);
      const api = depsRef.current.api;
      if (!item?.proposal || !api) {
        return;
      }
      const key = item.proposalKey ?? uuid();
      runnerRef.current?.dispatch({ type: 'CONFIRM_RESOLVED' });
      patchItem(itemId, { proposalState: 'saving', proposalKey: key });
      try {
        const done = await api.mayaConfirm(
          item.proposal.id,
          key,
          changes,
          meta,
        );
        patchItem(itemId, {
          proposalState: 'saved',
          savedTxId: done.result?.transaction_id,
        });
        depsRef.current.onDataChanged?.();
        voiceTurnRef.current = true;
        await speak(t('maya.confirm.savedSay'));
      } catch (e) {
        const gone = e instanceof ApiError && e.status === 410;
        if (
          e instanceof ApiError &&
          e.status === 409 &&
          e.code === 'needs_tap'
        ) {
          // the server was not sure the spoken "yes" was the person: ask for a tap on the card
          patchItem(itemId, { proposalState: 'open' });
          push({ role: 'maya', text: t('mv.say.requireTap') });
          return;
        }
        patchItem(itemId, { proposalState: gone ? 'expired' : 'failed' });
      }
    },
    [patchItem, push, speak, t],
  );

  /** The user tapped one of Maya's answer buttons: ask again with the original words + that answer. */
  const pickChoice = useCallback(
    async (item: MayaItem, choice: { label: string; value: unknown }) => {
      if (!item.choiceText || !item.choiceSlot || busyRef.current) {
        return;
      }
      busyRef.current = true;
      const turn = ++turnRef.current;
      voiceTurnRef.current = false;
      const timer = new StageTimer();
      push({ role: 'user', text: choice.label });
      try {
        await runBackend(item.choiceText, timer, turn, undefined, {
          slot: item.choiceSlot,
          value: choice.value,
        });
      } finally {
        busyRef.current = false;
      }
    },
    [push, runBackend],
  );

  const decline = useCallback(
    async (itemId: string) => {
      const item = itemsRef.current.find(i => i.id === itemId);
      runnerRef.current?.dispatch({ type: 'CONFIRM_RESOLVED' });
      patchItem(itemId, { proposalState: 'cancelled' });
      if (item?.proposal) {
        depsRef.current.api
          ?.mayaCancel(item.proposal.id)
          .catch(() => undefined);
      }
      push({ role: 'maya', text: t('maya.confirm.cancelledSay') });
    },
    [patchItem, push, t],
  );

  const skipReview = useCallback(() => {
    const cur = reviewRef.current ? currentItem(reviewRef.current) : null;
    if (cur) {
      push({ role: 'user', text: t('maya.review.skip') });
      return answerReviewItem(cur.id, 'skip');
    }
  }, [answerReviewItem, push, t]);

  const stopReview = useCallback(() => {
    const cur = reviewRef.current ? currentItem(reviewRef.current) : null;
    if (cur) {
      return answerReviewItem(cur.id, 'stop');
    }
  }, [answerReviewItem]);

  const reset = useCallback(() => {
    turnRef.current += 1;
    setItems([]);
    setConversationId(undefined);
    reviewRef.current = null;
    setReview(null);
  }, []);

  /** The one "Allow" button: save the consent, then run the waiting turn again. */
  const allowConsent = useCallback(async () => {
    const ask = consentAsk;
    if (!ask) {
      return;
    }
    const ok = await depsRef.current.grantConsent?.().catch(() => false);
    setConsentAsk(null);
    if (!ok) {
      return;
    }
    busyRef.current = true;
    const turn = ++turnRef.current;
    voiceTurnRef.current = false;
    try {
      await runBackend(ask.text, new StageTimer(), turn, ask.stt, ask.choice);
    } finally {
      busyRef.current = false;
      setPhase(p => (p === 'thinking' ? 'idle' : p));
    }
  }, [consentAsk, runBackend]);

  const dismissConsent = useCallback(() => {
    if (consentAsk) {
      setConsentAsk(null);
      push({ role: 'maya', text: t('maya.consent.needed') });
    }
  }, [consentAsk, push, t]);

  const warmup = useCallback(() => {
    depsRef.current.api
      ?.mayaWarmup()
      .then(() => {
        warmRef.current = true;
        setWarm(true);
      })
      .catch(() => undefined);
  }, []);

  // ---------------- the runner (created once; ports read the latest callbacks) ----------------
  latest.current = {
    handleUtterance,
    confirm,
    decline,
    reset,
    say,
  } as never;
  if (!runnerRef.current) {
    const L = () =>
      latest.current as unknown as {
        handleUtterance: typeof handleUtterance;
        confirm: typeof confirm;
        decline: typeof decline;
        reset: typeof reset;
      };
    const openCard = () =>
      [...itemsRef.current]
        .reverse()
        .find(i => i.proposal && i.proposalState === 'open');
    const sayKey = async (key: StringKey) => {
      voiceTurnRef.current = true;
      turnEpochRef.current = speechEpochRef.current;
      const text = translate(depsRef.current.lang, key);
      await speak(text);
    };
    runnerRef.current = new ConversationRunner({
      listen: async o => {
        await getVoiceEngine().stop();
        const d = depsRef.current;
        const v = mayaPrefs(d.voice);
        const subs = [
          speechToText.onPartial(e => setPartial(e.text)),
          speechToText.onState(e => {
            if (e.state === 'ready' || e.state === 'speech-start') {
              setMicOn(true);
            }
          }),
        ];
        setPartial('');
        setMicOn(true);
        try {
          Vibration.vibrate(12); // a quiet tick: "I am listening"
        } catch {
          // no vibrator: fine
        }
        try {
          if (o.retry) {
            await speechToText.cancel(); // fresh recogniser
          }
          const r = await speechToText.listen(d.lang, {
            // Telugu and Hindi voice packs are rarely on the phone: use the phone first, then Google's online recogniser.
            mode: v.onlineListening || d.lang !== 'en' ? 'auto' : 'offline',
            autoDetect: v.autoLanguage,
          });
          return {
            text: r.text,
            confidence: r.confidence,
            alternatives: r.alternatives,
          };
        } finally {
          subs.forEach(x => x.remove());
          setPartial('');
        }
      },
      stopListening: () => speechToText.stop(),
      cancelListening: () => speechToText.cancel(),
      stopSpeech: async () => {
        speechEpochRef.current += 1;
        await getVoiceEngine().stop();
      },
      invalidateTurn: () => {
        speechEpochRef.current += 1;
        turnRef.current += 1;
        busyRef.current = false;
        setWaking(false);
      },
      process: async (text, meta) => {
        busyRef.current = false;
        await L().handleUtterance(text, { voice: true, stt: meta });
        await new Promise<void>(res => setTimeout(res, 0)); // let the new cards land in itemsRef
        return { confirm: !!openCard(), spoke: voiceTurnRef.current };
      },
      replayLast: async () => {
        if (lastReplyRef.current) {
          await sayText(lastReplyRef.current);
        }
      },
      say: what =>
        sayKey(
          what === 'ack'
            ? 'mv.say.ack'
            : what === 'reprompt'
            ? 'mv.say.reprompt'
            : 'mv.say.requireTap',
        ),
      confirm: async (yes, heard) => {
        const c = openCard();
        if (c) {
          await (yes
            ? L().confirm(c.id, undefined, {
                source: 'voice',
                // always a different turn than the one that made the card
                clientTurnId: `v-${uuid()}`,
                mayaSpeechEndedMsAgo: speechEndedAgo(),
                sttConfidence: heard?.confidence,
              })
            : L().decline(c.id));
        }
      },
      cancelProposal: () => {
        const c = openCard();
        if (c) {
          L().decline(c.id);
        }
      },
      chime: () => undefined,
      showError: code => {
        const key = errorKey(code);
        if (key) {
          setItems(prev => [
            ...prev,
            {
              id: uuid(),
              role: 'maya',
              text: translate(depsRef.current.lang, key),
              error: true,
              openSettings: code === 'PERMISSION_BLOCKED',
              allowOnline: code === 'LANG_UNAVAILABLE',
            },
          ]);
        }
      },
      clearContext: () => L().reset(),
      micHold: on => {
        wakeWord.hold(on);
      },
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: h => clearTimeout(h as ReturnType<typeof setTimeout>),
      now: () => Date.now(),
    });
  }
  const runner = runnerRef.current;

  // speaking a fixed sentence (repeat): same guards as every reply
  async function sayText(text: string) {
    voiceTurnRef.current = true;
    turnEpochRef.current = speechEpochRef.current;
    await speak(text);
  }

  useEffect(() => {
    const v = mayaPrefs(deps.voice);
    runner.setConfig({
      conversation: v.conversation,
      inactivityMs: Math.max(4, v.inactivitySec) * 1000,
    });
  }, [deps.voice, runner]);

  // the screen mirrors the controller: mic indicator, listening phase, state name
  useEffect(() => {
    const off = runner.subscribe(m => {
      setConvState(m.state);
      setMicOn(isListening(m.state));
      if (isListening(m.state)) {
        setPhase('listening');
      } else if (
        m.state === 'IDLE' ||
        m.state === 'CANCELLED' ||
        m.state === 'ERROR'
      ) {
        setPartial('');
        setPhase(p => (p === 'listening' ? 'idle' : p));
      }
    });
    const offLock = onLockChange(l => {
      if (l) {
        runner.dispatch({ type: 'STOP' }); // locked: stop listening and speaking at once
      }
    });
    const offCall = getVoiceEngine().onInterrupted(() =>
      runner.dispatch({ type: 'INTERRUPTED' }),
    );
    return () => {
      off();
      offLock();
      offCall.remove();
    };
  }, [runner]);

  // account change / logout: drop everything (conversation, queue, pending card context)
  const apiKey = deps.api;
  const firstApi = useRef(true);
  useEffect(() => {
    if (firstApi.current) {
      firstApi.current = false;
      return;
    }
    runner.dispatch({ type: 'LOGOUT' });
  }, [apiKey, runner]);

  useEffect(
    () => () => {
      runner.dispose();
      speechToText.cancel();
      getVoiceEngine().stop();
      wakeWord.hold(false);
    },
    [runner],
  );

  return {
    phase,
    micOn,
    partial,
    items,
    setItems,
    review,
    timings,
    warm,
    waking,
    moment,
    consentAsk,
    allowConsent,
    dismissConsent,
    conversationId,
    setConversationId,
    setContextTxId,
    listen,
    startListening,
    convState,
    runner,
    lastReply: lastReplyRef,
    stopAll,
    handleUtterance,
    startReviewWalk,
    skipReview,
    stopReview,
    confirm,
    decline,
    pickChoice,
    reset,
    warmup,
    say,
    openSettings: () => Linking.openSettings().catch(() => undefined),
  };
}

export type MayaController = ReturnType<typeof useMaya>;
