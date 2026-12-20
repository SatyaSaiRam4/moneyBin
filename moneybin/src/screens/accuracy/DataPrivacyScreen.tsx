import { AccountExitNotice } from '../settings/SignOutSheet';
import React, { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import type { ExportLink } from '../../api/accuracyTypes';
import {
  Badge,
  BigActionButton,
  Card,
  InfoNote,
  MoreOptions,
  PrimaryButton,
  QueryView,
  Screen,
  SectionHeader,
  Sheet,
  TextField,
} from '../../components';
import { useData } from '../../state/DataContext';
import { useT } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';

/** F06 / F07 / deletion — export everything, restore into an empty account, delete the account. */
export function DataPrivacyScreen() {
  const { api, signOut } = useSession();
  const t = useT();
  const { colors } = useTheme();
  const { show } = useToast();
  const { invalidate } = useData();
  const deletion = useQuery(a => a.getDeletionStatus(), []);
  const [link, setLink] = useState<ExportLink | null>(null);
  const [exporting, setExporting] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreText, setRestoreText] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'schedule' | 'now' | 'cancel' | null>(
    null,
  );
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const demo = api?.mode === 'demo';

  const exportAll = async () => {
    if (!api) {
      return;
    }
    setExporting(true);
    try {
      const l = await api.createFullExportLink();
      setLink(l);
      const url = l.path ? api.absoluteUrl(l.path) : null;
      if (url) {
        await Linking.openURL(url);
      }
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const restore = async () => {
    if (!api) {
      return;
    }
    setRestoreError(null);
    setRestoring(true);
    try {
      const r = await api.restoreAccount(restoreText.trim());
      const n = Object.values(r.counts).reduce((s, x) => s + x, 0);
      setRestoreOpen(false);
      setRestoreText('');
      invalidate();
      show({ message: t('data.restored', { n }) });
    } catch (e) {
      setRestoreError(
        e instanceof ApiError && e.status === 409
          ? t('data.restoreEmptyOnly')
          : errorMessage(e),
      );
    } finally {
      setRestoring(false);
    }
  };

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      show({ message: msg });
      setSheet(null);
      deletion.reload();
      return true;
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      back
      title={t('data.title')}
      refreshing={deletion.refreshing}
      onRefresh={deletion.refetch}
    >
      <SectionHeader title={t('data.exportTitle')} />
      <Card>
        <Text style={[type.body, { color: colors.text }]}>
          {t('data.exportBody')}
        </Text>
        <BigActionButton
          glyph="download"
          label={t('data.export')}
          hint={t('data.exportHint')}
          onPress={exportAll}
          loading={exporting}
          style={styles.mtL}
          testID="data-export"
        />
        {link ? (
          <View style={styles.mtSm}>
            <InfoNote
              tone={demo ? 'warning' : 'gold'}
              text={
                demo
                  ? t('data.exportDemo')
                  : t('data.exportOpened', {
                      time: formatDateTime(link.expires_at),
                    })
              }
            />
          </View>
        ) : null}
      </Card>

      <SectionHeader title={t('data.restoreTitle')} />
      <Card>
        <Text style={[type.body, { color: colors.text }]}>
          {t('data.restoreBody')}
        </Text>
        <BigActionButton
          glyph="upload"
          variant="secondary"
          label={t('data.restore')}
          onPress={() => setRestoreOpen(true)}
          style={styles.mtL}
          testID="data-restore"
        />
      </Card>

      <SectionHeader title={t('data.deleteTitle')} />
      <QueryView query={deletion}>
        {d =>
          d.status === 'scheduled' && d.scheduled_for ? (
            <Card variant="gold">
              <Badge label={t('data.scheduledBadge')} tone="warning" />
              <Text style={[type.heading, styles.mtSm, { color: colors.text }]}>
                {t('data.scheduledOn', {
                  date: formatDateTime(d.scheduled_for),
                })}
              </Text>
              <Text style={[type.body, { color: colors.textMuted }]}>
                {t('data.changeMind')}
              </Text>
              <BigActionButton
                glyph="undo"
                label={t('data.cancel')}
                onPress={() =>
                  run(() => api!.cancelDeletion(), t('data.cancelled'))
                }
                loading={busy}
                style={styles.mtL}
                testID="data-cancel-delete"
              />
              <MoreOptions testID="data-delete-more">
                <BigActionButton
                  glyph="trash"
                  variant="danger"
                  label={t('data.now')}
                  onPress={() => {
                    setTyped('');
                    setSheet('now');
                  }}
                  testID="data-delete-now-open"
                />
              </MoreOptions>
            </Card>
          ) : (
            <Card>
              <Text style={[type.body, { color: colors.text }]}>
                {t('data.deleteBody')}
              </Text>
              <BigActionButton
                glyph="trash"
                variant="danger"
                label={t('data.schedule')}
                onPress={() => setSheet('schedule')}
                style={styles.mtL}
                testID="data-schedule-delete"
              />
              <MoreOptions testID="data-delete-more">
                <BigActionButton
                  glyph="alert"
                  variant="danger"
                  label={t('data.now')}
                  onPress={() => {
                    setTyped('');
                    setSheet('now');
                  }}
                  testID="data-delete-now-open"
                />
              </MoreOptions>
            </Card>
          )
        }
      </QueryView>
      <Text style={[type.caption, styles.mtL, { color: colors.textMuted }]}>
        {t('data.footnote')}
      </Text>

      <Sheet
        visible={sheet === 'schedule'}
        onClose={() => setSheet(null)}
        title={t('data.scheduleTitle')}
      >
        <Text style={[type.body, styles.mbL, { color: colors.textMuted }]}>
          {t('data.scheduleBody')}
        </Text>
        <AccountExitNotice kind="delete" />
        <PrimaryButton
          variant="danger"
          label={t('data.schedule')}
          loading={busy}
          onPress={() =>
            run(() => api!.deleteMyAccount(), t('data.scheduled'))
          }
          testID="confirm-yes"
          style={styles.mbL}
        />
        <PrimaryButton
          variant="soft"
          label={t('common.cancel')}
          onPress={() => setSheet(null)}
          testID="confirm-cancel"
        />
      </Sheet>

      <Sheet
        visible={sheet === 'now'}
        onClose={() => setSheet(null)}
        title={t('data.nowTitle')}
        subtitle={t('data.nowSub')}
      >
        <AccountExitNotice kind="delete" />
        <Text style={[type.body, styles.mbL, { color: colors.textMuted }]}>
          {t('data.nowBody')}
        </Text>
        <TextField
          label={t('data.typeDelete')}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          testID="delete-confirm-input"
        />
        <BigActionButton
          glyph="trash"
          label={t('data.nowGo')}
          variant="danger"
          disabled={typed.trim() !== 'DELETE'}
          loading={busy}
          onPress={async () => {
            const ok = await run(
              () => api!.deleteAccountNow(),
              t('data.deletedNow'),
            );
            if (ok) {
              signOut();
            }
          }}
          testID="delete-now"
        />
      </Sheet>

      <Sheet
        visible={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        title={t('data.restore')}
        subtitle={t('data.restoreSub')}
        tall
      >
        <TextField
          label={t('data.restoreField')}
          value={restoreText}
          onChangeText={v => {
            setRestoreError(null);
            setRestoreText(v);
          }}
          multiline
          autoCapitalize="none"
          error={restoreError}
          testID="data-restore-input"
        />
        <BigActionButton
          glyph="upload"
          label={t('data.restoreGo')}
          disabled={!restoreText.trim()}
          loading={restoring}
          onPress={restore}
          testID="data-restore-go"
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mtSm: { marginTop: spacing.sm },
  mtL: { marginTop: spacing.lg },
  mbL: { marginBottom: spacing.lg },
});
