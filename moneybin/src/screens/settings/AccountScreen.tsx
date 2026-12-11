import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import {
  Avatar,
  Badge,
  Button,
  Card,
  InfoNote,
  ListRow,
  Screen,
  SectionHeader,
  TextField,
} from '../../components';
import { authErrorMessage, PASSWORD_MIN } from '../../state/auth';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';
import { ConfirmSheet } from '../shared/Pickers';

const PROVIDER_LABEL: Record<string, string> = {
  password: 'Email & password',
  google: 'Google',
};

export function AccountScreen() {
  const { session, user, api, signOut, updateName, changePassword } =
    useSession();
  const { colors } = useTheme();
  const { show } = useToast();
  const [confirmOut, setConfirmOut] = useState(false);

  const [name, setName] = useState(user?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [shown, setShown] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwSubmitted, setPwSubmitted] = useState(false);
  const [currentErr, setCurrentErr] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  if (session?.mode !== 'real' || !user) {
    return (
      <Screen back title="Account">
        <Card variant="gold">
          <Text style={[type.heading, { color: colors.text }]}>
            You’re exploring the demo
          </Text>
          <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
            Demo mode has no account. Sign in or create one to keep your own
            payments safely on the server.
          </Text>
          <Button
            label="Leave demo & sign in"
            variant="outline"
            onPress={() => signOut()}
            style={styles.mtL}
          />
        </Card>
      </Screen>
    );
  }

  const hasPassword = user.providers.includes('password');
  const nameChanged = name.trim() !== (user.name ?? '') && !!name.trim();

  const saveName = async () => {
    setNameError(null);
    if (!name.trim()) {
      setNameError('Name can’t be empty');
      return;
    }
    setSavingName(true);
    try {
      await updateName(name);
      // Keep the app profile's display name in step (best effort).
      api?.updateMe({ display_name: name.trim() }).catch(() => undefined);
      show({ message: 'Name saved' });
    } catch (e) {
      setNameError(authErrorMessage(e));
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async () => {
    setPwSubmitted(true);
    setCurrentErr(null);
    setPwError(null);
    if (!current || next.length < PASSWORD_MIN) {
      return;
    }
    setPwBusy(true);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setPwSubmitted(false);
      show({ message: 'Password changed' });
    } catch (e) {
      if (
        e instanceof ApiError &&
        (e.code === 'invalid_credentials' || e.status === 401)
      ) {
        setCurrentErr('Current password is incorrect');
      } else {
        setPwError(authErrorMessage(e));
      }
    } finally {
      setPwBusy(false);
    }
  };

  const toggle = (
    <Pressable
      onPress={() => setShown(s => !s)}
      accessibilityRole="button"
      accessibilityLabel={shown ? 'Hide passwords' : 'Show passwords'}
      hitSlop={10}
      style={styles.toggle}
    >
      <Text style={[type.label, { color: colors.gold }]}>
        {shown ? 'Hide' : 'Show'}
      </Text>
    </Pressable>
  );

  return (
    <Screen back title="Account" eyebrow="Sign-in & security">
      <Card variant="gold" style={styles.profile}>
        <Avatar name={user.name || user.email} size={56} />
        <View style={styles.profileText}>
          <Text style={[type.heading, { color: colors.text }]}>
            {user.name || 'No name yet'}
          </Text>
          <Text style={[type.small, { color: colors.textMuted }]}>
            {user.email}
          </Text>
          <View style={styles.mtXs}>
            <Badge
              label={
                user.email_verified
                  ? '✓ Email verified'
                  : '! Email not verified'
              }
              tone={user.email_verified ? 'in' : 'warning'}
            />
          </View>
        </View>
      </Card>

      <SectionHeader title="Sign-in methods" />
      <Card padded={false} style={styles.listCard}>
        {user.providers.map((p, i) => (
          <ListRow
            key={p}
            title={PROVIDER_LABEL[p] ?? p}
            subtitle={p === 'google' ? 'Continue with Google' : user.email}
            right={<Badge label="Linked" tone="gold" />}
            divider={i < user.providers.length - 1}
          />
        ))}
      </Card>

      <SectionHeader title="Name" />
      <Card>
        <TextField
          label="Display name"
          value={name}
          onChangeText={v => {
            setNameError(null);
            setName(v);
          }}
          autoCapitalize="words"
          error={nameError}
          testID="account-name"
        />
        <Button
          label="Save name"
          variant="outline"
          onPress={saveName}
          loading={savingName}
          disabled={!nameChanged}
          testID="account-save-name"
        />
      </Card>

      {hasPassword ? (
        <>
          <SectionHeader title="Change password" />
          <Card>
            <TextField
              label="Current password"
              value={current}
              onChangeText={v => {
                setCurrentErr(null);
                setCurrent(v);
              }}
              secureTextEntry={!shown}
              autoCapitalize="none"
              right={toggle}
              error={
                currentErr ??
                (pwSubmitted && !current ? 'Enter your current password' : null)
              }
              testID="account-current-password"
            />
            <TextField
              label="New password"
              value={next}
              onChangeText={setNext}
              secureTextEntry={!shown}
              autoCapitalize="none"
              hint={`At least ${PASSWORD_MIN} characters`}
              error={
                pwSubmitted && next.length < PASSWORD_MIN
                  ? `Use at least ${PASSWORD_MIN} characters`
                  : null
              }
              testID="account-new-password"
            />
            {pwError ? <InfoNote tone="warning" text={pwError} /> : null}
            <Button
              label="Change password"
              variant="outline"
              onPress={savePassword}
              loading={pwBusy}
              testID="account-change-password"
            />
          </Card>
        </>
      ) : (
        <InfoNote text="You sign in with Google, so there’s no MoneyTrack password to manage." />
      )}

      <Button
        label="Sign out"
        variant="outline"
        onPress={() => setConfirmOut(true)}
        style={styles.mtXL}
        testID="account-sign-out"
      />
      <ConfirmSheet
        visible={confirmOut}
        onClose={() => setConfirmOut(false)}
        title="Sign out?"
        body="Your data stays safe on the server. Captured payments wait on this phone until you sign in again."
        confirmLabel="Sign out"
        onConfirm={() => {
          setConfirmOut(false);
          signOut();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center' },
  profileText: { flex: 1, marginLeft: spacing.lg },
  listCard: { paddingHorizontal: spacing.lg },
  toggle: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingLeft: spacing.md,
  },
  mtXs: { marginTop: spacing.xs },
  mtSm: { marginTop: spacing.sm },
  mtL: { marginTop: spacing.lg },
  mtXL: { marginTop: spacing.xxl },
});
