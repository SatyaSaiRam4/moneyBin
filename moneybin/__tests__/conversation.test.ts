import {
  DEFAULT_CONV_CONFIG,
  INITIAL_CONV,
  step,
  type ConvEvent,
  type ConvModel,
} from '../src/maya/conversation';
import {
  ConversationRunner,
  type RunnerPorts,
} from '../src/maya/conversationRunner';
import { isEcho, voiceCommand, yesNo } from '../src/maya/voiceCommands';
import { startsWithWake, stripWakeWord } from '../src/maya/trigger';
import { redactForSpeech, spokenText } from '../src/maya/spokenText';

const fx = (m: ConvModel, e: ConvEvent, now = 1_000_000) => step(m, e, DEFAULT_CONV_CONFIG, now);
const types = (o: ReturnType<typeof fx>) => o.effects.map(e => e.type);
const run = (events: ConvEvent[], from: ConvModel = INITIAL_CONV, now = 1_000_000) => {
  let m = from;
  for (const e of events) {
    m = fx(m, e, now).state;
  }
  return m;
};

describe('state machine transitions', () => {
  it('tap from idle starts listening at once (immediate feedback)', () => {
    const o = fx(INITIAL_CONV, { type: 'TAP' });
    expect(o.state.state).toBe('LISTENING');
    expect(types(o)).toEqual(expect.arrayContaining(['LISTEN', 'ARM_TIMEOUT', 'MIC_HOLD']));
  });

  it('wake word: WAKE_WORD_DETECTED -> LISTENING with a chime', () => {
    const o = fx(INITIAL_CONV, { type: 'WAKE_DETECTED' });
    expect(o.state.state).toBe('WAKE_WORD_DETECTED');
    expect(types(o)).toEqual(expect.arrayContaining(['CHIME', 'LISTEN']));
    expect(fx(o.state, { type: 'LISTEN_STARTED' }).state.state).toBe('LISTENING');
  });

  it('heard -> PROCESSING -> THINKING -> SPEAKING -> FOLLOW_UP_LISTENING', () => {
    let m = run([{ type: 'START', source: 'tap', conversation: true }]);
    const h = fx(m, { type: 'HEARD', text: 'how much did I spend today' });
    expect(h.state.state).toBe('PROCESSING');
    expect(h.effects).toContainEqual({ type: 'PROCESS', text: 'how much did I spend today' });
    m = run([{ type: 'THINKING' }, { type: 'SPEAK_START' }], h.state);
    expect(m.state).toBe('SPEAKING');
    const d = fx(m, { type: 'TURN_DONE', confirm: false, spoke: true });
    expect(d.state.state).toBe('FOLLOW_UP_LISTENING');
    expect(types(d)).toContain('LISTEN');
  });

  it('without conversation mode a turn ends in IDLE (mic off)', () => {
    let m = run([{ type: 'START', source: 'tap', conversation: false }, { type: 'HEARD', text: 'hello there friend' }]);
    const d = fx(m, { type: 'TURN_DONE', confirm: false, spoke: true });
    expect(d.state.state).toBe('IDLE');
    expect(d.effects).toContainEqual({ type: 'MIC_HOLD', on: false });
  });

  it('a card waiting -> AWAITING_CONFIRMATION (and keeps listening in conversation mode)', () => {
    const m = run([{ type: 'START', source: 'tap', conversation: true }, { type: 'HEARD', text: 'paid 500 cash to ravi' }]);
    const d = fx(m, { type: 'TURN_DONE', confirm: true, spoke: true });
    expect(d.state.state).toBe('AWAITING_CONFIRMATION');
    expect(d.state.awaitingCard).toBe(true);
    expect(types(d)).toContain('LISTEN');
  });

  it('no speech: one gentle re-prompt, then back to IDLE', () => {
    const m = run([{ type: 'START', source: 'tap', conversation: true }]);
    const a = fx(m, { type: 'NO_SPEECH' });
    expect(types(a)).toEqual(['REPROMPT']);
    const b = fx(a.state, { type: 'NO_SPEECH' });
    expect(b.state.state).toBe('IDLE');
    expect(types(b)).toContain('DISARM_TIMEOUT');
  });

  it('inactivity ends listening', () => {
    const m = run([{ type: 'START', source: 'tap' }]);
    const o = fx(m, { type: 'INACTIVITY' });
    expect(o.state.state).toBe('IDLE');
    expect(types(o)).toContain('CANCEL_LISTENING');
  });

  it('follow-ups are capped (no unlimited recording)', () => {
    let m: ConvModel = { ...run([{ type: 'START', source: 'tap', conversation: true }, { type: 'HEARD', text: 'what is my balance' }]), followUps: DEFAULT_CONV_CONFIG.maxFollowUps };
    expect(fx(m, { type: 'TURN_DONE', confirm: false, spoke: true }).state.state).toBe('IDLE');
  });

  it('stop words end everything; "Hey Maya" alone acknowledges; wake + command runs at once', () => {
    const m = run([{ type: 'START', source: 'tap', conversation: true }]);
    for (const w of ['stop', 'thanks', 'bas', 'చాలు', 'रुको', 'enough']) {
      expect(fx(m, { type: 'HEARD', text: w }).state.state).toBe('CANCELLED');
    }
    expect(types(fx(m, { type: 'HEARD', text: 'Hey Maya' }))).toEqual(['ACK']);
    expect(fx(m, { type: 'HEARD', text: 'Hey Maya, how much did I spend today?' }).effects).toContainEqual({
      type: 'PROCESS',
      text: 'how much did I spend today?',
    });
  });

  it('"cancel" cancels an open card only when it is explicit', () => {
    const m = run(
      [{ type: 'START', source: 'tap', conversation: true }, { type: 'HEARD', text: 'paid 500 to ravi' }, { type: 'TURN_DONE', confirm: true, spoke: true }],
    );
    const stop = fx(m, { type: 'STOP' });
    expect(stop.state.awaitingCard).toBe(true); // Stop button keeps the card
    expect(types(stop)).not.toContain('CANCEL_PROPOSAL');
    const c = fx(m, { type: 'HEARD', text: 'cancel' });
    expect(types(c)).toContain('CANCEL_PROPOSAL');
    expect(c.state.awaitingCard).toBe(false);
  });

  it('"wait" pauses, "repeat" replays the last reply', () => {
    const m = run([{ type: 'START', source: 'tap', conversation: true }]);
    expect(fx(m, { type: 'HEARD', text: 'wait' }).state.state).toBe('IDLE');
    expect(types(fx(m, { type: 'HEARD', text: 'repeat that' }))).toContain('REPLAY_LAST');
  });
});

describe('confirmation and "yes" binding', () => {
  const card = (at: number) =>
    run(
      [{ type: 'START', source: 'tap', conversation: true }, { type: 'HEARD', text: 'paid 500 to ravi' }],
      INITIAL_CONV,
      at,
    );
  const waiting = (spokeEnd: number) => fx(card(0), { type: 'TURN_DONE', confirm: true, spoke: true }, spokeEnd).state;

  it('a "yes" right after Maya stopped talking asks for a tap', () => {
    const m = waiting(10_000);
    const o = fx(m, { type: 'HEARD', text: 'yes' }, 10_800);
    expect(types(o)).toContain('REQUIRE_TAP');
    expect(types(o)).not.toContain('CONFIRM_YES');
  });

  it('a "yes" later confirms the active card; "no" declines it; telugu / hindi too', () => {
    const m = waiting(10_000);
    expect(types(fx(m, { type: 'HEARD', text: 'yes' }, 12_000))).toContain('CONFIRM_YES');
    expect(types(fx(m, { type: 'HEARD', text: 'అవును' }, 12_000))).toContain('CONFIRM_YES');
    expect(types(fx(m, { type: 'HEARD', text: 'नहीं' }, 12_000))).toContain('CONFIRM_NO');
  });

  it('"yes" with no open card is just a sentence for the brain, never a confirmation', () => {
    const m = run([{ type: 'START', source: 'tap', conversation: true }]);
    const o = fx(m, { type: 'HEARD', text: 'yes' }, 20_000);
    expect(types(o)).not.toContain('CONFIRM_YES');
  });

  it('a tap on Yes / No resolves the card', () => {
    const m = waiting(10_000);
    expect(fx(m, { type: 'CONFIRM_RESOLVED' }).state.awaitingCard).toBe(false);
  });
});

describe('interruptions', () => {
  const speaking = run([{ type: 'START', source: 'tap', conversation: true }, { type: 'HEARD', text: 'my balance please' }, { type: 'SPEAK_START' }]);

  it('tap while speaking: stop voice + queue + obsolete reply, then listen (card untouched)', () => {
    const o = fx(speaking, { type: 'TAP' });
    expect(o.state.state).toBe('LISTENING');
    expect(types(o)).toEqual(expect.arrayContaining(['STOP_SPEECH', 'INVALIDATE_TURN', 'LISTEN']));
    expect(types(o)).not.toContain('CANCEL_PROPOSAL');
  });

  it('tap while thinking drops the pending answer', () => {
    const m = run([{ type: 'START', source: 'tap' }, { type: 'HEARD', text: 'my balance please' }, { type: 'THINKING' }]);
    expect(types(fx(m, { type: 'TAP' }))).toContain('INVALIDATE_TURN');
  });

  it('tap while listening means "I am done" (graceful stop)', () => {
    const m = run([{ type: 'START', source: 'tap' }]);
    expect(types(fx(m, { type: 'TAP' }))).toEqual(['STOP_LISTENING']);
  });

  it('a late reply after Stop is ignored', () => {
    const stopped = fx(speaking, { type: 'STOP' }).state;
    expect(stopped.state).toBe('CANCELLED');
    expect(fx(stopped, { type: 'TURN_DONE', confirm: false, spoke: true }).state.state).toBe('CANCELLED');
  });

  it('a call / lost audio focus pauses without retrying', () => {
    const o = fx(speaking, { type: 'INTERRUPTED' });
    expect(o.state.state).toBe('IDLE');
    expect(fx(run([{ type: 'START', source: 'tap' }]), { type: 'STT_ERROR', code: 'INTERRUPTED' }).state.state).toBe('IDLE');
  });

  it('logout drops everything and clears the context', () => {
    const o = fx(speaking, { type: 'LOGOUT' });
    expect(o.state).toEqual(INITIAL_CONV);
    expect(types(o)).toEqual(expect.arrayContaining(['CLEAR_CONTEXT', 'STOP_SPEECH', 'INVALIDATE_TURN', 'CANCEL_LISTENING']));
  });

  it('her own voice heard by the mic is not input', () => {
    const m: ConvModel = { ...run([{ type: 'START', source: 'tap', conversation: true }]), lastReply: 'You spent five hundred rupees today on food', lastSpeakEndAt: 999_000 };
    const o = fx(m, { type: 'HEARD', text: 'you spent five hundred rupees today' }, 1_000_000);
    expect(types(o)).not.toContain('PROCESS');
  });

  it('duplicate callbacks outside listening are ignored', () => {
    const thinking = run([{ type: 'START', source: 'tap' }, { type: 'HEARD', text: 'my balance please' }]);
    expect(fx(thinking, { type: 'HEARD', text: 'my balance please' }).effects).toEqual([]);
  });
});

describe('recogniser errors', () => {
  const l = run([{ type: 'START', source: 'tap' }]);
  it('busy / failed: recreate the recogniser once, then show an error', () => {
    const a = fx(l, { type: 'STT_ERROR', code: 'BUSY' });
    expect(a.effects).toContainEqual({ type: 'LISTEN', retry: true });
    const b = fx(a.state, { type: 'STT_ERROR', code: 'BUSY' });
    expect(b.state.state).toBe('ERROR');
  });
  it.each(['PERMISSION_DENIED', 'PERMISSION_BLOCKED', 'LANG_UNAVAILABLE', 'NETWORK', 'UNAVAILABLE'])('%s -> ERROR with a message', code => {
    const o = fx(l, { type: 'STT_ERROR', code });
    expect(o.state.state).toBe('ERROR');
    expect(o.effects).toContainEqual({ type: 'SHOW_ERROR', code });
    expect(o.effects).toContainEqual({ type: 'MIC_HOLD', on: false });
  });
  it('no match is treated as silence', () => {
    expect(types(fx(run([{ type: 'START', source: 'tap', conversation: true }]), { type: 'STT_ERROR', code: 'NO_MATCH' }))).toEqual(['REPROMPT']);
  });
  it('can start again after an error or a stop', () => {
    const err = fx(l, { type: 'STT_ERROR', code: 'NETWORK' }).state;
    expect(fx(err, { type: 'TAP' }).state.state).toBe('LISTENING');
    expect(fx(fx(l, { type: 'STOP' }).state, { type: 'START', source: 'tap' }).state.state).toBe('LISTENING');
  });
});

describe('words', () => {
  it('control words, whole short utterances only', () => {
    expect(voiceCommand('stop')).toBe('stop');
    expect(voiceCommand('ok maya stop')).toBe('stop');
    expect(voiceCommand('cancel')).toBe('cancel');
    expect(voiceCommand('hold on')).toBe('wait');
    expect(voiceCommand('say that again')).toBe('repeat');
    expect(voiceCommand('stop paying ravi five hundred')).toBeNull();
    expect(voiceCommand('cancel my bill reminder for rent')).toBeNull();
    expect(voiceCommand('how much did i spend')).toBeNull();
  });
  it('yes / no in three languages', () => {
    expect(yesNo('Yes please')).toBe('yes');
    expect(yesNo('haan')).toBe('yes');
    expect(yesNo('అవును')).toBe('yes');
    expect(yesNo('nahi')).toBe('no');
    expect(yesNo('maybe')).toBeNull();
  });
  it('echo detection', () => {
    expect(isEcho('you spent five hundred rupees', 'You spent five hundred rupees today')).toBe(true);
    expect(isEcho('how much for rent', 'You spent five hundred rupees today')).toBe(false);
  });
  it('wake phrase spellings (same rules as the Kotlin matcher)', () => {
    for (const s of ['Maya', 'hey maya', 'OK Maya', 'okay maya', 'hi maya', 'yo maya', 'hello maya', 'hey maaya', 'ok mayaa', 'hey maiya', 'hey ma ya', 'హే మాయ', 'हे माया']) {
      expect(startsWithWake(s)).toBe(true);
    }
    for (const s of ['my friend Maya paid me', 'maybe later', 'mayank called', 'hey there']) {
      expect(startsWithWake(s)).toBe(false);
    }
    expect(stripWakeWord('Hey Maya, how much did I spend today?')).toBe('how much did I spend today?');
  });
});

describe('speaking guards', () => {
  it('never says OTPs or long numbers; nothing while locked; hides amounts in privacy mode', () => {
    const g = { locked: false, privacyMode: false };
    expect(redactForSpeech('Your OTP is 482913, do not share', 'en', g)).not.toMatch(/482913/);
    expect(redactForSpeech('account 123456789012', 'en', g)).not.toMatch(/123456789012/);
    expect(spokenText('You paid ₹500', 'en', { locked: true, privacyMode: false })).toBe('');
    expect(spokenText('You paid ₹500', 'en', { locked: false, privacyMode: true })).not.toMatch(/500/);
    expect(spokenText('You paid ₹500', 'en', g)).toMatch(/500|five hundred/i);
  });
});

// ---------------- the runner with fake ports ----------------
function harness(over: Partial<RunnerPorts> = {}) {
  const calls: string[] = [];
  let now = 0;
  const timers: { fn: () => void; ms: number; id: number }[] = [];
  let tid = 0;
  const heard: { resolve: (r: { text: string }) => void; reject: (e: unknown) => void }[] = [];
  const ports: RunnerPorts = {
    listen: () =>
      new Promise((resolve, reject) => {
        calls.push('listen');
        heard.push({ resolve, reject });
      }),
    stopListening: async () => void calls.push('stopListening'),
    cancelListening: async () => void calls.push('cancelListening'),
    stopSpeech: async () => void calls.push('stopSpeech'),
    invalidateTurn: () => void calls.push('invalidate'),
    process: async (t: string) => {
      calls.push(`process:${t}`);
      return { confirm: false, spoke: true };
    },
    replayLast: async () => void calls.push('replay'),
    say: async (w: string) => void calls.push(`say:${w}`),
    confirm: async (y: boolean) => void calls.push(`confirm:${y}`),
    cancelProposal: () => void calls.push('cancelProposal'),
    chime: () => void calls.push('chime'),
    showError: (c: string) => void calls.push(`error:${c}`),
    clearContext: () => void calls.push('clear'),
    micHold: (on: boolean) => void calls.push(`hold:${on}`),
    setTimer: (fn: () => void, ms: number) => {
      const id = ++tid;
      timers.push({ fn, ms, id });
      return id;
    },
    clearTimer: (h: unknown) => {
      const i = timers.findIndex(t => t.id === h);
      if (i >= 0) {
        timers.splice(i, 1);
      }
    },
    now: () => now,
    ...over,
  };
  const r = new ConversationRunner(ports);
  return { r, calls, heard, timers, advance: (ms: number) => (now += ms) };
}
const flush = () => new Promise<void>(res => setImmediate(() => res()));

describe('conversation runner (microphone lifecycle)', () => {
  it('listen -> think -> speak -> listens again, until a stop word', async () => {
    const { r, calls, heard } = harness();
    r.dispatch({ type: 'START', source: 'tap', conversation: true });
    expect(r.model.state).toBe('LISTENING');
    expect(r.micOn).toBe(true);
    heard[0].resolve({ text: 'how much did I spend today' });
    await flush();
    await flush();
    expect(calls).toContain('process:how much did I spend today');
    expect(r.model.state).toBe('FOLLOW_UP_LISTENING');
    expect(calls.filter(c => c === 'listen').length).toBe(2);
    heard[1].resolve({ text: 'thanks' });
    await flush();
    expect(r.model.state).toBe('CANCELLED');
    expect(r.micOn).toBe(false);
    expect(calls[calls.length - 1]).toBe('hold:false');
  });

  it('never starts the recogniser while she is speaking', async () => {
    let release: () => void = () => undefined;
    const { r, calls, heard } = harness({
      process: () =>
        new Promise(res => {
          release = () => res({ confirm: false, spoke: true });
        }),
    });
    r.dispatch({ type: 'START', source: 'tap', conversation: true });
    heard[0].resolve({ text: 'tell me my balance' });
    await flush();
    r.dispatch({ type: 'SPEAK_START' });
    expect(calls.filter(c => c === 'listen').length).toBe(1);
    release();
    await flush();
    await flush();
    expect(calls.filter(c => c === 'listen').length).toBe(2);
  });

  it('a late recogniser callback after Stop does nothing (no command runs twice or late)', async () => {
    const { r, calls, heard } = harness();
    r.dispatch({ type: 'START', source: 'tap' });
    r.dispatch({ type: 'STOP' });
    heard[0].resolve({ text: 'pay ravi 500' });
    await flush();
    expect(calls.some(c => c.startsWith('process'))).toBe(false);
  });

  it('inactivity timeout stops listening (bounded session)', async () => {
    const { r, timers, calls } = harness();
    r.dispatch({ type: 'START', source: 'tap' });
    expect(timers.length).toBe(1);
    expect(timers[0].ms).toBe(DEFAULT_CONV_CONFIG.inactivityMs);
    timers[0].fn();
    expect(r.model.state).toBe('IDLE');
    expect(calls).toContain('cancelListening');
    expect(r.micOn).toBe(false);
  });

  it('busy recogniser: one retry with a fresh recogniser, then an error', async () => {
    const { r, calls, heard } = harness();
    r.dispatch({ type: 'START', source: 'tap' });
    heard[0].reject({ code: 'BUSY' });
    await flush();
    expect(calls.filter(c => c === 'listen').length).toBe(2);
    heard[1].reject({ code: 'BUSY' });
    await flush();
    expect(r.model.state).toBe('ERROR');
    expect(calls).toContain('error:BUSY');
  });

  it('permission denied shows the error and releases the microphone', async () => {
    const { r, calls, heard } = harness();
    r.dispatch({ type: 'START', source: 'tap' });
    heard[0].reject({ code: 'PERMISSION_BLOCKED' });
    await flush();
    expect(calls).toContain('error:PERMISSION_BLOCKED');
    expect(calls[calls.length - 1]).toBe('hold:false');
  });

  it('silence: she says one gentle re-prompt, listens again, then gives up', async () => {
    const { r, calls, heard } = harness();
    r.dispatch({ type: 'START', source: 'tap', conversation: true });
    heard[0].reject({ code: 'NO_MATCH' });
    await flush();
    await flush();
    expect(calls).toContain('say:reprompt');
    expect(calls.filter(c => c === 'listen').length).toBe(2);
    heard[1].reject({ code: 'NO_MATCH' });
    await flush();
    expect(r.model.state).toBe('IDLE');
  });

  it('barge-in by tap cancels speech, the queue and the old reply, then listens', async () => {
    const { r, calls } = harness({ process: () => new Promise(() => undefined) });
    r.model = { ...INITIAL_CONV, state: 'SPEAKING', conversation: true };
    r.dispatch({ type: 'TAP' });
    expect(calls).toEqual(expect.arrayContaining(['stopSpeech', 'invalidate', 'listen']));
    expect(calls).not.toContain('cancelProposal');
    expect(r.model.state).toBe('LISTENING');
  });

  it('a "yes" binds to the card only after the guard time; tap-only before', async () => {
    const h = harness({ process: async () => ({ confirm: true, spoke: true }) });
    h.r.dispatch({ type: 'START', source: 'tap', conversation: true });
    h.heard[0].resolve({ text: 'paid 500 cash to ravi' });
    await flush();
    await flush();
    expect(h.r.model.state).toBe('AWAITING_CONFIRMATION');
    h.advance(500);
    h.heard[1].resolve({ text: 'yes' });
    await flush();
    await flush();
    expect(h.calls).toContain('say:requireTap');
    expect(h.calls).not.toContain('confirm:true');
    h.advance(5000);
    h.heard[2].resolve({ text: 'yes' });
    await flush();
    await flush();
    expect(h.calls).toContain('confirm:true');
  });

  it('logout clears context and the mic', async () => {
    const { r, calls } = harness();
    r.dispatch({ type: 'START', source: 'tap' });
    r.dispatch({ type: 'LOGOUT' });
    expect(calls).toEqual(expect.arrayContaining(['clear', 'stopSpeech', 'cancelListening', 'hold:false']));
    expect(r.model).toEqual(INITIAL_CONV);
  });
});
