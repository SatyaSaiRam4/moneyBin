/**
 * Maya's controller: one place that runs a turn end to end.
 *
 *   mic (on-device STT) -> local intent router (no network) -> [backend Maya if needed] -> reply -> TTS
 *
 * States: idle | listening | thinking | speaking. Tapping the mic while Maya speaks stops her
 * (barge-in) and listens. Stop cancels everything; a late backend reply after Stop is ignored.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import type { Api } from '../../api/Api';
import { ApiError } from '../../api/client';
import type {
  MayaChanges,
  MayaFallbackReason,
  MayaProposal,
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
import { routeIntent, type MayaIntent } from '../../maya/router';
import { runShoppingCommand } from '../../maya/shoppingBridge';
import { StageTimer, formatTimings, type Timings } from '../../maya/timings';
import { SpeechError, speechToText } from '../../native/speechToText';
import { textToSpeech } from '../../native/textToSpeech';
import type { useNav } from '../../navigation/NavContext';
import type { RouteName, TabKey } from '../../navigation/routes';
import { addDaysToKey, formatDate, istDayKey } from '../../utils/date';
import { uuid } from '../../utils/id';
import { formatPaise } from '../../utils/money';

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
  /** error with an optional retry of the same text */
  error?: boolean;
  retryText?: string;
  consentNeeded?: boolean;
  openSettings?: boolean;
  undo?: () => Promise<void> | void;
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
  /** Called after any money change so lists refresh. */
  onDataChanged?: () => void;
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
  const [contextTxId, setContextTxId] = useState<string | undefined>();
  const turnRef = useRef(0);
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
    if (!voiceTurnRef.current || !text) {
      return;
    }
    const turn = turnRef.current;
    setPhase('speaking');
    timer?.start('tts_ms');
    await textToSpeech.speak(text, depsRef.current.lang);
    timer?.end('tts_ms');
    if (timer) {
      setTimings({ ...timer.values });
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
          await textToSpeech.stop();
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
        case 'shopping': {
          const res = await runShoppingCommand(intent.command);
          if (res) {
            return say(res.reply, { undo: res.undo }, timer);
          }
          await say(t('maya.shop.opening'), {}, timer);
          d.nav.push('SmartCart');
          return;
        }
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
    async (text: string, timer: StageTimer, turn: number) => {
      const d = depsRef.current;
      if (!d.aiAllowed) {
        push({
          role: 'maya',
          text: t('maya.consent.needed'),
          consentNeeded: true,
        });
        return;
      }
      setPhase('thinking');
      const slow = setTimeout(() => {
        if (turnRef.current !== turn) {
          return;
        }
        if (!warmRef.current) {
          setWaking(true);
        }
        if (voiceTurnRef.current) {
          textToSpeech.speak(t('maya.oneMoment'), depsRef.current.lang);
        }
      }, d.oneMomentMs ?? 1500);
      timer.start('backend_ms');
      try {
        const r = await d.api!.mayaChat({
          text,
          conversation_id: conversationId,
          lang: d.lang,
          context: contextTxId ? { transaction_id: contextTxId } : undefined,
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
        await say(r.reply, { citations: r.citations }, timer);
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
          push(errorItem(e, text));
        }
      } finally {
        clearTimeout(slow);
        setWaking(false);
      }
    },
    [contextTxId, conversationId, errorItem, money, push, say, t],
  );

  // ---------------- one turn ----------------
  const handleUtterance = useCallback(
    async (raw: string, opts: { voice?: boolean; sttMs?: number } = {}) => {
      const text = raw.trim();
      if (!text || busyRef.current) {
        return;
      }
      busyRef.current = true;
      const turn = ++turnRef.current;
      voiceTurnRef.current = !!opts.voice;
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
        await runBackend(text, timer, turn);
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

  // ---------------- microphone ----------------
  const listen = useCallback(async () => {
    if (phase === 'listening') {
      await speechToText.stop();
      return;
    }
    // barge-in: stop speaking first
    await textToSpeech.stop();
    turnRef.current += 1;
    setPartial('');
    setPhase('listening');
    const started = Date.now();
    const subs = [
      speechToText.onPartial(e => setPartial(e.text)),
      speechToText.onState(e =>
        setMicOn(e.state === 'ready' || e.state === 'speech-start'),
      ),
    ];
    setMicOn(true);
    let heard = '';
    try {
      heard = await speechToText.dictate(depsRef.current.lang);
    } catch (e) {
      const code = e instanceof SpeechError ? e.code : 'FAILED';
      const key: StringKey | null =
        code === 'CANCELLED'
          ? null
          : code === 'NO_MATCH'
          ? 'maya.err.noMatch'
          : code === 'PERMISSION_BLOCKED'
          ? 'maya.err.micBlocked'
          : code === 'PERMISSION_DENIED'
          ? 'maya.err.micDenied'
          : code === 'UNAVAILABLE'
          ? 'maya.err.noMic'
          : code === 'LANG_UNAVAILABLE'
          ? 'maya.err.langStt'
          : code === 'NETWORK'
          ? 'maya.err.network'
          : 'maya.err.other';
      if (key) {
        push({
          role: 'maya',
          text: t(key),
          error: true,
          openSettings: code === 'PERMISSION_BLOCKED',
        });
      }
    } finally {
      subs.forEach(s => s.remove());
      setMicOn(false);
      setPartial('');
      setPhase(p => (p === 'listening' ? 'idle' : p));
    }
    if (heard) {
      await handleUtterance(heard, {
        voice: true,
        sttMs: Date.now() - started,
      });
    }
  }, [handleUtterance, phase, push, t]);

  /** Stop button: stop listening, speaking, and ignore any reply still on its way. */
  const stopAll = useCallback(async () => {
    turnRef.current += 1;
    busyRef.current = false;
    await Promise.all([speechToText.cancel(), textToSpeech.stop()]);
    setMicOn(false);
    setPartial('');
    setWaking(false);
    setPhase('idle');
  }, []);

  // ---------------- confirmation cards ----------------
  const confirm = useCallback(
    async (itemId: string, changes?: MayaChanges) => {
      const item = itemsRef.current.find(i => i.id === itemId);
      const api = depsRef.current.api;
      if (!item?.proposal || !api) {
        return;
      }
      const key = item.proposalKey ?? uuid();
      patchItem(itemId, { proposalState: 'saving', proposalKey: key });
      try {
        const done = await api.mayaConfirm(item.proposal.id, key, changes);
        patchItem(itemId, {
          proposalState: 'saved',
          savedTxId: done.result?.transaction_id,
        });
        depsRef.current.onDataChanged?.();
        voiceTurnRef.current = true;
        await speak(t('maya.confirm.savedSay'));
      } catch (e) {
        const gone = e instanceof ApiError && e.status === 410;
        patchItem(itemId, { proposalState: gone ? 'expired' : 'failed' });
      }
    },
    [patchItem, speak, t],
  );

  const decline = useCallback(
    async (itemId: string) => {
      const item = itemsRef.current.find(i => i.id === itemId);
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

  const warmup = useCallback(() => {
    depsRef.current.api
      ?.mayaWarmup()
      .then(() => {
        warmRef.current = true;
        setWarm(true);
      })
      .catch(() => undefined);
  }, []);

  useEffect(
    () => () => {
      speechToText.cancel();
      textToSpeech.stop();
    },
    [],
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
    conversationId,
    setConversationId,
    setContextTxId,
    listen,
    stopAll,
    handleUtterance,
    startReviewWalk,
    skipReview,
    stopReview,
    confirm,
    decline,
    reset,
    warmup,
    say,
    openSettings: () => Linking.openSettings().catch(() => undefined),
  };
}

export type MayaController = ReturnType<typeof useMaya>;
