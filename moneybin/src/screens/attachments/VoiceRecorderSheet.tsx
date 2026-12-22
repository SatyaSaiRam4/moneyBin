import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VOICE_MAX_MS } from '../../api/attachmentTypes';
import { DEMO_VOICE_URI } from '../../api/mock/mockMediaAssets';
import {
  BigActionButton,
  Button,
  InfoNote,
  ProgressBar,
  Sheet,
  SwitchRow,
  TextField,
} from '../../components';
import {
  formatDuration,
  MediaError,
  mediaCapture,
  type Recording,
} from '../../native/mediaCapture';
import { SpeechError, speechToText } from '../../native/speechToText';
import { usePrefs } from '../../state/PrefsContext';
import { useApi } from '../../state/SessionContext';
import { radii, spacing, type, useTheme } from '../../theme';

export interface VoiceNoteDraft extends Recording {
  transcript: string | null;
  /** also use the transcript as the payment's purpose/note */
  useAsNote: boolean;
}

const BARS = 36;

/** Live waveform from amplitude levels (0..1), newest on the right. */
export function Waveform({
  levels,
  color,
  height = 56,
}: {
  levels: number[];
  color: string;
  height?: number;
}) {
  const shown = levels.slice(-BARS);
  const padded = [...Array(Math.max(0, BARS - shown.length)).fill(0), ...shown];
  return (
    <View
      style={[styles.wave, { height }]}
      accessible
      accessibilityLabel="waveform"
      importantForAccessibility="no-hide-descendants"
    >
      {padded.map((l, i) => {
        const dynamic = {
          height: Math.max(3, Math.round(l * height)),
          backgroundColor: color,
          opacity: l > 0 ? 0.55 + l * 0.45 : 0.25,
        };
        return <View key={i} style={[styles.bar, dynamic]} />;
      })}
    </View>
  );
}

/** Big round gold record / stop button. */
function RecordButton({
  recording,
  onPress,
  label,
}: {
  recording: boolean;
  onPress: () => void;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="voice-record-button"
      style={({ pressed }) => [
        styles.recOuter,
        {
          borderColor: colors.hairlineGold,
          backgroundColor: colors.goldMuted,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
      ]}
    >
      <View style={[styles.recInner, { backgroundColor: colors.gold }]}>
        <View
          style={
            recording
              ? [styles.stopGlyph, { backgroundColor: colors.onGold }]
              : [styles.dotGlyph, { backgroundColor: colors.onGold }]
          }
        />
      </View>
    </Pressable>
  );
}

/**
 * Record a voice note (≤ 60 s) with a live waveform, play it back, optionally dictate a text note.
 * Dictation is a separate step (not while recording): Android can't transcribe a saved file and two
 * simultaneous microphone users are unreliable across phones.
 */
export function VoiceRecorderSheet({
  visible,
  onClose,
  onSave,
  noteEmpty = true,
  saving,
}: {
  visible: boolean;
  onClose: () => void;
  onSave: (draft: VoiceNoteDraft) => void;
  /** the payment has no purpose yet → default "use as purpose" on */
  noteEmpty?: boolean;
  saving?: boolean;
}) {
  const { colors } = useTheme();
  const { t, prefs } = usePrefs();
  const api = useApi();
  const simulate = api.mode === 'demo' && !mediaCapture.isSupported();
  const canRecord = mediaCapture.isSupported() || simulate;

  const [phase, setPhase] = useState<'idle' | 'recording' | 'recorded'>(
    'idle',
  );
  const [levels, setLevels] = useState<number[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [rec, setRec] = useState<Recording | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [useAsNote, setUseAsNote] = useState(noteEmpty);
  const [canDictate, setCanDictate] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [partial, setPartial] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sim = useRef<ReturnType<typeof setInterval> | null>(null);
  const savedRef = useRef(false);
  const recRef = useRef<Recording | null>(null);
  recRef.current = rec;

  const reset = useCallback(() => {
    setPhase('idle');
    setLevels([]);
    setElapsed(0);
    setRec(null);
    setPlaying(false);
    setProgress(0);
    setTranscript('');
    setPartial('');
    setError(null);
    savedRef.current = false;
  }, []);

  useEffect(() => {
    if (!visible) {
      return;
    }
    reset();
    setUseAsNote(noteEmpty);
    speechToText.isAvailable().then(setCanDictate);
    const subs = [
      mediaCapture.onAmplitude(e => {
        setLevels(l => [...l.slice(-BARS + 1), e.level]);
        setElapsed(e.elapsedMs);
      }),
      mediaCapture.onAutoStopped(r => {
        setRec(r);
        setElapsed(r.durationMs);
        setPhase('recorded');
      }),
      mediaCapture.onProgress(e =>
        setProgress(e.durationMs ? e.positionMs / e.durationMs : 0),
      ),
      mediaCapture.onEnded(() => {
        setPlaying(false);
        setProgress(0);
      }),
      speechToText.onPartial(e => setPartial(e.text)),
    ];
    return () => {
      subs.forEach(s => s.remove());
      if (sim.current) {
        clearInterval(sim.current);
        sim.current = null;
      }
      mediaCapture.stopAudio();
      mediaCapture.cancelRecording();
      speechToText.cancel();
      // discarded (not saved) recordings are removed from the cache
      if (!savedRef.current && recRef.current) {
        mediaCapture.deleteTemp(recRef.current.uri);
      }
    };
  }, [visible, noteEmpty, reset]);

  const stopSim = (ms: number) => {
    if (sim.current) {
      clearInterval(sim.current);
      sim.current = null;
    }
    const r: Recording = {
      uri: DEMO_VOICE_URI,
      durationMs: ms,
      size: Math.max(2000, Math.round(ms * 8)),
      mimeType: 'audio/mp4',
    };
    setRec(r);
    setPhase('recorded');
  };

  const start = async () => {
    setError(null);
    if (rec) {
      await mediaCapture.deleteTemp(rec.uri);
      setRec(null);
    }
    setLevels([]);
    setElapsed(0);
    if (simulate) {
      const began = Date.now();
      setPhase('recording');
      sim.current = setInterval(() => {
        const ms = Date.now() - began;
        setElapsed(ms);
        setLevels(l => [
          ...l.slice(-BARS + 1),
          0.25 + 0.6 * Math.abs(Math.sin(ms / 230)),
        ]);
        if (ms >= VOICE_MAX_MS) {
          stopSim(VOICE_MAX_MS);
        }
      }, 100);
      return;
    }
    try {
      await mediaCapture.startRecording(VOICE_MAX_MS);
      setPhase('recording');
    } catch (e) {
      const code = e instanceof MediaError ? e.code : 'FAILED';
      setError(
        code === 'PERMISSION_DENIED'
          ? t('media.voice.micDenied')
          : code === 'UNSUPPORTED'
          ? t('media.voice.unsupported')
          : t('media.voice.failed'),
      );
    }
  };

  const stop = async () => {
    if (simulate) {
      stopSim(elapsed);
      return;
    }
    try {
      const r = await mediaCapture.stopRecording();
      setRec(r);
      setElapsed(r.durationMs);
      setPhase('recorded');
    } catch (e) {
      setPhase('idle');
      setError(
        e instanceof MediaError && e.code === 'TOO_SHORT'
          ? t('media.voice.tooShort')
          : t('media.voice.failed'),
      );
    }
  };

  const togglePlay = async () => {
    if (!rec) {
      return;
    }
    if (playing) {
      await mediaCapture.stopAudio();
      setPlaying(false);
      return;
    }
    try {
      setPlaying(true);
      await mediaCapture.playAudio(rec.uri, rec.durationMs);
    } catch {
      setPlaying(false);
      setError(t('media.voice.playFailed'));
    }
  };

  const dictate = async () => {
    setError(null);
    setPartial('');
    setDictating(true);
    try {
      const text = await speechToText.dictate(prefs.language);
      if (text) {
        setTranscript(prev => (prev.trim() ? `${prev.trim()} ${text}` : text));
      }
    } catch (e) {
      const code = e instanceof SpeechError ? e.code : 'FAILED';
      if (code !== 'CANCELLED') {
        setError(
          code === 'NO_MATCH'
            ? t('media.dictate.noMatch')
            : code === 'PERMISSION_DENIED'
            ? t('media.voice.micDenied')
            : code === 'UNAVAILABLE'
            ? t('media.dictate.unavailable')
            : t('media.dictate.failed'),
        );
      }
    } finally {
      setDictating(false);
      setPartial('');
    }
  };

  const recording = phase === 'recording';
  const shownMs = phase === 'recorded' && rec ? rec.durationMs : elapsed;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('media.voice.title')}
      subtitle={t('media.voice.subtitle')}
      tall
      footer={
        <>
          <BigActionButton
            glyph="check"
            label={t('media.voice.save')}
            disabled={!rec || recording || dictating}
            loading={saving}
            testID="voice-save"
            onPress={() => {
              if (rec) {
                savedRef.current = true;
                onSave({
                  ...rec,
                  transcript: transcript.trim() || null,
                  useAsNote: useAsNote && !!transcript.trim(),
                });
              }
            }}
          />
          <Button
            icon="close" label={t('common.cancel')}
            variant="ghost"
            onPress={onClose}
            testID="voice-cancel"
          />
        </>
      }
    >
      {!canRecord ? (
        <InfoNote tone="muted" text={t('media.voice.unsupported')} />
      ) : (
        <View style={styles.center}>
          <Waveform
            levels={levels}
            color={recording ? colors.gold : colors.goldLight}
          />
          {recording ? (
            <View style={styles.recLine} testID="voice-recording-line">
              <View style={[styles.recDot, { backgroundColor: colors.moneyOut }]} />
              <Text style={[type.label, { color: colors.moneyOut }]}>
                {t('dt.recording')} · {t('dt.tapStop')}
              </Text>
            </View>
          ) : phase === 'recorded' ? (
            <Text style={[type.label, { color: colors.moneyIn, marginTop: spacing.sm }]} testID="voice-saved-line">
              {t('dt.saved')}
            </Text>
          ) : null}
          <Text
            style={[type.amountLarge, styles.timer, { color: colors.text }]}
            accessibilityLabel={t('media.voice.timerA11y', {
              time: formatDuration(shownMs),
            })}
          >
            {formatDuration(shownMs)}
            <Text style={[type.small, { color: colors.textMuted }]}>
              {'  / '}
              {formatDuration(VOICE_MAX_MS)}
            </Text>
          </Text>
          {phase !== 'recorded' ? (
            <>
              <RecordButton
                recording={recording}
                onPress={recording ? stop : start}
                label={
                  recording ? t('media.voice.stop') : t('media.voice.record')
                }
              />
              <Text style={[type.body, styles.hint, { color: colors.textMuted }]}>
                {recording ? t('media.voice.tapToStop') : t('media.voice.tapToRecord')}
              </Text>
            </>
          ) : (
            <View style={styles.full}>
              <ProgressBar progress={progress} accessibilityLabel={t('media.voice.progressA11y', { pct: Math.round(progress * 100) })} />
              <View style={styles.row}>
                <Button
                  icon={playing ? 'stop' : 'play'}
                  label={
                    playing
                      ? t('media.voice.stopPlayback')
                      : t('media.voice.play')
                  }
                  variant="outline"
                  onPress={togglePlay}
                  style={styles.flex}
                  testID="voice-play"
                />
                <View style={styles.gap} />
                <Button
                  icon="refresh" label={t('media.voice.reRecord')}
                  variant="ghost"
                  onPress={start}
                  style={styles.flex}
                  testID="voice-rerecord"
                />
              </View>
            </View>
          )}
        </View>
      )}

      {error ? <InfoNote tone="warning" text={error} /> : null}

      <View style={styles.dictate}>
        <TextField
          label={t('media.dictate.label')}
          value={dictating && partial ? partial : transcript}
          onChangeText={setTranscript}
          placeholder={t('media.dictate.placeholder')}
          multiline
        />
        {canDictate ? (
          <Button
            icon={dictating ? 'voice' : 'mic'}
            label={
              dictating
                ? t('media.dictate.listening')
                : t('media.dictate.button')
            }
            variant="outline"
            disabled={recording}
            onPress={dictating ? () => speechToText.stop() : dictate}
            accessibilityHint={t('media.dictate.hint')}
          />
        ) : null}
        {transcript.trim() ? (
          <SwitchRow
            title={t('media.dictate.useAsNote')}
            value={useAsNote}
            onValueChange={setUseAsNote}
          />
        ) : null}
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {t('media.voice.privacy')}
        </Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', paddingVertical: spacing.sm },
  wave: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  bar: { width: 4, borderRadius: 2 },
  timer: { marginTop: spacing.sm, marginBottom: spacing.md },
  recLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  recDot: { width: 10, height: 10, borderRadius: 5 },
  recOuter: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recInner: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotGlyph: { width: 26, height: 26, borderRadius: 13 },
  stopGlyph: { width: 24, height: 24, borderRadius: radii.sm / 2 },
  hint: { marginTop: spacing.sm },
  full: { width: '100%' },
  row: { flexDirection: 'row', marginTop: spacing.md },
  flex: { flex: 1 },
  gap: { width: spacing.sm },
  dictate: { marginTop: spacing.md },
});
