import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Attachment, ParsedReceipt } from '../../api/attachmentTypes';
import type { Transaction } from '../../api/types';
import {
  BigActionButton,
  Button,
  InfoNote,
  SectionHeader,
} from '../../components';
import type { CapturedImage } from '../../native/mediaCapture';
import { isLocalId } from '../../services/offlineQueue';
import {
  pendingAttachments,
  submitAttachment,
  usePendingAttachments,
  type SubmitOutcome,
} from '../../services/pendingAttachments';
import { forgetAttachment, readReceipt } from '../../services/receiptMedia';
import { useData } from '../../state/DataContext';
import { usePrefs } from '../../state/PrefsContext';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import { ConfirmSheet } from '../shared/Pickers';
import {
  AddReceiptSheet,
  ReceiptThumb,
  ReceiptViewer,
  VoiceChip,
} from './AttachmentWidgets';
import { ReceiptReadCard } from './ReceiptReadCard';
import { VoiceRecorderSheet, type VoiceNoteDraft } from './VoiceRecorderSheet';

// receipts whose OCR card the user dismissed this session
const dismissedCards = new Set<string>();

/** Transaction detail → "Receipts & voice notes". */
export function AttachmentsSection({ t: tx }: { t: Transaction }) {
  const api = useApi();
  const mutate = useMutate();
  const { colors } = useTheme();
  const { t, prefs } = usePrefs();
  const { show } = useToast();
  const { invalidate } = useData();
  const local = isLocalId(tx.id);
  const query = useQuery(
    a =>
      local
        ? Promise.resolve([] as Attachment[])
        : a.listAttachments({ transaction_id: tx.id }),
    [tx.id, local],
  );
  const pending = usePendingAttachments(tx.id);
  const [sheet, setSheet] = useState<null | 'add' | 'voice'>(null);
  const [busy, setBusy] = useState<null | 'reading' | 'uploading'>(null);
  const [viewing, setViewing] = useState<Attachment | null>(null);
  const [viewingLocal, setViewingLocal] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Attachment | null>(null);
  const [, rerender] = useState(0);

  const items = query.data ?? [];
  const receipts = items.filter(a => a.kind === 'receipt');
  const voices = items.filter(a => a.kind === 'voice');
  const cards = receipts.filter(
    (a): a is Attachment & { ocr_json: ParsedReceipt } =>
      !!a.ocr_json && !dismissedCards.has(a.id),
  );

  const report = (o: SubmitOutcome, okKey: 'media.receipt.saved' | 'media.voice.saved') => {
    if (o.state === 'uploaded') {
      show({ message: t(okKey) });
    } else if (o.state === 'pending') {
      show({ message: t('media.pendingToast') });
    } else {
      show({ message: o.message, tone: 'error' });
    }
    invalidate();
  };

  const onPicked = async (img: CapturedImage) => {
    setBusy('reading');
    const ocr = await readReceipt(img.uri, {
      demo: api.mode === 'demo',
      lang: prefs.language,
    });
    setBusy('uploading');
    const outcome = await submitAttachment(api, {
      kind: 'receipt',
      uri: img.uri,
      mime_type: img.uri.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
      size_bytes: img.size,
      ocr_json: ocr,
      transaction_ref: tx.id,
    });
    setBusy(null);
    report(outcome, 'media.receipt.saved');
    if (outcome.state !== 'failed' && !ocr) {
      show({ message: t('media.ocr.couldNotRead') });
    }
  };

  const onVoice = async (d: VoiceNoteDraft) => {
    setSheet(null);
    setBusy('uploading');
    const outcome = await submitAttachment(api, {
      kind: 'voice',
      uri: d.uri,
      mime_type: d.mimeType || 'audio/mp4',
      size_bytes: d.size,
      duration_ms: d.durationMs,
      transcript: d.transcript,
      transaction_ref: tx.id,
    });
    setBusy(null);
    report(outcome, 'media.voice.saved');
    if (d.useAsNote && d.transcript && outcome.state !== 'failed') {
      await mutate(a => a.updateTransaction(tx.id, { note: d.transcript }), {
        success: t('media.dictate.noteSaved'),
      });
    }
  };

  const doDelete = async () => {
    const a = toDelete;
    if (!a) {
      return;
    }
    setToDelete(null);
    await mutate(x => x.deleteAttachment(a.id), {
      success:
        a.kind === 'voice' ? t('media.voice.deleted') : t('media.receipt.deleted'),
    });
    forgetAttachment(a.id);
  };

  const empty = !items.length && !pending.length;

  return (
    <>
      <SectionHeader title={t('media.section')} />
      {cards.map(a => (
        <ReceiptReadCard
          key={a.id}
          t={tx}
          attachment={a}
          onDismiss={() => {
            dismissedCards.add(a.id);
            rerender(n => n + 1);
          }}
        />
      ))}
      {empty ? (
        <Text style={[type.body, styles.mb, { color: colors.textMuted }]}>
          {t('media.emptyTx')}
        </Text>
      ) : null}
      {receipts.length || pending.some(p => p.kind === 'receipt') ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.mb}>
          {receipts.map((a, i) => (
            <ReceiptThumb
              key={a.id}
              attachmentId={a.id}
              label={t('media.receipt.thumbA11y', {
                n: i + 1,
                date: formatDateTime(a.created_at),
              })}
              onPress={() => setViewing(a)}
            />
          ))}
          {pending
            .filter(p => p.kind === 'receipt')
            .map(p => (
              <ReceiptThumb
                key={p.id}
                localUri={p.uri}
                pending
                label={t('media.receipt.pendingA11y')}
                onPress={() => setViewingLocal(p.uri)}
              />
            ))}
        </ScrollView>
      ) : null}
      {voices.map(a => (
        <View key={a.id}>
          <VoiceChip
            attachmentId={a.id}
            durationMs={a.duration_ms ?? 0}
            transcript={a.transcript}
            onLongPress={() => setToDelete(a)}
          />
          <Button
            icon="trash" label={t('media.delete')}
            variant="ghost"
            onPress={() => setToDelete(a)}
            accessibilityHint={t('media.voice.deleteA11y')}
            style={styles.voiceDelete}
          />
        </View>
      ))}
      {pending
        .filter(p => p.kind === 'voice')
        .map(p => (
          <View key={p.id}>
            <VoiceChip
              localUri={p.uri}
              durationMs={p.duration_ms ?? 0}
              transcript={p.transcript}
              pending
              onLongPress={() => pendingAttachments.remove(p.id)}
            />
            <Button
              icon="close" label={t('media.remove')}
              variant="ghost"
              onPress={() => pendingAttachments.remove(p.id)}
              style={styles.voiceDelete}
            />
          </View>
        ))}
      {busy ? (
        <InfoNote
          tone="gold"
          text={busy === 'reading' ? t('media.ocr.reading') : t('media.uploading')}
        />
      ) : null}
      <BigActionButton
        glyph="camera"
        variant="secondary"
        label={t('media.receipt.add')}
        disabled={!!busy}
        onPress={() => setSheet('add')}
        style={styles.mb}
        testID="add-receipt"
      />
      <BigActionButton
        glyph="mic"
        variant="secondary"
        label={t('media.voice.add')}
        disabled={!!busy}
        onPress={() => setSheet('voice')}
        style={styles.row}
        testID="add-voice-note"
      />

      <AddReceiptSheet
        visible={sheet === 'add'}
        onClose={() => setSheet(null)}
        onPicked={onPicked}
      />
      <VoiceRecorderSheet
        visible={sheet === 'voice'}
        onClose={() => setSheet(null)}
        onSave={onVoice}
        noteEmpty={!tx.note?.trim()}
      />
      <ReceiptViewer
        attachment={viewing}
        localUri={viewingLocal}
        onClose={() => {
          setViewing(null);
          setViewingLocal(null);
        }}
        onDelete={
          viewing
            ? () => {
                setToDelete(viewing);
                setViewing(null);
              }
            : undefined
        }
      />
      <ConfirmSheet
        visible={!!toDelete}
        onClose={() => setToDelete(null)}
        danger
        title={
          toDelete?.kind === 'voice'
            ? t('media.voice.deleteTitle')
            : t('media.receipt.deleteTitle')
        }
        body={t('media.deleteBody')}
        confirmLabel={t('media.delete')}
        onConfirm={doDelete}
      />
    </>
  );
}

const styles = StyleSheet.create({
  mb: { marginBottom: spacing.sm },
  row: { marginBottom: spacing.md },
  voiceDelete: { alignSelf: 'flex-start', marginBottom: spacing.sm },
});
