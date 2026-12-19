/**
 * Maya's conversation controller: ONE pure state machine for the whole voice loop.
 *
 *   IDLE ─tap/wake→ LISTENING ─heard→ PROCESSING ─→ THINKING ─→ SPEAKING ─→ FOLLOW_UP_LISTENING ─→ …
 *                                                         └─(card open)→ AWAITING_CONFIRMATION
 *   any ─stop word / Stop→ CANCELLED     any ─error→ ERROR     any ─logout→ IDLE (all context dropped)
 *
 * `step()` is pure: (state, event, config, now) → { state, effects }. The runner
 * (conversationRunner.ts) performs the effects (start the recogniser, stop the voice, call the brain,
 * timers). Tests cover every transition without a phone.
 */
import { stripWakeWord } from './trigger';
import { isEcho, voiceCommand, yesNo } from './voiceCommands';

export type ConvState =
  | 'IDLE'
  | 'WAKE_WORD_DETECTED'
  | 'LISTENING'
  | 'PROCESSING'
  | 'THINKING'
  | 'SPEAKING'
  | 'AWAITING_CONFIRMATION'
  | 'FOLLOW_UP_LISTENING'
  | 'ERROR'
  | 'CANCELLED';

export type ConvSource = 'tap' | 'wake' | 'assist' | 'tile' | 'shortcut' | 'notification' | 'screen';

export type ConvEvent =
  | { type: 'START'; source: ConvSource; conversation?: boolean }
  | { type: 'WAKE_DETECTED' }
  | { type: 'LISTEN_STARTED' }
  | { type: 'HEARD'; text: string }
  | { type: 'NO_SPEECH' }
  | { type: 'STT_ERROR'; code: string }
  | { type: 'THINKING' }
  | { type: 'SPEAK_START' }
  /** the brain finished this turn (spoken or not); confirm = a Yes/No card is waiting */
  | { type: 'TURN_DONE'; confirm: boolean; spoke: boolean }
  | { type: 'TAP' }
  | { type: 'STOP' }
  | { type: 'CONFIRM_RESOLVED' }
  | { type: 'INACTIVITY' }
  | { type: 'INTERRUPTED' }
  | { type: 'LOGOUT' };

export type ConvEffect =
  | { type: 'LISTEN'; retry?: boolean }
  | { type: 'STOP_LISTENING' } // graceful: give me what you heard so far
  | { type: 'CANCEL_LISTENING' } // throw it away
  | { type: 'STOP_SPEECH' } // cancels the speaking queue too
  | { type: 'INVALIDATE_TURN' } // ignore a reply still on its way
  | { type: 'PROCESS'; text: string }
  | { type: 'REPLAY_LAST' }
  | { type: 'REPROMPT' } // "I didn't hear you, say that again" (once)
  | { type: 'ACK' } // "Yes?" after only "Hey Maya"
  | { type: 'REQUIRE_TAP' } // a "yes" came too soon after Maya spoke: ask for a tap
  | { type: 'CONFIRM_YES' }
  | { type: 'CONFIRM_NO' }
  | { type: 'CANCEL_PROPOSAL' } // explicit cancel only
  | { type: 'CHIME' }
  | { type: 'SHOW_ERROR'; code: string }
  | { type: 'CLEAR_CONTEXT' }
  | { type: 'ARM_TIMEOUT'; ms: number }
  | { type: 'DISARM_TIMEOUT' }
  | { type: 'MIC_HOLD'; on: boolean };

export interface ConvConfig {
  /** keep listening after each answer */
  conversation: boolean;
  /** no speech / no activity for this long ends the conversation */
  inactivityMs: number;
  /** a "yes" this soon after Maya stopped talking needs a tap (could be her own echo / a stray word) */
  yesGuardMs: number;
  /** hard cap on automatic follow-ups in one session (no unlimited recording) */
  maxFollowUps: number;
}

export const DEFAULT_CONV_CONFIG: ConvConfig = {
  conversation: true,
  inactivityMs: 10000,
  yesGuardMs: 1500,
  maxFollowUps: 12,
};

export interface ConvModel {
  state: ConvState;
  conversation: boolean;
  source: ConvSource | null;
  followUps: number;
  /** one gentle re-prompt per silence */
  reprompted: boolean;
  /** one automatic retry of a busy / failed recogniser */
  retried: boolean;
  lastSpeakEndAt: number;
  /** a confirmation card is open (its Yes only binds to it) */
  awaitingCard: boolean;
  lastReply: string;
  error: string | null;
}

export const INITIAL_CONV: ConvModel = {
  state: 'IDLE',
  conversation: false,
  source: null,
  followUps: 0,
  reprompted: false,
  retried: false,
  lastSpeakEndAt: -1e12,
  awaitingCard: false,
  lastReply: '',
  error: null,
};

export const isListening = (s: ConvState) => s === 'LISTENING' || s === 'FOLLOW_UP_LISTENING' || s === 'WAKE_WORD_DETECTED';
export const micShouldBeOn = (s: ConvState) => isListening(s) || (s === 'AWAITING_CONFIRMATION');

interface Out {
  state: ConvModel;
  effects: ConvEffect[];
}

const done = (m: ConvModel, effects: ConvEffect[] = []): Out => ({ state: m, effects });

function listen(m: ConvModel, state: ConvState, cfg: ConvConfig, extra: Partial<ConvModel> = {}): Out {
  return done({ ...m, state, error: null, ...extra }, [
    { type: 'MIC_HOLD', on: true },
    { type: 'LISTEN' },
    { type: 'ARM_TIMEOUT', ms: cfg.inactivityMs },
  ]);
}

function end(m: ConvModel, state: ConvState = 'IDLE', extra: Partial<ConvModel> = {}, fx: ConvEffect[] = []): Out {
  return done({ ...m, state, conversation: false, followUps: 0, reprompted: false, retried: false, ...extra }, [
    ...fx,
    { type: 'DISARM_TIMEOUT' },
    { type: 'MIC_HOLD', on: false },
  ]);
}

export function step(m: ConvModel, e: ConvEvent, cfg: ConvConfig = DEFAULT_CONV_CONFIG, now = Date.now()): Out {
  switch (e.type) {
    case 'LOGOUT':
      return done({ ...INITIAL_CONV }, [
        { type: 'CANCEL_LISTENING' },
        { type: 'STOP_SPEECH' },
        { type: 'INVALIDATE_TURN' },
        { type: 'CLEAR_CONTEXT' },
        { type: 'DISARM_TIMEOUT' },
        { type: 'MIC_HOLD', on: false },
      ]);

    case 'STOP':
      // the Stop button / a stop word: everything ends, a card stays open (only an explicit cancel closes it)
      return end(
        m,
        'CANCELLED',
        { awaitingCard: m.awaitingCard },
        [{ type: 'CANCEL_LISTENING' }, { type: 'STOP_SPEECH' }, { type: 'INVALIDATE_TURN' }],
      );

    case 'INACTIVITY':
      if (isListening(m.state) || m.state === 'AWAITING_CONFIRMATION') {
        return end(m, 'IDLE', {}, [{ type: 'CANCEL_LISTENING' }]);
      }
      return done(m);

    case 'INTERRUPTED': // phone call / another app took the microphone or audio: pause, do not retry
      return end(m, 'IDLE', {}, [{ type: 'CANCEL_LISTENING' }, { type: 'STOP_SPEECH' }, { type: 'INVALIDATE_TURN' }]);

    case 'START': {
      const conv = e.conversation ?? cfg.conversation;
      if (isListening(m.state)) {
        return done(m);
      }
      const busy = m.state === 'SPEAKING' || m.state === 'THINKING' || m.state === 'PROCESSING';
      const out = listen({ ...m, followUps: 0 }, 'LISTENING', cfg, {
        conversation: conv,
        source: e.source,
        reprompted: false,
        retried: false,
      });
      return busy
        ? { state: out.state, effects: [{ type: 'STOP_SPEECH' }, { type: 'INVALIDATE_TURN' }, ...out.effects] }
        : out;
    }

    case 'WAKE_DETECTED':
      if (m.state === 'IDLE' || m.state === 'ERROR' || m.state === 'CANCELLED' || m.state === 'AWAITING_CONFIRMATION') {
        return done({ ...m, state: 'WAKE_WORD_DETECTED', source: 'wake', conversation: cfg.conversation, followUps: 0, error: null }, [
          { type: 'CHIME' },
          { type: 'MIC_HOLD', on: true },
          { type: 'LISTEN' },
          { type: 'ARM_TIMEOUT', ms: cfg.inactivityMs },
        ]);
      }
      return done(m);

    case 'LISTEN_STARTED':
      return m.state === 'WAKE_WORD_DETECTED' ? done({ ...m, state: 'LISTENING' }) : done(m);

    case 'TAP': {
      switch (m.state) {
        case 'SPEAKING':
        case 'THINKING':
        case 'PROCESSING': // barge-in: cancel speech + queue + obsolete reply, then listen. A card stays.
          return done({ ...m, state: 'LISTENING', conversation: true, reprompted: false, retried: false, error: null }, [
            { type: 'STOP_SPEECH' },
            { type: 'INVALIDATE_TURN' },
            { type: 'MIC_HOLD', on: true },
            { type: 'LISTEN' },
            { type: 'ARM_TIMEOUT', ms: cfg.inactivityMs },
          ]);
        case 'LISTENING':
        case 'FOLLOW_UP_LISTENING':
        case 'WAKE_WORD_DETECTED':
          return done(m, [{ type: 'STOP_LISTENING' }]); // "I'm done talking"
        case 'AWAITING_CONFIRMATION':
          return listen(m, 'LISTENING', cfg, { conversation: true });
        default:
          return listen({ ...m, followUps: 0 }, 'LISTENING', cfg, {
            conversation: cfg.conversation,
            source: 'tap',
            reprompted: false,
            retried: false,
          });
      }
    }

    case 'NO_SPEECH': {
      if (!isListening(m.state) && m.state !== 'AWAITING_CONFIRMATION') {
        return done(m);
      }
      if (!m.reprompted && m.state === 'LISTENING' && m.conversation) {
        return done({ ...m, reprompted: true }, [{ type: 'REPROMPT' }]); // runner speaks, then TURN_DONE relistens
      }
      return end(m, 'IDLE');
    }

    case 'STT_ERROR': {
      if (e.code === 'CANCELLED') {
        return done(m);
      }
      if (e.code === 'INTERRUPTED') {
        return step(m, { type: 'INTERRUPTED' }, cfg, now);
      }
      if (e.code === 'NO_MATCH') {
        return step(m, { type: 'NO_SPEECH' }, cfg, now);
      }
      if ((e.code === 'BUSY' || e.code === 'FAILED') && !m.retried) {
        return done({ ...m, retried: true }, [{ type: 'LISTEN', retry: true }]); // runner recreates the recogniser
      }
      return end(m, 'ERROR', { error: e.code }, [{ type: 'SHOW_ERROR', code: e.code }]);
    }

    case 'HEARD': {
      if (!isListening(m.state) && m.state !== 'AWAITING_CONFIRMATION') {
        return done(m); // late / duplicate callback: never run a command twice
      }
      const text = e.text.trim();
      if (!text) {
        return step(m, { type: 'NO_SPEECH' }, cfg, now);
      }
      // her own voice coming back through the microphone is not input
      if (isEcho(text, m.lastReply) && now - m.lastSpeakEndAt < 6000) {
        return listen(m, m.state === 'AWAITING_CONFIRMATION' ? 'AWAITING_CONFIRMATION' : 'FOLLOW_UP_LISTENING', cfg);
      }
      const cmd = voiceCommand(text);
      if (cmd === 'stop') {
        return end(m, 'CANCELLED', {}, [{ type: 'CANCEL_LISTENING' }, { type: 'STOP_SPEECH' }]);
      }
      if (cmd === 'cancel') {
        return end(m, 'CANCELLED', { awaitingCard: false }, [
          { type: 'CANCEL_LISTENING' },
          { type: 'STOP_SPEECH' },
          { type: 'INVALIDATE_TURN' },
          ...(m.awaitingCard ? [{ type: 'CANCEL_PROPOSAL' } as ConvEffect] : []),
        ]);
      }
      if (cmd === 'wait') {
        return end(m, 'IDLE', {}, [{ type: 'CANCEL_LISTENING' }, { type: 'STOP_SPEECH' }]);
      }
      if (cmd === 'repeat') {
        return done({ ...m, state: 'PROCESSING' }, [{ type: 'DISARM_TIMEOUT' }, { type: 'REPLAY_LAST' }]);
      }
      if (m.state === 'AWAITING_CONFIRMATION' && m.awaitingCard) {
        const yn = yesNo(text);
        if (yn === 'yes') {
          if (now - m.lastSpeakEndAt < cfg.yesGuardMs) {
            return done({ ...m, state: 'AWAITING_CONFIRMATION' }, [{ type: 'REQUIRE_TAP' }]);
          }
          return done({ ...m, state: 'PROCESSING', awaitingCard: false }, [{ type: 'DISARM_TIMEOUT' }, { type: 'CONFIRM_YES' }]);
        }
        if (yn === 'no') {
          return done({ ...m, state: 'PROCESSING', awaitingCard: false }, [{ type: 'DISARM_TIMEOUT' }, { type: 'CONFIRM_NO' }]);
        }
      }
      const rest = stripWakeWord(text);
      if (!rest) {
        // only "Hey Maya": acknowledge, then listen for the real question
        return done({ ...m, state: 'LISTENING' }, [{ type: 'ACK' }]);
      }
      return done({ ...m, state: 'PROCESSING', reprompted: false, retried: false }, [
        { type: 'DISARM_TIMEOUT' },
        { type: 'MIC_HOLD', on: true },
        { type: 'PROCESS', text: rest },
      ]);
    }

    case 'THINKING':
      return m.state === 'PROCESSING' || m.state === 'SPEAKING' ? done({ ...m, state: 'THINKING' }) : done(m);

    case 'SPEAK_START':
      return m.state === 'PROCESSING' || m.state === 'THINKING' || m.state === 'SPEAKING' || m.state === 'LISTENING'
        ? done({ ...m, state: 'SPEAKING' })
        : done(m);

    case 'TURN_DONE': {
      if (m.state === 'CANCELLED' || m.state === 'IDLE' || m.state === 'ERROR') {
        return done(m); // the user stopped / left meanwhile; nothing more to do
      }
      if (isListening(m.state)) {
        return done(m); // the user barged in and is already talking again
      }
      const mm = { ...m, lastSpeakEndAt: now, awaitingCard: e.confirm };
      if (e.confirm) {
        if (cfg.conversation && m.conversation) {
          return listen(mm, 'AWAITING_CONFIRMATION', cfg);
        }
        return done({ ...mm, state: 'AWAITING_CONFIRMATION' }, [{ type: 'MIC_HOLD', on: false }]);
      }
      if (m.conversation && m.followUps < cfg.maxFollowUps) {
        return listen({ ...mm, followUps: m.followUps + 1 }, 'FOLLOW_UP_LISTENING', cfg);
      }
      return end(mm, 'IDLE');
    }

    case 'CONFIRM_RESOLVED': // a tap on Yes / No / Change
      return done({ ...m, awaitingCard: false, state: m.state === 'AWAITING_CONFIRMATION' ? 'IDLE' : m.state }, [
        ...(m.state === 'AWAITING_CONFIRMATION' ? [{ type: 'CANCEL_LISTENING' } as ConvEffect, { type: 'DISARM_TIMEOUT' } as ConvEffect, { type: 'MIC_HOLD', on: false } as ConvEffect] : []),
      ]);
  }
}
