import React, { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import type { ExportLink } from '../../api/accuracyTypes';
import {
  Badge,
  Button,
  Card,
  InfoNote,
  QueryView,
  Screen,
  SectionHeader,
  Sheet,
  TextField,
} from '../../components';
import { useData } from '../../state/DataContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import { ConfirmSheet } from '../shared/Pickers';

/** F06 / F07 / deletion — export everything, restore into an empty account, delete the account. */
export function DataPrivacyScreen() {
  const { api, signOut } = useSession();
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
      show({ message: `Restored ${n} records` });
    } catch (e) {
      setRestoreError(
        e instanceof ApiError && e.status === 409
          ? 'Restore only works into an empty account. Use a fresh account, or delete this one first.'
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
      title="Your data"
      eyebrow="Export · restore · delete"
      refreshing={deletion.refreshing}
      onRefresh={deletion.refetch}
    >
      <SectionHeader title="Export everything" />
      <Card>
        <Text style={[type.body, { color: colors.text }]}>
          A complete copy of your MoneyTrack data as a JSON file: accounts,
          people, payments, loans, budgets, goals and history.
        </Text>
        <Button
          label="Download export"
          variant="outline"
          onPress={exportAll}
          loading={exporting}
          style={styles.mtL}
          accessibilityHint="Opens a private download link valid for 10 minutes"
        />
        {link ? (
          <View style={styles.mtSm}>
            <InfoNote
              tone={demo ? 'warning' : 'gold'}
              text={
                demo
                  ? 'Demo mode has nothing to download. Sign in to export your own data.'
                  : `Link opened in your browser — valid until ${formatDateTime(
                      link.expires_at,
                    )}. Keep the file somewhere private.`
              }
            />
          </View>
        ) : null}
      </Card>

      <SectionHeader title="Restore" />
      <Card>
        <Text style={[type.body, { color: colors.text }]}>
          Move to a new account by restoring an export. Works only into an empty
          account; everything gets fresh IDs.
        </Text>
        <Button
          label="Restore from export"
          variant="ghost"
          onPress={() => setRestoreOpen(true)}
          style={styles.mtSm}
        />
      </Card>

      <SectionHeader title="Delete account" />
      <QueryView query={deletion}>
        {d =>
          d.status === 'scheduled' && d.scheduled_for ? (
            <Card variant="gold">
              <Badge label="Deletion scheduled" tone="warning" />
              <Text style={[type.heading, styles.mtSm, { color: colors.text }]}>
                Everything will be deleted on {formatDateTime(d.scheduled_for)}
              </Text>
              <Text style={[type.small, { color: colors.textMuted }]}>
                Changed your mind? Cancel any time before then and nothing is
                lost.
              </Text>
              <Button
                label="Cancel deletion"
                onPress={() =>
                  run(() => api!.cancelDeletion(), 'Deletion cancelled')
                }
                loading={busy}
                style={styles.mtL}
              />
              <Button
                label="Delete now instead"
                variant="ghost"
                onPress={() => {
                  setTyped('');
                  setSheet('now');
                }}
                style={styles.mtSm}
              />
            </Card>
          ) : (
            <Card>
              <Text style={[type.body, { color: colors.text }]}>
                Deleting removes every payment, person, loan, budget, goal and
                your sign-in. We wait 7 days first so you can change your mind.
              </Text>
              <Button
                label="Schedule deletion"
                variant="outline"
                onPress={() => setSheet('schedule')}
                style={styles.mtL}
              />
              <Button
                label="Delete immediately"
                variant="ghost"
                onPress={() => {
                  setTyped('');
                  setSheet('now');
                }}
                style={styles.mtSm}
              />
            </Card>
          )
        }
      </QueryView>
      <Text style={[type.caption, styles.mtL, { color: colors.textFaint }]}>
        Consider downloading an export before deleting. Deleted data can’t be
        recovered.
      </Text>

      <ConfirmSheet
        visible={sheet === 'schedule'}
        onClose={() => setSheet(null)}
        danger
        loading={busy}
        title="Schedule deletion?"
        body="Your account and all data will be permanently deleted in 7 days. You can cancel until then."
        confirmLabel="Schedule deletion"
        onConfirm={() =>
          run(() => api!.deleteMyAccount(), 'Deletion scheduled in 7 days')
        }
      />

      <Sheet
        visible={sheet === 'now'}
        onClose={() => setSheet(null)}
        title="Delete immediately?"
        subtitle="This cannot be undone."
      >
        <Text style={[type.body, styles.mbL, { color: colors.textMuted }]}>
          All payments, people, loans, budgets, goals, imports and your sign-in
          are deleted right away. Type DELETE to confirm.
        </Text>
        <TextField
          label="Type DELETE"
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          testID="delete-confirm-input"
        />
        <Button
          label="Delete everything now"
          variant="danger"
          disabled={typed.trim() !== 'DELETE'}
          loading={busy}
          onPress={async () => {
            const ok = await run(
              () => api!.deleteAccountNow(),
              'Your account was deleted',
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
        title="Restore from export"
        subtitle="Paste the contents of moneytrack-export.json"
        tall
      >
        <TextField
          label="Export JSON"
          value={restoreText}
          onChangeText={v => {
            setRestoreError(null);
            setRestoreText(v);
          }}
          multiline
          autoCapitalize="none"
          error={restoreError}
        />
        <Button
          label="Restore"
          disabled={!restoreText.trim()}
          loading={restoring}
          onPress={restore}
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
