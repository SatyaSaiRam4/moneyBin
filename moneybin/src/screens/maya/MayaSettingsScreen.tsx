import { Icon } from '../../components/Icon';
/**
 * Settings → Maya (voice). Plain words, white design. Sections: on/off, talking, language, voice
 * (with ▶ preview), speed and tone, privacy of voice, microphone, "Hey Maya" anytime, phone assistant,
 * Test Maya, Restore defaults.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  BigActionButton,
  ProgressBar,
  Card,
  InfoNote,
  ListRow,
  MayaAvatar,
  menuCardStyle,
  Screen,
  SectionHeader,
  SegmentedTabs,
  Sheet,
  SwitchRow,
} from '../../components';
import type { Lang } from '../../i18n';
import {
  DEFAULT_MAYA_PREFS,
  mayaPrefs,
  type MayaPrefs,
} from '../../maya/prefs';
import { getVoiceEngine } from '../../maya/voiceEngine';
import { assistant } from '../../native/assistant';
import type { VoiceOption } from '../../native/textToSpeech';
import { wakeWord, type WakeStatus } from '../../native/wakeWord';
import { usePrefs } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { MIN_TOUCH, radii, spacing, type, useTheme } from '../../theme';

const card = [menuCardStyle, { marginTop: spacing.sm }];

function Stepper({
  label,
  value,
  min,
  max,
  step,
  low,
  high,
  onChange,
  testID,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  low: string;
  high: string;
  onChange: (v: number) => void;
  testID: string;
}) {
  const { colors } = useTheme();
  const clamp = (v: number) =>
    Math.round(Math.min(max, Math.max(min, v)) * 100) / 100;
  const btn = (txt: string, a11y: string, d: number, id: string) => (
    <Pressable
      onPress={() => onChange(clamp(value + d))}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={[styles.stepBtn, { borderColor: colors.borderStrong }]}
      testID={id}
    >
      <Text style={[type.heading, { color: colors.accent }]}>{txt}</Text>
    </Pressable>
  );
  return (
    <View style={styles.stepRow}>
      <View style={styles.flex}>
        <Text style={[type.bodyStrong, { color: colors.text }]}>{label}</Text>
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {low} · {value.toFixed(2)} · {high}
        </Text>
      </View>
      {btn('−', `${label} − ${low}`, -step, `${testID}-down`)}
      {btn('+', `${label} + ${high}`, step, `${testID}-up`)}
    </View>
  );
}

export function MayaSettingsScreen() {
  const { prefs, update, t } = usePrefs();
  const { colors } = useTheme();
  const { show } = useToast();
  const v = mayaPrefs(prefs.maya);
  const lang: Lang = prefs.language;
  const set = useCallback(
    (patch: Partial<MayaPrefs>) =>
      update({ maya: { ...mayaPrefs(prefs.maya), ...patch } }),
    [prefs.maya, update],
  );

  // ---- microphone permission
  const [mic, setMic] = useState<boolean | null>(null);
  const refreshMic = useCallback(async () => {
    if (Platform.OS !== 'android') {
      return;
    }
    setMic(await PermissionsAndroid.check('android.permission.RECORD_AUDIO'));
  }, []);

  // ---- voices
  const [voices, setVoices] = useState<VoiceOption[] | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const engine = getVoiceEngine();
  useEffect(() => {
    let alive = true;
    engine.voices(lang).then(l => alive && setVoices(l));
    return () => {
      alive = false;
    };
  }, [engine, lang]);

  // ---- wake word + assistant
  const [wake, setWake] = useState<WakeStatus | null>(null);
  const [disclosure, setDisclosure] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const [wakeErr, setWakeErr] = useState('');
  const [isAssistant, setIsAssistant] = useState(false);
  const refresh = useCallback(async () => {
    setWake(await wakeWord.status());
    setIsAssistant(await assistant.isDefault());
    refreshMic();
  }, [refreshMic]);
  useEffect(() => {
    refresh();
    const sub = wakeWord.onProgress(e => setPct(e.percent));
    return () => sub.remove();
  }, [refresh]);

  const stopPreview = useRef(false);
  const speakWith = async (text: string, voice?: string) => {
    stopPreview.current = false;
    await engine.stop();
    const r = await engine.speak(text, lang, {
      voice,
      rate: v.rate,
      pitch: v.pitch,
      allowNetwork: !v.offlineVoiceOnly,
    });
    if (!r.spoken && r.reason === 'no-voice') {
      show({ message: t('mv.err.noVoice') });
    }
  };

  const preview = async (name?: string) => {
    setPreviewing(name ?? 'auto');
    await speakWith(t('mv.set.previewText'), name);
    setPreviewing(null);
  };

  const chosen = v.voice[lang];
  const pickVoice = (name?: string) => {
    const next = { ...v.voice };
    if (name) {
      next[lang] = name;
    } else {
      delete next[lang];
    }
    set({ voice: next });
  };

  const allowMic = async () => {
    const r = await PermissionsAndroid.request(
      'android.permission.RECORD_AUDIO',
    );
    setMic(r === PermissionsAndroid.RESULTS.GRANTED);
    return r === PermissionsAndroid.RESULTS.GRANTED;
  };

  const turnOnWake = async () => {
    setWakeErr('');
    if (!(await allowMic())) {
      setWakeErr(t('mv.err.micDenied'));
      return;
    }
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      await PermissionsAndroid.request(
        'android.permission.POST_NOTIFICATIONS',
      ).catch(() => null);
    }
    try {
      if (!wake?.modelInstalled) {
        setPct(0);
        await wakeWord.downloadModel();
      }
      await wakeWord.enable();
      set({ wakeSystem: true });
      setDisclosure(false);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      setWakeErr(
        code === 'START_REFUSED' ? t('mv.wake.refused') : t('mv.wake.failed'),
      );
    } finally {
      setPct(null);
      refresh();
    }
  };

  const turnOffWake = async () => {
    await wakeWord.disable();
    set({ wakeSystem: false });
    refresh();
  };

  const restore = () => {
    update({ maya: { ...DEFAULT_MAYA_PREFS, voice: {} } });
    wakeWord.disable();
    show({ message: t('mv.set.restored') });
  };

  const test = () => speakWith(t('mv.set.previewText'), chosen);

  const [tab, setTab] = useState<'listen' | 'voice'>('listen');
  const wakeOn = v.wakeSystem && !!wake?.enabled;

  return (
    <Screen back title={t('mv.set.title')}>
      <View style={styles.hero}>
        <MayaAvatar state={previewing ? 'speaking' : 'idle'} size={84} />
      </View>

      <View style={styles.tabs}>
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          testIDPrefix="maya-tab"
          options={[
            { value: 'listen', label: t('v4.listen') },
            { value: 'voice', label: t('v4.voice') },
          ]}
        />
      </View>

      {tab === 'listen' ? (
        <>
          <Card padded={false} style={card}>
            <View style={styles.pad}>
              <SwitchRow
                icon="mic"
                title={t('mv.set.enable')}
                value={v.enabled}
                onValueChange={x => set({ enabled: x })}
              />
              <SwitchRow
                icon="speaker"
                title={t('mv.set.speak')}
                value={v.speak}
                onValueChange={x => set({ speak: x })}
              />
              <SwitchRow
                icon="chat"
                title={t('mv.set.conv')}
                value={v.conversation}
                onValueChange={x => set({ conversation: x })}
              />
              <SwitchRow
                icon="language"
                title={t('mv.set.langAuto')}
                value={v.autoLanguage}
                onValueChange={x => set({ autoLanguage: x })}
              />
            </View>
          </Card>

          <Card padded={false} style={card}>
            <ListRow
              title={t('mv.set.mic')}
              subtitle={
                mic === null
                  ? undefined
                  : mic
                  ? t('mv.set.micOn')
                  : t('mv.set.micOff')
              }
              right={
                mic ? undefined : (
                  <Pressable
                    onPress={allowMic}
                    accessibilityRole="button"
                    style={[styles.preview, { borderColor: colors.accent }]}
                    testID="mic-allow"
                  >
                    <Text style={[type.label, { color: colors.accent }]}>
                      {t('mv.set.micAllow')}
                    </Text>
                  </Pressable>
                )
              }
              divider={false}
            />
          </Card>

          <SectionHeader title={t('mv.set.wake')} />
          <Card padded={false} style={card}>
            <View style={styles.pad}>
              {wake && !wake.supported ? (
                <Text style={[type.body, { color: colors.textMuted }]}>
                  {t('mv.set.wakeUnavailable')}
                </Text>
              ) : (
                <SwitchRow
                  icon="voice"
                  title={t('mv.set.wake')}
                  value={wakeOn}
                  disabled={!wake?.supported || pct !== null}
                  onValueChange={on =>
                    on ? setDisclosure(true) : turnOffWake()
                  }
                />
              )}
            </View>
            {wake?.supported && wake.quietEnabled ? (
              <Text
                style={[type.caption, styles.note, { color: colors.textMuted }]}
              >
                {t('mv.set.quiet', {
                  from: wake.quietStart,
                  to: wake.quietEnd,
                })}
              </Text>
            ) : null}
          </Card>

          {assistant.supported() ? (
            <Card padded={false} style={card}>
              <ListRow
                title={
                  isAssistant ? t('mv.set.assistantOn') : t('mv.set.assistant')
                }
                right={
                  isAssistant ? undefined : (
                    <Text style={[type.label, { color: colors.accent }]}>
                      {t('mv.set.assistantOpen')}
                    </Text>
                  )
                }
                onPress={() => assistant.openSettings()}
                divider={false}
                testID="assistant-open"
              />
            </Card>
          ) : null}
        </>
      ) : (
        <>
          <SectionHeader title={t('mv.set.voice')} />
          <Card padded={false} style={card}>
            <ListRow
              title={t('mv.set.voiceAuto')}
              right={
                !chosen ? (
                  <Icon name="check" size={20} color={colors.accent} />
                ) : undefined
              }
              onPress={() => pickVoice(undefined)}
              testID="voice-auto"
            />
            {(voices ?? []).slice(0, 8).map((o, i) => (
              <ListRow
                key={o.name}
                title={t('mv.set.voiceN', { n: i + 1 })}
                subtitle={o.network ? t('mv.set.voiceNet') : undefined}
                right={
                  <View style={styles.rowRight}>
                    {chosen === o.name ? (
                      <Icon name="check" size={20} color={colors.accent} />
                    ) : null}
                    <Pressable
                      onPress={() => preview(o.name)}
                      accessibilityRole="button"
                      accessibilityLabel={`${t('mv.set.preview')} ${i + 1}`}
                      style={[styles.preview, { borderColor: colors.accent }]}
                      testID={`voice-preview-${i}`}
                    >
                      {previewing === o.name ? (
                        <Text style={[type.label, { color: colors.accent }]}>
                          …
                        </Text>
                      ) : (
                        <Icon name="play" size={24} color={colors.accent} />
                      )}
                    </Pressable>
                  </View>
                }
                onPress={() => pickVoice(o.name)}
                testID={`voice-${i}`}
              />
            ))}
          </Card>
          {voices && voices.length === 0 ? (
            <InfoNote tone="warning" text={t('mv.set.noVoices')} />
          ) : null}
          <BigActionButton
            label={t('mv.set.installVoice')}
            variant="secondary"
            onPress={() => engine.installVoiceData()}
            style={styles.gap}
            testID="voice-install"
          />

          <Card style={card}>
            <Stepper
              label={t('mv.set.speed')}
              value={v.rate}
              min={0.6}
              max={1.4}
              step={0.05}
              low={t('mv.set.slower')}
              high={t('mv.set.faster')}
              onChange={x => set({ rate: x })}
              testID="rate"
            />
            <Stepper
              label={t('mv.set.pitch')}
              value={v.pitch}
              min={0.8}
              max={1.3}
              step={0.05}
              low={t('mv.set.lower')}
              high={t('mv.set.higher')}
              onChange={x => set({ pitch: x })}
              testID="pitch"
            />
          </Card>

          <Card padded={false} style={card}>
            <View style={styles.pad}>
              <SwitchRow
                title={t('mv.set.offlineVoice')}
                value={v.offlineVoiceOnly}
                onValueChange={x => set({ offlineVoiceOnly: x })}
              />
              <SwitchRow
                title={t('mv.set.online')}
                value={v.onlineListening}
                onValueChange={x => set({ onlineListening: x })}
              />
            </View>
          </Card>

          <BigActionButton
            glyph="play"
            label={t('mv.set.test')}
            onPress={test}
            style={styles.gap}
            testID="maya-test"
          />
        </>
      )}
      <BigActionButton
        label={t('mv.set.restore')}
        variant="secondary"
        onPress={restore}
        style={styles.gap}
        testID="maya-restore"
      />

      <Sheet
        visible={disclosure}
        onClose={() => pct === null && setDisclosure(false)}
        title={t('mv.wake.title')}
      >
        <Text style={[type.body, { color: colors.text }]}>
          {t('mv.wake.what')}
        </Text>
        <Text style={[type.body, styles.gap, { color: colors.text }]}>
          {t('mv.wake.stays')}
        </Text>
        <Text style={[type.body, styles.gap, { color: colors.text }]}>
          {t('mv.wake.cost', { mb: wake?.modelMb ?? 38 })}
        </Text>
        <Text style={[type.body, styles.gap, { color: colors.text }]}>
          {t('mv.wake.off')}
        </Text>
        {wakeErr ? <InfoNote tone="warning" text={wakeErr} /> : null}
        {pct !== null ? (
          <View style={styles.gap} testID="wake-progress">
            <ProgressBar
              progress={pct / 100}
              color={colors.accent}
              height={10}
              accessibilityLabel={t('mv.wake.downloading', { n: pct })}
            />
            <Text
              style={[
                type.caption,
                styles.pctText,
                { color: colors.textMuted },
              ]}
            >
              {Math.round(((wake?.modelMb ?? 38) * pct) / 100)} /{' '}
              {wake?.modelMb ?? 38} MB
            </Text>
          </View>
        ) : null}
        <BigActionButton
          label={
            pct !== null
              ? t('mv.wake.downloading', { n: pct })
              : t('mv.wake.agree')
          }
          onPress={turnOnWake}
          disabled={pct !== null}
          style={styles.gap}
          testID="wake-agree"
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { alignItems: 'center', marginTop: spacing.md },
  tabs: { marginTop: spacing.lg },
  pad: { paddingHorizontal: spacing.lg },
  gap: { marginTop: spacing.lg },
  pctText: { marginTop: spacing.xs, textAlign: 'right' },
  note: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  preview: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepRow: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH },
  stepBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    marginLeft: spacing.sm,
    borderRadius: MIN_TOUCH / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
