import {
  markUnlocked,
  noteBackground,
  setAppLocked,
} from '../../state/lockState';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { ConfirmSheet } from '../shared/Pickers';
import { appLock } from '../../native/appLock';
import { externalActivity } from '../../native/externalActivity';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { LockScreen } from './LockScreen';

/**
 * F05: covers the app with the lock screen on cold start and after the chosen time in the
 * background. Children stay mounted underneath so state is preserved.
 */
export function AppLockGate({
  ready,
  children,
}: {
  /** Prefs/session hydrated — until then the decision for a cold start isn't known. */
  ready: boolean;
  children: React.ReactNode;
}) {
  const { prefs, update, t } = usePrefs();
  const { session, signOut } = useSession();
  const [locked, setLocked] = useState<boolean | null>(null);
  const [forgot, setForgot] = useState(false);
  const bgAt = useRef<number | null>(null);
  const enabled = prefs.appLock;

  // Cold start: decide once prefs are known.
  useEffect(() => {
    if (ready && locked === null) {
      setLocked(enabled);
    }
  }, [ready, locked, enabled]);

  // Turning the lock off (in Settings) unlocks immediately.
  useEffect(() => {
    if (!enabled) {
      setLocked(l => (l === null ? l : false));
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const timeoutMs = prefs.lockTimeoutMin * 60000;
    const sub = AppState.addEventListener('change', next => {
      if (next === 'background') {
        if (externalActivity.isActive()) {
          return;
        }
        bgAt.current = Date.now();
        noteBackground(bgAt.current);
        if (timeoutMs === 0) {
          setLocked(true); // also hides content in the recents thumbnail
        }
      } else if (next === 'active') {
        const at = bgAt.current;
        bgAt.current = null;
        noteBackground(null);
        if (at !== null && Date.now() - at >= timeoutMs) {
          setLocked(true);
        }
      }
    });
    return () => sub.remove();
  }, [enabled, prefs.lockTimeoutMin]);

  const showLock = ready && enabled && (locked ?? enabled);
  useEffect(() => {
    setAppLocked(showLock);
  }, [showLock]);

  return (
    <View style={styles.root}>
      <View
        style={styles.root}
        importantForAccessibility={showLock ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {showLock ? (
        <LockScreen
          onUnlock={() => {
            markUnlocked();
            setLocked(false);
          }}
          onForgot={() => setForgot(true)}
        />
      ) : null}
      <ConfirmSheet
        visible={!!showLock && forgot}
        onClose={() => setForgot(false)}
        danger
        title={t('lock.forgotTitle')}
        body={t(session ? 'lock.forgotBody' : 'lock.forgotBodyNoSession')}
        confirmLabel={t('lock.forgotConfirm')}
        onConfirm={async () => {
          setForgot(false);
          await appLock.clearPin().catch(() => undefined);
          update({ appLock: false });
          setLocked(false);
          if (session) {
            await signOut();
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
