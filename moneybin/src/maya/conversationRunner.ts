/**
 * Runs the conversation state machine (conversation.ts): turns its effects into calls on "ports"
 * (the recogniser, the voice, the brain, timers). Ports are injected so the whole loop is tested with
 * fakes, and so the screen never talks to native code directly.
 *
 * Safety properties (tested): a late or duplicate recogniser callback never runs a command twice; the
 * recogniser is never started while Maya is speaking; every session is bounded (inactivity timeout and
 * a follow-up cap); Stop / logout drop everything that is still on its way.
 */
import {
  DEFAULT_CONV_CONFIG,
  INITIAL_CONV,
  isListening,
  step,
  type ConvConfig,
  type ConvEffect,
  type ConvEvent,
  type ConvModel,
} from './conversation';

export interface HeardMeta {
  confidence?: number;
  alternatives?: string[];
}

export interface RunnerPorts {
  listen(o: { retry?: boolean }): Promise<{ text: string } & HeardMeta>;
  stopListening(): Promise<void>;
  cancelListening(): Promise<void>;
  stopSpeech(): Promise<void>;
  invalidateTurn(): void;
  process(text: string, meta: HeardMeta): Promise<{ confirm: boolean; spoke: boolean }>;
  replayLast(): Promise<void>;
  say(what: 'reprompt' | 'ack' | 'requireTap'): Promise<void>;
  /** `meta` = how the spoken "yes"/"no" was heard (confidence): the server may ask for a tap instead */
  confirm(yes: boolean, meta?: HeardMeta): Promise<void>;
  cancelProposal(): void;
  chime(): void;
  showError(code: string): void;
  clearContext(): void;
  micHold(on: boolean): void;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(h: unknown): void;
  now(): number;
}

export class ConversationRunner {
  model: ConvModel = INITIAL_CONV;
  private listeners = new Set<(m: ConvModel) => void>();
  private listenId = 0;
  private turnId = 0;
  private timer: unknown = null;
  private meta: HeardMeta = {};

  constructor(private ports: RunnerPorts, public cfg: ConvConfig = DEFAULT_CONV_CONFIG) {}

  subscribe(fn: (m: ConvModel) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setConfig(c: Partial<ConvConfig>) {
    this.cfg = { ...this.cfg, ...c };
  }

  /** Is the microphone supposed to be open right now (the visible "Microphone is on" indicator)? */
  get micOn(): boolean {
    return isListening(this.model.state);
  }

  dispatch(e: ConvEvent): void {
    const out = step(this.model, e, this.cfg, this.ports.now());
    this.model = out.state;
    this.listeners.forEach(l => l(this.model));
    out.effects.forEach(fx => this.run(fx));
  }

  private startListen(retry?: boolean) {
    const id = ++this.listenId;
    this.dispatch({ type: 'LISTEN_STARTED' });
    this.ports
      .listen({ retry })
      .then(r => {
        if (id !== this.listenId) {
          return; // cancelled / superseded: a late result must never act
        }
        this.meta = { confidence: r.confidence, alternatives: r.alternatives };
        this.dispatch({ type: 'HEARD', text: r.text });
      })
      .catch((e: { code?: string }) => {
        if (id !== this.listenId) {
          return;
        }
        this.dispatch({ type: 'STT_ERROR', code: e?.code ?? 'FAILED' });
      });
  }

  private run(fx: ConvEffect) {
    const p = this.ports;
    switch (fx.type) {
      case 'LISTEN':
        this.startListen(fx.retry);
        break;
      case 'STOP_LISTENING':
        p.stopListening();
        break;
      case 'CANCEL_LISTENING':
        this.listenId++;
        p.cancelListening();
        break;
      case 'STOP_SPEECH':
        p.stopSpeech();
        break;
      case 'INVALIDATE_TURN':
        this.turnId++;
        p.invalidateTurn();
        break;
      case 'PROCESS': {
        const id = ++this.turnId;
        p.process(fx.text, this.meta)
          .catch(() => ({ confirm: false, spoke: false }))
          .then(r => {
            if (id === this.turnId) {
              this.dispatch({ type: 'TURN_DONE', ...r });
            }
          });
        break;
      }
      case 'REPLAY_LAST': {
        const id = ++this.turnId;
        p.replayLast()
          .catch(() => undefined)
          .then(() => {
            if (id === this.turnId) {
              this.dispatch({ type: 'TURN_DONE', confirm: this.model.awaitingCard, spoke: true });
            }
          });
        break;
      }
      case 'REPROMPT':
      case 'ACK': {
        const id = ++this.listenId; // nothing is listening while she talks
        p.cancelListening();
        p.say(fx.type === 'ACK' ? 'ack' : 'reprompt')
          .catch(() => undefined)
          .then(() => {
            if (id === this.listenId && isListening(this.model.state)) {
              this.startListen();
              this.arm();
            }
          });
        break;
      }
      case 'REQUIRE_TAP': {
        const id = ++this.listenId;
        p.cancelListening();
        p.say('requireTap')
          .catch(() => undefined)
          .then(() => {
            if (id === this.listenId && this.model.state === 'AWAITING_CONFIRMATION') {
              this.startListen();
            }
          });
        break;
      }
      case 'CONFIRM_YES':
      case 'CONFIRM_NO': {
        const id = ++this.turnId;
        p.confirm(fx.type === 'CONFIRM_YES', this.meta)
          .catch(() => undefined)
          .then(() => {
            if (id === this.turnId) {
              this.dispatch({ type: 'TURN_DONE', confirm: false, spoke: true });
            }
          });
        break;
      }
      case 'CANCEL_PROPOSAL':
        p.cancelProposal();
        break;
      case 'CHIME':
        p.chime();
        break;
      case 'SHOW_ERROR':
        p.showError(fx.code);
        break;
      case 'CLEAR_CONTEXT':
        p.clearContext();
        break;
      case 'ARM_TIMEOUT':
        this.arm(fx.ms);
        break;
      case 'DISARM_TIMEOUT':
        this.disarm();
        break;
      case 'MIC_HOLD':
        p.micHold(fx.on);
        break;
    }
  }

  private arm(ms = this.cfg.inactivityMs) {
    this.disarm();
    this.timer = this.ports.setTimer(() => this.dispatch({ type: 'INACTIVITY' }), ms);
  }

  private disarm() {
    if (this.timer !== null) {
      this.ports.clearTimer(this.timer);
      this.timer = null;
    }
  }

  /** Leaving the screen: stop everything, keep nothing. */
  dispose() {
    this.dispatch({ type: 'STOP' });
    this.disarm();
    this.listeners.clear();
  }
}
