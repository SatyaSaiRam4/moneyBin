import { BRAND } from '../../theme/brand';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  Attachment,
  AttachmentVariant,
} from '../../api/attachmentTypes';
import { DEMO_RECEIPT_PNG_A } from '../../api/mock/mockMediaAssets';
import { Badge, Button, Icon, ListRow, Sheet } from '../../components';
import {
  formatDuration,
  MediaError,
  mediaCapture,
  type CapturedImage,
} from '../../native/mediaCapture';
import { attachmentAudioUri, attachmentImageUri } from '../../services/receiptMedia';
import { usePrefs } from '../../state/PrefsContext';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { MIN_TOUCH, radii, spacing, type, useTheme } from '../../theme';

/** Camera / gallery chooser for a receipt photo (demo mode without a camera offers a sample). */
export function AddReceiptSheet({
  visible,
  onClose,
  onPicked,
}: {
  visible: boolean;
  onClose: () => void;
  onPicked: (img: CapturedImage) => void;
}) {
  const { t } = usePrefs();
  const api = useApi();
  const { show } = useToast();
  const supported = mediaCapture.isSupported();
  const run = async (fn: () => Promise<CapturedImage | null>) => {
    onClose();
    try {
      const img = await fn();
      if (img) {
        onPicked(img);
      }
    } catch (e) {
      const code = e instanceof MediaError ? e.code : 'FAILED';
      show({
        message:
          code === 'NO_CAMERA'
            ? t('media.receipt.noCamera')
            : t('media.receipt.pickFailed'),
        tone: 'error',
      });
    }
  };
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('media.receipt.addTitle')}
      subtitle={t('media.receipt.addSub')}
    >
      {supported ? (
        <>
          <ListRow
            icon="camera" title={t('media.receipt.camera')}
            subtitle={t('media.receipt.cameraSub')}
            chevron
            onPress={() => run(() => mediaCapture.captureReceiptPhoto())}
            accessibilityLabel={`${t('media.receipt.camera')}. ${t(
              'media.receipt.cameraSub',
            )}`}
          />
          <ListRow
            icon="image" title={t('media.receipt.gallery')}
            subtitle={t('media.receipt.gallerySub')}
            chevron
            onPress={() => run(() => mediaCapture.pickReceiptImage())}
            accessibilityLabel={`${t('media.receipt.gallery')}. ${t(
              'media.receipt.gallerySub',
            )}`}
            divider={api.mode === 'demo'}
          />
        </>
      ) : (
        <Text style={[type.body, styles.mb]}>
          {t('media.receipt.unsupported')}
        </Text>
      )}
      {api.mode === 'demo' ? (
        <ListRow
          icon="receipt" title={t('media.receipt.sample')}
          subtitle={t('media.receipt.sampleSub')}
          chevron
          divider={false}
          onPress={() =>
            run(async () => ({
              uri: DEMO_RECEIPT_PNG_A,
              width: 96,
              height: 128,
              size: 160_000,
            }))
          }
          accessibilityLabel={t('media.receipt.sample')}
        />
      ) : null}
    </Sheet>
  );
}

/** Loads a server attachment as an in-memory data URI (or uses a local file/data URI). */
export function useAttachmentImage(
  attachmentId: string | null,
  localUri?: string | null,
  variant: AttachmentVariant = 'full',
): { uri: string | null; error: boolean } {
  const api = useApi();
  const [uri, setUri] = useState<string | null>(localUri ?? null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (localUri) {
      setUri(localUri);
      return;
    }
    if (!attachmentId) {
      return;
    }
    let alive = true;
    setError(false);
    attachmentImageUri(api, attachmentId, variant)
      .then(u => alive && setUri(u))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [api, attachmentId, localUri, variant]);
  return { uri, error };
}

export function ReceiptThumb({
  attachmentId,
  localUri,
  pending,
  onPress,
  label,
}: {
  attachmentId?: string | null;
  localUri?: string | null;
  pending?: boolean;
  onPress?: () => void;
  label: string;
}) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  // the list chip only needs the small thumbnail (~20 KB instead of the ~250 KB photo)
  const { uri, error } = useAttachmentImage(
    attachmentId ?? null,
    localUri,
    'thumb',
  );
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'imagebutton' : 'image'}
      accessibilityLabel={label}
      style={[
        styles.thumb,
        { borderColor: colors.hairlineGold, backgroundColor: colors.surface2 },
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={styles.thumbImg} resizeMode="cover" />
      ) : error ? (
        <Icon name="alert" size={18} color={colors.textMuted} />
      ) : (
        <ActivityIndicator color={colors.gold} />
      )}
      {pending ? (
        <View style={styles.thumbBadge}>
          <Badge label={t('media.pendingUpload')} tone="warning" />
        </View>
      ) : null}
    </Pressable>
  );
}

/** Voice-note chip: ▶ duration, with playback progress. */
export function VoiceChip({
  attachmentId,
  localUri,
  durationMs,
  transcript,
  pending,
  onLongPress,
  onDelete,
}: {
  attachmentId?: string | null;
  localUri?: string | null;
  durationMs: number;
  transcript?: string | null;
  pending?: boolean;
  onLongPress?: () => void;
  /** A small trash button on the right of the row. */
  onDelete?: () => void;
}) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const api = useApi();
  const { show } = useToast();
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);

  useEffect(() => {
    if (!playing) {
      return;
    }
    const subs = [
      mediaCapture.onProgress(e => setPos(e.positionMs)),
      mediaCapture.onEnded(() => {
        setPlaying(false);
        setPos(0);
      }),
    ];
    return () => subs.forEach(s => s.remove());
  }, [playing]);

  useEffect(
    () => () => {
      if (playing) {
        mediaCapture.stopAudio();
      }
    },
    [playing],
  );

  const toggle = async () => {
    if (playing) {
      await mediaCapture.stopAudio();
      setPlaying(false);
      return;
    }
    try {
      const uri =
        localUri ?? (attachmentId ? await attachmentAudioUri(api, attachmentId) : null);
      if (!uri) {
        return;
      }
      setPlaying(true);
      await mediaCapture.playAudio(uri, durationMs);
    } catch {
      setPlaying(false);
      show({ message: t('media.voice.playFailed'), tone: 'error' });
    }
  };

  const frac = durationMs ? Math.min(1, pos / durationMs) : 0;
  return (
    <View
      style={[
        styles.chip,
        { borderColor: colors.hairlineGold, backgroundColor: colors.goldMuted },
      ]}
    >
    <Pressable
      onPress={toggle}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={
        playing
          ? t('media.voice.chipStopA11y')
          : t('media.voice.chipPlayA11y', { time: formatDuration(durationMs) })
      }
      accessibilityHint={onLongPress ? t('media.voice.chipHint') : undefined}
      style={styles.chipBody}
    >
      <View style={styles.chipTop}>
        <View
          style={[
            styles.playCircle,
            { backgroundColor: colors.gold },
          ]}
        >
          {playing ? (
            <View style={[styles.pauseGlyph, { backgroundColor: colors.onGold }]} />
          ) : (
            <View style={[styles.playGlyph, { borderLeftColor: colors.onGold }]} />
          )}
        </View>
        <Text style={[type.body, styles.chipText, { color: colors.goldLight }]}>
          {playing ? `${t('dt.stop')} · ${formatDuration(pos)}` : `${t('dt.play')} · ${formatDuration(durationMs)}`}
        </Text>
        {pending ? <Badge label={t('media.pendingUpload')} tone="warning" /> : null}
      </View>
      <View style={[styles.chipTrack, { backgroundColor: colors.surface3 }]}>
        <View
          style={[
            styles.chipFill,
            { width: `${Math.round(frac * 100)}%`, backgroundColor: colors.gold },
          ]}
        />
      </View>
      {transcript ? (
        <Text
          numberOfLines={3}
          style={[type.caption, styles.chipTranscript, { color: colors.textMuted }]}
        >
          “{transcript}”
        </Text>
      ) : null}
    </Pressable>
    {onDelete ? (
      <Pressable
        onPress={onDelete}
        accessibilityRole="button"
        accessibilityLabel={t('media.delete')}
        hitSlop={8}
        style={styles.trash}
        testID="voice-delete"
      >
        <Icon name="trash" size={20} color={colors.moneyOut} />
      </Pressable>
    ) : null}
    </View>
  );
}

/** Full-screen receipt viewer; tap the image to toggle 1× / 2.5× zoom. */
export function ReceiptViewer({
  attachment,
  localUri,
  onClose,
  onDelete,
  onRead,
}: {
  attachment: Attachment | null;
  localUri?: string | null;
  onClose: () => void;
  onDelete?: () => void;
  onRead?: () => void;
}) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const insets = useSafeAreaInsets();
  const [zoom, setZoom] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const { uri, error } = useAttachmentImage(attachment?.id ?? null, localUri);
  const visible = !!attachment || !!localUri;
  useEffect(() => setZoom(false), [attachment?.id, localUri]);
  const scale = zoom ? 2.5 : 1;
  return (
    <Modal
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View
        style={[
          styles.viewer,
          { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.md },
        ]}
      >
        <View style={styles.viewerBar}>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            hitSlop={10}
            style={styles.closeBtn}
            testID="receipt-viewer-close"
          >
            <Icon name="close" color={BRAND.viewer.text} />
            <Text style={[type.button, styles.closeText]}>
              {t('common.close')}
            </Text>
          </Pressable>
          <Text style={[type.bodyStrong, styles.viewerTitle]}>
            {t('media.receipt.viewerTitle')}
          </Text>
        </View>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.viewerBody}
          horizontal={false}
          onLayout={e =>
            setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
          }
        >
          <ScrollView horizontal contentContainerStyle={styles.viewerBody}>
            <Pressable
              onPress={() => setZoom(z => !z)}
              accessibilityRole="imagebutton"
              accessibilityLabel={zoom ? t('media.receipt.zoomOut') : t('media.receipt.zoomIn')}
            >
              {uri ? (
                <Image
                  source={{ uri }}
                  resizeMode="contain"
                  style={{
                    width: Math.max(1, size.w) * scale,
                    height: Math.max(1, size.h) * scale,
                  }}
                />
              ) : error ? (
                <Text style={[type.body, { color: colors.textMuted }]}>
                  {t('media.receipt.loadFailed')}
                </Text>
              ) : (
                <ActivityIndicator color={colors.gold} />
              )}
            </Pressable>
          </ScrollView>
        </ScrollView>
        <Text style={[type.body, styles.viewerHint]}>
          {t('media.receipt.zoomHint')}
        </Text>
        <View style={styles.viewerActions}>
          {onRead ? (
            <Button
              icon="refresh" label={t('media.ocr.readAgain')}
              variant="outline"
              onPress={onRead}
              style={styles.flex}
            />
          ) : null}
          {onRead && onDelete ? <View style={styles.gap} /> : null}
          {onDelete ? (
            <Button
              icon="trash" label={t('media.delete')}
              variant="danger"
              onPress={onDelete}
              style={styles.flex}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  mb: { marginBottom: spacing.md },
  flex: { flex: 1 },
  gap: { width: spacing.sm },
  thumb: {
    width: 84,
    height: 108,
    borderRadius: radii.md,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    marginBottom: spacing.sm,
  },
  thumbImg: { width: '100%', height: '100%' },
  thumbBadge: { position: 'absolute', bottom: 4, left: 4, right: 4 },
  chip: {
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
    marginTop: spacing.xs,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  chipBody: { flex: 1 },
  trash: { padding: spacing.xs },
  chipTop: { flexDirection: 'row', alignItems: 'center' },
  playCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playGlyph: {
    width: 0,
    height: 0,
    marginLeft: 3,
    borderTopWidth: 6,
    borderBottomWidth: 6,
    borderLeftWidth: 10,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  pauseGlyph: { width: 10, height: 10, borderRadius: 2 },
  chipText: { marginLeft: spacing.sm, marginRight: spacing.sm, fontWeight: '600' },
  chipTrack: { height: 3, borderRadius: 3, marginTop: spacing.sm, overflow: 'hidden' },
  chipFill: { height: 3 },
  chipTranscript: { marginTop: spacing.xs, fontStyle: 'italic' },
  viewer: { flex: 1, backgroundColor: BRAND.viewer.bg },
  viewerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  viewerTitle: { flex: 1, textAlign: 'right', color: BRAND.viewer.text },
  closeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH,
    paddingRight: spacing.md,
  },
  closeText: { color: BRAND.viewer.text, marginLeft: spacing.sm },
  viewerBody: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  viewerHint: { textAlign: 'center', color: BRAND.viewer.hint, marginVertical: spacing.sm },
  viewerActions: { flexDirection: 'row', paddingHorizontal: spacing.lg },
});
