/**
 * MoneyTrack — every rupee, every person, every reason.
 *
 * @format
 */

import { DisclosureHost } from './src/components/DisclosureHost';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  StatusBar,
  useColorScheme,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  initialWindowMetrics,
  SafeAreaProvider,
} from 'react-native-safe-area-context';
import { MainApp } from './src/navigation/AppNavigator';
import { AppLockGate } from './src/screens/lock/AppLockGate';
import {
  Onboarding,
  type StartAction,
} from './src/screens/onboarding/Onboarding';
import { DataProvider } from './src/state/DataContext';
import { PrefsProvider, usePrefs, type Prefs } from './src/state/PrefsContext';
import {
  SessionProvider,
  useSession,
  type Session,
} from './src/state/SessionContext';
import { ToastProvider } from './src/state/ToastContext';
import { ThemeProvider, type, useTheme } from './src/theme';

export interface AppProps {
  /** Skip secure-store hydration with a fixed session (tests / previews). */
  initialSession?: Session | null;
  initialPrefs?: Partial<Prefs>;
}

function App({ initialSession, initialPrefs }: AppProps) {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <PrefsProvider initial={initialPrefs}>
        <SessionProvider initialSession={initialSession}>
          <Themed />
        </SessionProvider>
      </PrefsProvider>
    </SafeAreaProvider>
  );
}

function Themed() {
  const { prefs } = usePrefs();
  const scheme = useColorScheme();
  const name =
    prefs.theme === 'system'
      ? scheme === 'dark'
        ? 'dark'
        : 'light'
      : prefs.theme;
  return (
    <ThemeProvider name={name}>
      <Root />
    </ThemeProvider>
  );
}

function Root() {
  const { prefs, hydrated: prefsReady, update } = usePrefs();
  const { session, hydrated: sessionReady } = useSession();
  const { colors } = useTheme();
  const [startAction, setStartAction] = useState<StartAction | null>(null);

  let content: React.ReactNode;
  if (!prefsReady || !sessionReady) {
    content = (
      <View style={[styles.splash, { backgroundColor: colors.bg }]}>
        <Text style={[type.display, { color: colors.accent }]}>MoneyTrack</Text>
        <ActivityIndicator color={colors.accent} style={styles.spinner} />
      </View>
    );
  } else if (!session || !prefs.onboarded) {
    content = (
      <Onboarding
        key={session ? 'in' : 'out'}
        initialStep={
          !session ? (prefs.onboarded ? 'login' : 'welcome') : 'tracking'
        }
        onFinish={action => {
          setStartAction(action);
          update({ onboarded: true });
        }}
      />
    );
  } else {
    content = (
      <DataProvider key={session.mode}>
        <ToastProvider>
          <MainApp initialAction={startAction} />
        </ToastProvider>
      </DataProvider>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle={colors.statusBar} />
      <AppLockGate ready={prefsReady && sessionReady}>{content}</AppLockGate>
      <DisclosureHost />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  spinner: { marginTop: 24 },
});

export default App;
