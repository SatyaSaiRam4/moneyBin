import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import { Icon, PrimaryButton, Row, Section, Sheet } from '../../components';
import { notificationCapture } from '../../native/notificationCapture';
import { secureStore } from '../../native/secureStore';
import {
  getCaptureSession,
  moveTrackingHere,
} from '../../services/captureBinding';
import { kickCaptureSync } from '../../services/captureSync';
import { useCaptureWaiting } from '../../services/useCaptureWaiting';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { spacing, type, useTheme } from '../../theme';
import { useCaptureSession } from '../../services/useCaptureSession';

const ackKey = (userId: string) => `mt.trackingNotice.v1.${userId}`;

/**
 * "Payments on this phone are tracked for s***@gmail.com." Shown ONCE right after signing in with an
 * account that does not own payment tracking on this phone. It never changes anything by itself:
 * "Keep it there" is the default; "Track for this account" needs "Confirm it's you" and can move the
 * payments that are waiting on the phone for the other account (only when the person ticks the box).
 */
export function TrackingOwnerSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: (moved: boolean) => void;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const { api, user } = useSession();
  const { show } = useToast();
  const session = useCaptureSession();
  const [oldOwner, setOldOwner] = useState<string | null>(null);
  const [oldWaiting, setOldWaiting] = useState(0);
  const [move, setMove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    let alive = true;
    setFailed(false);
    (async () => {
      const bound = await notificationCapture.getOwner();
      const q = await notificationCapture.queueSummary();
      if (!alive) {
        return;
      }
      const n = bound && bound !== user?.id ? q.byOwner[bound] ?? 0 : 0;
      setOldOwner(bound);
      setOldWaiting(n);
      setMove(n > 0); // ON by default only when the old account has waiting payments
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [visible, user?.id]);

  const who = session?.ownerMasked ?? t('acc.thisAccount');

  const doMove = useCallback(async () => {
    const s = getCaptureSession();
    if (!api || !user || !s?.deviceId) {
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      const n = await moveTrackingHere(api, user.id, s.deviceId, {
        moveWaiting: move && oldWaiting > 0,
        fromOwner: oldOwner,
        waiting: oldWaiting,
      });
      show({
        message: n > 0 ? t('acc.movedN', { n }) : t('acc.moved'),
      });
      kickCaptureSync();
      onClose(true);
    } catch (e) {
      // the person cancelled "Confirm it's you", or the server refused: nothing changed
      if (!(e instanceof ApiError && e.code === 'reauth_required')) {
        setFailed(true);
      }
    } finally {
      setBusy(false);
    }
  }, [api, user, move, oldWaiting, oldOwner, show, t, onClose]);

  return (
    <Sheet
      visible={visible}
      onClose={() => onClose(false)}
      title={t('acc.ownerTitle', { who })}
    >
      <Text style={[type.body, styles.mb, { color: colors.textMuted }]}>
        {t('acc.keepNote')}
      </Text>
      {oldWaiting > 0 ? (
        <Pressable
          onPress={() => setMove(m => !m)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: move }}
          style={styles.check}
          testID="tracking-move-waiting"
        >
          <View
            style={[
              styles.box,
              { borderColor: colors.borderStrong },
              move && { backgroundColor: colors.accent, borderColor: colors.accent },
            ]}
          >
            {move ? <Icon name="check" size={14} color={colors.onAccent} /> : null}
          </View>
          <View style={styles.flex}>
            <Text style={[type.bodyStrong, { color: colors.text }]}>
              {t('acc.alsoMove', { n: oldWaiting })}
            </Text>
            {move ? (
              <Text style={[type.small, { color: colors.moneyOut }]}>
                {t('acc.moveWarn')}
              </Text>
            ) : null}
          </View>
        </Pressable>
      ) : null}
      {failed ? (
        <Text style={[type.small, styles.mb, { color: colors.moneyOut }]}>
          {t('acc.moveFail')}
        </Text>
      ) : null}
      <PrimaryButton
        label={t('acc.keep')}
        onPress={() => onClose(false)}
        disabled={busy}
        style={styles.mb}
        testID="tracking-keep"
      />
      <PrimaryButton
        variant="soft"
        label={t('acc.moveHere')}
        onPress={doMove}
        loading={busy}
        testID="tracking-move-here"
      />
    </Sheet>
  );
}

/** Mounted once in the app: opens the sheet right after sign-in when this account does not own tracking. */
export function TrackingOwnerPrompt() {
  const { user, api } = useSession();
  const session = useCaptureSession();
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const userId = user?.id ?? null;
  const other =
    !!userId &&
    api?.mode === 'real' &&
    session?.userId === userId &&
    session.serverOwner === 'other_profile' &&
    !!session.deviceId;

  useEffect(() => {
    if (!other || !userId || asked === userId) {
      return;
    }
    let alive = true;
    secureStore
      .getItem(ackKey(userId))
      .then(v => {
        if (!alive) {
          return;
        }
        setAsked(userId);
        if (!v) {
          setOpen(true);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [other, userId, asked]);

  return (
    <TrackingOwnerSheet
      visible={open}
      onClose={() => {
        setOpen(false);
        if (userId) {
          secureStore.setItem(ackKey(userId), '1').catch(() => undefined);
        }
      }}
    />
  );
}

/** "Tracking for: s***@gmail.com · This phone", and a way to move it here when another account has it. */
export function TrackingForSection() {
  const { t } = usePrefs();
  const { api } = useSession();
  const session = useCaptureSession();
  const [open, setOpen] = useState(false);
  if (api?.mode !== 'real' || !session?.serverOwner) {
    return null;
  }
  const mine = session.serverOwner === 'this_profile';
  const who = session.ownerMasked;
  return (
    <>
      <Section>
        {mine || who ? (
          <Row
            compact
            icon="check"
          tone="in"
            title={t('acc.trackingFor', { who: who ?? t('acc.thisAccount') })}
            value={t('acc.thisPhone')}
            testID="tracking-for"
          />
        ) : (
          <Row compact icon="alert"
          tone="warn" title={t('acc.notTrackingHere')} />
        )}
        {session.serverOwner === 'other_profile' && session.deviceId ? (
          <Row
            compact
            title={t('acc.moveHere')}
            onPress={() => setOpen(true)}
            testID="tracking-for-move"
          />
        ) : null}
      </Section>
      <TrackingOwnerSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** One quiet line: how many payments wait on the phone and why. Hidden when nothing waits. */
export function WaitingLine() {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const { waiting } = useCaptureWaiting();
  if (waiting.total === 0 && waiting.overflowDropped === 0) {
    return null;
  }
  return (
    <View style={styles.line} testID="waiting-line">
      {waiting.total > 0 ? (
        <>
          <Text style={[type.bodyStrong, { color: colors.text }]}>
            {waiting.total === 1
              ? t('acc.waiting1')
              : t('acc.waitingN', { n: waiting.total })}
          </Text>
          <Text style={[type.small, { color: colors.textMuted }]}>
            {t(`acc.why.${waiting.reason}` as 'acc.why.none')}
          </Text>
        </>
      ) : null}
      {waiting.overflowDropped > 0 ? (
        <Text style={[type.small, { color: colors.moneyOut }]}>
          {t('acc.overflow', { n: waiting.overflowDropped })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mb: { marginBottom: spacing.md },
  check: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
    minHeight: 48,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: { marginVertical: spacing.md, gap: 2 },
});
