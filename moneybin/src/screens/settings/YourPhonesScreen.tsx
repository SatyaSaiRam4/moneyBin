import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import type { Device } from '../../api/deviceTypes';
import {
  Badge,
  BigActionButton,
  Card,
  InfoNote,
  PlainEmptyState,
  Screen,
  Sheet,
  TextField,
} from '../../components';
import {
  applyDevice,
  getCaptureSession,
  subscribeCaptureSession,
  type CaptureSession,
} from '../../services/captureBinding';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { spacing, type, useTheme } from '../../theme';
import { authError } from '../auth/AuthFlow';
import { ConfirmSheet } from '../shared/Pickers';

export function useCaptureSession(): CaptureSession | null {
  const [s, setS] = useState(getCaptureSession());
  useEffect(() => subscribeCaptureSession(setS), []);
  return s;
}

/** Phase 1B "Your phones": phones signed in to this account, and which one reads payments. */
export function YourPhonesScreen() {
  const { api, user, signOut } = useSession();
  const { t } = usePrefs();
  const { colors } = useTheme();
  const { show } = useToast();
  const capture = useCaptureSession();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState<Device | null>(null);
  const [newName, setNewName] = useState('');
  const [removing, setRemoving] = useState<Device | null>(null);
  const [switching, setSwitching] = useState<Device | null>(null);

  const load = useCallback(async () => {
    if (!api) {
      return;
    }
    try {
      setError(null);
      setDevices(await api.listDevices());
    } catch (e) {
      setError(authError(e, t));
    }
  }, [api, t]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(authError(e, t));
    } finally {
      setBusy(false);
    }
  };

  const replace = (d: Device) =>
    setDevices(list => (list ?? []).map(x => (x.id === d.id ? d : x)));

  const afterCapture = async (d: Device) => {
    replace(d);
    if (d.this_device && user) {
      await applyDevice(user.id, d.install_id, d);
    }
  };

  const turnOn = (d: Device, confirmSwitch: boolean) =>
    act(async () => {
      try {
        const next = await api!.setDeviceCapture(d.id, true, confirmSwitch);
        await afterCapture(next);
        show({ message: t('phones.readingOn') });
      } catch (e) {
        if (e instanceof ApiError && e.code === 'capture_bound_elsewhere') {
          setSwitching(d);
          return;
        }
        throw e;
      }
    });

  const status = (d: Device): string =>
    d.revoked_at
      ? t('phones.removed')
      : d.capture_owner === 'this_profile'
      ? t('phones.readsHere')
      : d.capture_owner === 'other_profile'
      ? t('phones.readsOther')
      : t('phones.readsNone');

  const name = (d: Device) => d.name || d.model || t('phones.aPhone');

  return (
    <Screen
      back
      title={t('phones.title')}
      subtitle={t('phones.sub')}
      guide={{
        key: 'your-phones',
        steps: [
          { glyph: '📱', text: t('phones.guide.1') },
          { glyph: '💬', text: t('phones.guide.2') },
          { glyph: '🗑', text: t('phones.guide.3') },
        ],
      }}
    >
      {capture?.serverOwner === 'other_profile' ? (
        <InfoNote tone="gold" text={t('phones.otherOwnerNote')} />
      ) : null}
      {error ? <InfoNote tone="warning" text={error} /> : null}
      {devices && devices.length === 0 ? (
        <PlainEmptyState
          glyph="📱"
          title={t('phones.none')}
          body={t('phones.noneBody')}
        />
      ) : null}
      {(devices ?? []).map(d => (
        <Card key={d.id} style={styles.mb}>
          <Text style={[type.heading, { color: colors.text }]}>{name(d)}</Text>
          <View style={styles.badges}>
            {d.this_device ? (
              <Badge label={t('phones.thisPhone')} tone="gold" />
            ) : null}
            <Badge
              label={status(d)}
              tone={
                d.revoked_at
                  ? 'warning'
                  : d.capture_owner === 'this_profile'
                  ? 'in'
                  : 'neutral'
              }
            />
          </View>
          {d.last_seen_at ? (
            <Text style={[type.small, styles.mtXs, { color: colors.textMuted }]}>
              {t('phones.lastUsed', {
                date: new Date(d.last_seen_at).toLocaleDateString(),
              })}
            </Text>
          ) : null}
          {!d.revoked_at ? (
            <View style={styles.mtS}>
              {d.this_device ? (
                d.capture_owner === 'this_profile' ? (
                  <BigActionButton
                    glyph="⏸"
                    label={t('phones.stopReading')}
                    variant="secondary"
                    loading={busy}
                    onPress={() =>
                      act(async () => {
                        await afterCapture(
                          await api!.setDeviceCapture(d.id, false),
                        );
                        show({ message: t('phones.readingOff') });
                      })
                    }
                    style={styles.mb}
                    testID="phones-stop-reading"
                  />
                ) : (
                  <BigActionButton
                    glyph="💬"
                    label={t('phones.readHere')}
                    hint={
                      d.capture_owner === 'other_profile'
                        ? t('phones.readHereOtherHint')
                        : undefined
                    }
                    loading={busy}
                    onPress={() =>
                      d.capture_owner === 'other_profile'
                        ? setSwitching(d)
                        : turnOn(d, false)
                    }
                    style={styles.mb}
                    testID="phones-read-here"
                  />
                )
              ) : null}
              <BigActionButton
                glyph="✏️"
                label={t('phones.rename')}
                variant="secondary"
                onPress={() => {
                  setNewName(d.name ?? '');
                  setRenaming(d);
                }}
                style={styles.mb}
                testID="phones-rename"
              />
              <BigActionButton
                glyph="🗑"
                label={t('phones.remove')}
                variant="danger"
                onPress={() => setRemoving(d)}
                testID="phones-remove"
              />
            </View>
          ) : null}
        </Card>
      ))}

      <Sheet
        visible={!!renaming}
        onClose={() => setRenaming(null)}
        title={t('phones.rename')}
      >
        <TextField
          label={t('phones.nameLabel')}
          value={newName}
          onChangeText={setNewName}
          placeholder={t('phones.namePlaceholder')}
          maxLength={80}
          autoFocus
          testID="phones-name"
        />
        <BigActionButton
          glyph="✓"
          label={t('phones.saveName')}
          loading={busy}
          onPress={() =>
            act(async () => {
              if (renaming) {
                replace(await api!.renameDevice(renaming.id, newName));
              }
              setRenaming(null);
            })
          }
          testID="phones-save-name"
        />
      </Sheet>

      <ConfirmSheet
        visible={!!removing}
        onClose={() => setRemoving(null)}
        title={t('phones.removeQ')}
        body={
          removing?.this_device
            ? t('phones.removeThisBody')
            : t('phones.removeBody', { name: removing ? name(removing) : '' })
        }
        confirmLabel={t('phones.remove')}
        danger
        loading={busy}
        onConfirm={() =>
          act(async () => {
            const d = removing;
            setRemoving(null);
            if (!d) {
              return;
            }
            const next = await api!.removeDevice(d.id);
            replace(next);
            show({ message: t('phones.removedToast') });
            if (d.this_device) {
              await signOut();
            }
          })
        }
      />

      <ConfirmSheet
        visible={!!switching}
        onClose={() => setSwitching(null)}
        title={t('phones.switchQ')}
        body={t('phones.switchBody')}
        confirmLabel={t('phones.switchYes')}
        loading={busy}
        onConfirm={() => {
          const d = switching;
          setSwitching(null);
          if (d) {
            turnOn(d, true);
          }
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  mb: { marginBottom: spacing.md },
  mtXs: { marginTop: spacing.xs },
  mtS: { marginTop: spacing.md },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
});
