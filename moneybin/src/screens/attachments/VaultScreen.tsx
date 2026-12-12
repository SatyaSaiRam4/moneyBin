import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type {
  Attachment,
  AttachmentKind,
  AttachmentUsage,
} from '../../api/attachmentTypes';
import { RETENTION_CHOICES } from '../../api/attachmentTypes';
import {
  BigActionButton,
  Button,
  Card,
  Chip,
  InfoNote,
  ListRow,
  MoreOptions,
  PlainEmptyState,
  ProgressBar,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
} from '../../components';
import { formatDuration } from '../../native/mediaCapture';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import {
  clearAttachmentCache,
  forgetAttachment,
} from '../../services/receiptMedia';
import { usePrefs } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDate, formatDateTime } from '../../utils/date';
import { ConfirmSheet } from '../shared/Pickers';
import { ReceiptThumb, ReceiptViewer, VoiceChip } from './AttachmentWidgets';

export function formatBytes(n: number): string {
  if (n < 1024) {
    return `${n} B`;
  }
  if (n < 1024 * 1024) {
    return `${Math.round(n / 1024)} KB`;
  }
  const mb = n / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

type Filter = 'all' | AttachmentKind;

/** Settings → Receipts & voice notes (F14 vault). */
export function VaultScreen(_props: ScreenProps<'Vault'>) {
  const { t } = usePrefs();
  const usage = useQuery(a => a.getAttachmentUsage(), []);
  return (
    <Screen
      back
      title={t('vault.title')}
      subtitle={t('vault.sub')}
      guide={{
        key: 'vault',
        autoOpen: false,
        steps: [
          { glyph: '🧾', text: t('vault.guide.1') },
          { glyph: '⏳', text: t('vault.guide.2') },
          { glyph: '🗑', text: t('vault.guide.3') },
        ],
      }}
      tabBarSpace
    >
      <QueryView query={usage}>{u => <Vault usage={u} />}</QueryView>
    </Screen>
  );
}

function Vault({ usage }: { usage: AttachmentUsage }) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const nav = useNav();
  const mutate = useMutate();
  const [filter, setFilter] = useState<Filter>('all');
  const [confirmAll, setConfirmAll] = useState(false);
  const [toDelete, setToDelete] = useState<Attachment | null>(null);
  const [viewing, setViewing] = useState<Attachment | null>(null);
  const [pendingRetention, setPendingRetention] = useState<
    number | null | undefined
  >(undefined);
  const retention = usage.retention_months;
  const list = useQuery(
    a => a.listAttachments(filter === 'all' ? undefined : { kind: filter }),
    [filter],
  );
  const frac = usage.quota_bytes ? usage.used_bytes / usage.quota_bytes : 0;

  const applyRetention = async (m: number | null) => {
    setPendingRetention(undefined);
    await mutate(a => a.setAttachmentRetention(m), {
      success: m
        ? t('vault.retentionSaved', { n: m })
        : t('vault.retentionNever'),
    });
  };

  return (
    <>
      <Card variant="gold">
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {t('vault.storage')}
        </Text>
        <Text
          style={[type.amountLarge, styles.used, { color: colors.text }]}
          accessibilityLabel={t('vault.usedA11y', {
            used: formatBytes(usage.used_bytes),
            quota: formatBytes(usage.quota_bytes),
          })}
        >
          {formatBytes(usage.used_bytes)}
          <Text style={[type.small, { color: colors.textMuted }]}>
            {'  '}
            {t('vault.ofQuota', { quota: formatBytes(usage.quota_bytes) })}
          </Text>
        </Text>
        <ProgressBar
          progress={frac}
          color={frac > 0.9 ? colors.warning : colors.gold}
          accessibilityLabel={t('vault.usedPct', {
            pct: Math.round(frac * 100),
          })}
        />
        <Text style={[type.body, styles.mt, { color: colors.textMuted }]}>
          {t('vault.counts', {
            receipts: usage.by_kind.receipt.count,
            voice: usage.by_kind.voice.count,
          })}
        </Text>
      </Card>

      <InfoNote tone="gold" text={t('vault.privacy')} />

      <SectionHeader title={t('vault.autoDelete')} />
      <Text style={[type.body, styles.mb, { color: colors.textMuted }]}>
        {t('vault.autoDeleteSub')}
      </Text>
      <View style={styles.chips}>
        {[...RETENTION_CHOICES, null].map(m => (
          <Chip
            key={String(m)}
            label={m ? t('vault.months', { n: m }) : t('vault.never')}
            selected={retention === m}
            onPress={() => {
              if (retention !== m) {
                setPendingRetention(m);
              }
            }}
            accessibilityLabel={
              m ? t('vault.monthsA11y', { n: m }) : t('vault.neverA11y')
            }
          />
        ))}
      </View>

      <SectionHeader title={t('vault.files')} />
      <SegmentedControl
        options={[
          { value: 'all', label: t('vault.filter.all') },
          { value: 'receipt', label: t('vault.filter.receipts') },
          { value: 'voice', label: t('vault.filter.voice') },
        ]}
        value={filter}
        onChange={v => setFilter(v as Filter)}
      />
      <QueryView query={list}>
        {items =>
          items.length ? (
            <Card padded={false} style={styles.listCard}>
              {items.map((a, i) => (
                <View key={a.id}>
                  <ListRow
                    left={
                      a.kind === 'receipt' ? (
                        <ReceiptThumb
                          attachmentId={a.id}
                          label={t('media.receipt.open')}
                          onPress={() => setViewing(a)}
                        />
                      ) : undefined
                    }
                    title={
                      a.kind === 'receipt'
                        ? a.ocr_json?.merchant ?? t('vault.receipt')
                        : a.transcript ?? t('vault.voiceNote')
                    }
                    subtitle={[
                      formatDate(a.created_at, true),
                      formatBytes(a.size_bytes),
                      a.kind === 'voice' && a.duration_ms
                        ? formatDuration(a.duration_ms)
                        : null,
                      a.retention_until
                        ? t('vault.deletesOn', {
                            date: formatDate(a.retention_until, true),
                          })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    right={
                      <Button
                        label={`🗑 ${t('media.delete')}`}
                        variant="ghost"
                        onPress={() => setToDelete(a)}
                        accessibilityHint={t('vault.rowDeleteA11y', {
                          name:
                            a.kind === 'receipt'
                              ? t('vault.receipt')
                              : t('vault.voiceNote'),
                        })}
                      />
                    }
                    onPress={
                      a.transaction_id
                        ? () =>
                            nav.pushInTab('transactions', 'TransactionDetail', {
                              id: a.transaction_id!,
                            })
                        : undefined
                    }
                    accessibilityLabel={
                      a.transaction_id
                        ? t('vault.openPaymentA11y', {
                            date: formatDateTime(a.created_at),
                          })
                        : t('vault.unlinkedA11y')
                    }
                    divider={a.kind !== 'voice' && i < items.length - 1}
                  />
                  {a.kind === 'voice' ? (
                    <VoiceChip
                      attachmentId={a.id}
                      durationMs={a.duration_ms ?? 0}
                    />
                  ) : null}
                </View>
              ))}
            </Card>
          ) : (
            <PlainEmptyState
              glyph="🧾"
              title={t('vault.emptyTitle')}
              body={t('vault.emptyBody')}
              actionGlyph="📋"
              actionLabel={t('vault.emptyAction')}
              onAction={() => nav.switchTab('transactions')}
              testID="vault-empty"
            />
          )
        }
      </QueryView>

      {usage.count ? (
        <MoreOptions testID="vault-more">
          <BigActionButton
            glyph="🗑"
            label={t('vault.deleteAll')}
            variant="danger"
            onPress={() => setConfirmAll(true)}
            testID="vault-delete-all"
          />
        </MoreOptions>
      ) : null}

      <ReceiptViewer
        attachment={viewing}
        onClose={() => setViewing(null)}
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
        onConfirm={async () => {
          const a = toDelete;
          setToDelete(null);
          if (a) {
            await mutate(x => x.deleteAttachment(a.id), {
              success: t('vault.deleted'),
            });
            forgetAttachment(a.id);
          }
        }}
      />
      <ConfirmSheet
        visible={confirmAll}
        onClose={() => setConfirmAll(false)}
        danger
        title={t('vault.deleteAllTitle')}
        body={t('vault.deleteAllBody', { n: usage.count })}
        confirmLabel={t('vault.deleteAll')}
        onConfirm={async () => {
          setConfirmAll(false);
          await mutate(a => a.deleteAllAttachments(), {
            success: t('vault.deletedAll'),
          });
          clearAttachmentCache();
        }}
      />
      <ConfirmSheet
        visible={pendingRetention !== undefined}
        onClose={() => setPendingRetention(undefined)}
        title={t('vault.retentionConfirmTitle')}
        body={
          pendingRetention
            ? t('vault.retentionConfirmBody', { n: pendingRetention })
            : t('vault.retentionNeverBody')
        }
        confirmLabel={t('common.save')}
        onConfirm={() => applyRetention(pendingRetention ?? null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  used: { marginTop: spacing.xs, marginBottom: spacing.sm },
  mt: { marginTop: spacing.sm },
  mb: { marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  listCard: { paddingHorizontal: spacing.lg },
});
