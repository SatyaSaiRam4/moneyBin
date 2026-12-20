/**
 * The small Maya card opened from "Maya" on a "who was it?" payment notification (QuickMayaActivity, translucent).
 * Listens at once ("Munawar" or "Munawar for food"), shows what she heard, proposes "Record this as Munawar?
 * Yes / No" and saves only after Yes
 * (a spoken yes carries the voice safety fields; a tap always works). Then speaks a very short "Done." and closes.
 * Rendered in the app's single JS runtime, with its own tiny providers, so it never shows the MoneyTrack screen.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import type { Api } from '../api/Api';
import { ApiError } from '../api/client';
import type { MayaAction } from '../api/mayaTypes';
import { translate, type Lang, type StringKey } from '../i18n';
import { yesNo } from '../maya/voiceCommands';
import { quickPay, type QuickRequest } from '../native/quickPay';
import { speechToText } from '../native/speechToText';
import { textToSpeech } from '../native/textToSpeech';
import { Icon } from '../components/Icon';
import { ThemeProvider, useTheme } from '../theme';
import { uuid } from '../utils/id';
import { keepOnPhone, proposalLabel, splitNamePurpose } from './cardLogic';
import { getBackgroundApi, isSignedOutError } from './liveApi';
import { readPrefsLite } from './prefsLite';

type Phase =
  | 'start'
  | 'listening'
  | 'working'
  | 'confirm'
  | 'type'
  | 'done'
  | 'signedOut'
  | 'error';

interface Card {
  /** server card (null = the payment is not on the server yet; Yes keeps the words on the phone) */
  action: MayaAction | null;
  text: string;
  label: string;
  sttConfidence?: number;
}

export function QuickMaya() {
  const scheme = useColorScheme();
  return (
    <ThemeProvider name={scheme === 'dark' ? 'dark' : 'light'}>
      <CardBody />
    </ThemeProvider>
  );
}

function CardBody() {
  const { colors } = useTheme();
  const [phase, setPhase] = useState<Phase>('start');
  const [req, setReq] = useState<QuickRequest | null>(null);
  const [lang, setLang] = useState<Lang>('en');
  const [partial, setPartial] = useState('');
  const [typed, setTyped] = useState('');
  const [card, setCard] = useState<Card | null>(null);
  const [message, setMessage] = useState('');
  const [needTap, setNeedTap] = useState(false);
  const alive = useRef(true);
  const reqRef = useRef<QuickRequest | null>(null);
  const apiRef = useRef<Api | null>(null);
  const prefsRef = useRef({ online: false, speak: true });
  const speechEnd = useRef<number | null>(null);
  const t = useCallback(
    (k: StringKey, vars?: Record<string, string | number>) =>
      translate(lang, k, vars),
    [lang],
  );
  const langRef = useRef<Lang>('en');
  langRef.current = lang;
  const tt = (k: StringKey, vars?: Record<string, string | number>) =>
    translate(langRef.current, k, vars);

  const close = useCallback(async () => {
    await speechToText.cancel().catch(() => undefined);
    await textToSpeech.stop().catch(() => undefined);
    await quickPay.closeCard();
  }, []);

  const say = useCallback(async (text: string) => {
    if (!prefsRef.current.speak) {
      return;
    }
    await textToSpeech.speak(text, langRef.current).catch(() => undefined);
    speechEnd.current = Date.now();
  }, []);

  const propose = useCallback(
    async (text: string, confidence?: number) => {
      const api = apiRef.current;
      const key = reqRef.current?.eventKey;
      if (!api || !key) {
        return;
      }
      setPhase('working');
      let next: Card;
      try {
        const action = await api.mayaPaymentNote({
          event_key: key,
          text,
          lang: langRef.current,
          kind: 'name',
        });
        next = {
          action,
          text,
          sttConfidence: confidence,
          label: proposalLabel(
            action.fields as unknown as Record<string, unknown>,
            langRef.current,
            text,
          ),
        };
      } catch (e) {
        if (isSignedOutError(e)) {
          setPhase('signedOut');
          return;
        }
        if (!keepOnPhone(e)) {
          // never print the server's raw message: a plain line, then the user can retry or type
          setMessage(tt('qp.didntCatch'));
          setPhase('error');
          return;
        }
        // offline / not uploaded yet: the words are kept on the phone and sent later
        const { name, purpose } = splitNamePurpose(text);
        next = {
          action: null,
          text,
          sttConfidence: confidence,
          label: purpose ? `${name} · ${purpose}` : name,
        };
      }
      if (!alive.current) {
        return;
      }
      setCard(next);
      setPhase('confirm');
      speechEnd.current = null;
      await say(tt('qp.say.record', { label: next.label }));
      if (!alive.current || !prefsRef.current.speak) {
        return;
      }
      // listen once for a spoken yes / no; a tap works at any time
      try {
        const r = await speechToText.listen(langRef.current, {
          mode: prefsRef.current.online ? 'auto' : 'offline',
          noSpeechMs: 6000,
        });
        const a = yesNo(r.text);
        if (a === 'yes') {
          await confirm(next, 'voice', r.confidence);
        } else if (a === 'no') {
          await decline(next);
        }
      } catch {
        // no answer: the card stays, tap Yes / No
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const listen = useCallback(async () => {
    setPartial('');
    setPhase('listening');
    const sub = speechToText.onPartial(e => setPartial(e.text));
    try {
      const r = await speechToText.listen(langRef.current, {
        mode: prefsRef.current.online ? 'auto' : 'offline',
        noSpeechMs: 8000,
      });
      sub.remove();
      if (!alive.current) {
        return;
      }
      if (!r.text) {
        setMessage(tt('qp.didntCatch'));
        setPhase('error');
        return;
      }
      await propose(r.text, r.confidence);
    } catch (e) {
      sub.remove();
      const code = (e as { code?: string })?.code;
      setMessage(
        code === 'PERMISSION_DENIED' || code === 'PERMISSION_BLOCKED'
          ? tt('qp.noMic')
          : tt('qp.didntCatch'),
      );
      setPhase('error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propose]);

  const confirm = useCallback(
    async (c: Card, source: 'tap' | 'voice', confidence?: number) => {
      const api = apiRef.current;
      const key = reqRef.current?.eventKey;
      if (!key) {
        return;
      }
      setPhase('working');
      try {
        if (c.action && api) {
          await api.mayaConfirm(c.action.id, uuid(), undefined, {
            source,
            clientTurnId: uuid(),
            mayaSpeechEndedMsAgo:
              speechEnd.current == null
                ? undefined
                : Math.max(0, Date.now() - speechEnd.current),
            sttConfidence: source === 'voice' ? confidence : undefined,
          });
          await quickPay.nameResult(
            key,
            'sent',
            splitNamePurpose(c.text).name,
          );
          setMessage(tt('qp.done', { label: c.label }));
        } else {
          await keepNameOnPhone(key, c.text);
          setMessage(tt('qp.savedPhone'));
        }
        setPhase('done');
        await say(tt('qp.say.done'));
        setTimeout(() => close(), 900);
      } catch (e) {
        if (e instanceof ApiError && e.code === ('needs_tap' as never)) {
          setNeedTap(true);
          setPhase('confirm');
          return;
        }
        if (e instanceof ApiError && e.status === 409 && source === 'voice') {
          setNeedTap(true); // the server wants a tap on Yes
          setPhase('confirm');
          return;
        }
        if (isSignedOutError(e)) {
          setPhase('signedOut');
          return;
        }
        if (keepOnPhone(e)) {
          await keepNameOnPhone(key, c.text);
          setMessage(tt('qp.savedPhone'));
          setPhase('done');
          setTimeout(() => close(), 900);
          return;
        }
        setMessage(tt('qp.didntCatch'));
        setPhase('error');
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [close, say],
  );

  /** Offline / not uploaded yet: name (and purpose, if said) stay on the phone and ride with the event. */
  const keepNameOnPhone = async (key: string, text: string) => {
    const { name, purpose } = splitNamePurpose(text);
    await quickPay.queueName(key, name);
    if (purpose) {
      await quickPay.queueNote(key, purpose);
    }
  };

  const decline = useCallback(async (c: Card) => {
    if (c.action && apiRef.current) {
      await apiRef.current.mayaCancel(c.action.id).catch(() => undefined);
    }
    setCard(null);
    setNeedTap(false);
    setPhase('type');
  }, []);

  // open: read the request, the prefs and the client, then listen straight away
  useEffect(() => {
    alive.current = true;
    (async () => {
      const [r, p, api] = await Promise.all([
        quickPay.getRequest(),
        readPrefsLite(),
        getBackgroundApi(),
      ]);
      if (!alive.current) {
        return;
      }
      reqRef.current = r;
      setReq(r);
      setLang(p.language);
      langRef.current = p.language;
      prefsRef.current = { online: p.maya.onlineListening, speak: p.maya.speak };
      apiRef.current = api;
      if (!r || !r.eventKey) {
        close();
        return;
      }
      if (!api) {
        setPhase('signedOut');
        return;
      }
      if (p.maya.enabled === false) {
        setPhase('type');
        return;
      }
      listen();
    })().catch(() => close());
    return () => {
      alive.current = false;
      speechToText.cancel().catch(() => undefined);
      textToSpeech.stop().catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const s = styles(colors);
  const busy = phase === 'start' || phase === 'working';
  return (
    <View style={s.root}>
      <Pressable style={s.backdrop} onPress={close} accessibilityLabel={t('qp.close')} />
      <View style={s.card} accessibilityViewIsModal>
        <View style={s.grabber} />
        {req?.line ? <Text style={s.line}>{req.line}</Text> : null}

        {phase === 'listening' || phase === 'start' ? (
          <View style={s.center}>
            <View style={s.mic}>
              <Icon name="mic" size={32} color={colors.accent} />
            </View>
            <Text style={s.status}>{partial || t('qp.listening')}</Text>
            {partial ? null : <Text style={s.hint}>{t('qp.sayIt')}</Text>}
            <Pressable onPress={() => { speechToText.cancel().catch(() => undefined); setPhase('type'); }}>
              <Text style={s.link}>{t('qp.typeInstead')}</Text>
            </Pressable>
          </View>
        ) : null}

        {busy && phase === 'working' ? (
          <View style={s.center}>
            <ActivityIndicator color={colors.accent} />
            <Text style={s.status}>{t('qp.thinking')}</Text>
          </View>
        ) : null}

        {phase === 'confirm' && card ? (
          <View>
            <Text style={s.question}>{t('qp.record', { label: card.label })}</Text>
            {needTap ? <Text style={s.hint}>{t('qp.yes')} ↓</Text> : null}
            <View style={s.row}>
              <Pressable style={[s.btn, s.btnPrimary]} onPress={() => confirm(card, 'tap')} accessibilityRole="button">
                <Text style={s.btnPrimaryText}>{t('qp.yes')}</Text>
              </Pressable>
              <Pressable style={[s.btn, s.btnGhost]} onPress={() => decline(card)} accessibilityRole="button">
                <Text style={s.btnGhostText}>{t('qp.no')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {phase === 'type' ? (
          <View>
            <TextInput
              style={s.input}
              value={typed}
              onChangeText={setTyped}
              placeholder={t('qp.typeHint')}
              placeholderTextColor={colors.textFaint}
              autoFocus
              maxLength={100}
              returnKeyType="done"
              onSubmitEditing={() => typed.trim() && propose(typed.trim())}
            />
            <View style={s.row}>
              <Pressable
                style={[s.btn, s.btnPrimary, !typed.trim() && s.disabled]}
                disabled={!typed.trim()}
                onPress={() => propose(typed.trim())}
                accessibilityRole="button">
                <Text style={s.btnPrimaryText}>{t('qp.save')}</Text>
              </Pressable>
              <Pressable style={[s.btn, s.btnGhost]} onPress={() => { setPhase('start'); listen(); }} accessibilityRole="button">
                <Text style={s.btnGhostText}>{t('qp.speakInstead')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {phase === 'done' ? (
          <Text style={s.question}>{message}</Text>
        ) : null}

        {phase === 'signedOut' ? (
          <View>
            <Text style={s.question}>{t('qp.signedOut')}</Text>
            <View style={s.row}>
              <Pressable
                style={[s.btn, s.btnPrimary]}
                onPress={() => quickPay.openApp()}
                accessibilityRole="button">
                <Text style={s.btnPrimaryText}>{t('qp.openApp')}</Text>
              </Pressable>
              <Pressable
                style={[s.btn, s.btnGhost]}
                onPress={close}
                accessibilityRole="button">
                <Text style={s.btnGhostText}>{t('qp.close')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {phase === 'error' ? (
          <View>
            <Text style={s.question}>{message}</Text>
            <View style={s.row}>
              <Pressable style={[s.btn, s.btnPrimary]} onPress={() => listen()} accessibilityRole="button">
                <Text style={s.btnPrimaryText}>{t('qp.retry')}</Text>
              </Pressable>
              <Pressable style={[s.btn, s.btnGhost]} onPress={() => setPhase('type')} accessibilityRole="button">
                <Text style={s.btnGhostText}>{t('qp.typeInstead')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = (c: ReturnType<typeof useTheme>['colors']) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent', justifyContent: 'flex-end' },
    backdrop: { ...StyleSheet.absoluteFill },
    card: {
      backgroundColor: c.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingHorizontal: 20,
      paddingTop: 10,
      paddingBottom: 24,
      minHeight: 190,
    },
    grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: c.border, marginBottom: 12 },
    line: { color: c.textMuted, fontSize: 15, marginBottom: 12, textAlign: 'center' },
    center: { alignItems: 'center', gap: 10, paddingVertical: 6 },
    mic: { width: 64, height: 64, borderRadius: 32, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' },
    micGlyph: { fontSize: 28 },
    status: { color: c.text, fontSize: 18, textAlign: 'center', minHeight: 26 },
    link: { color: c.accent, fontSize: 15, paddingVertical: 8 },
    question: { color: c.text, fontSize: 20, fontWeight: '600', textAlign: 'center', marginBottom: 16 },
    hint: { color: c.textMuted, fontSize: 14, textAlign: 'center', marginBottom: 8 },
    row: { flexDirection: 'row', gap: 12 },
    btn: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    btnPrimary: { backgroundColor: c.accent },
    btnPrimaryText: { color: c.onAccent, fontSize: 17, fontWeight: '600' },
    btnGhost: { borderWidth: 1, borderColor: c.borderStrong },
    btnGhostText: { color: c.text, fontSize: 17 },
    disabled: { opacity: 0.4 },
    input: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 14, paddingHorizontal: 14, minHeight: 48, fontSize: 17, color: c.text, marginBottom: 12 },
  });
