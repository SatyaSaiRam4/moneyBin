import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import {
  Avatar,
  BottomSheet,
  Card,
  EmptyState,
  PrimaryButton,
  Row,
  Screen,
  Section,
  TextField,
} from '../../components';
import type { StringKey } from '../../i18n';
import { authErrorMessage, PASSWORD_MIN } from '../../state/auth';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { spacing, TOUCH, type, useTheme } from '../../theme';
import { useNav } from '../../navigation/NavContext';
import { TrackingForSection } from './TrackingOwnerSheet';

const PROVIDER_LABEL: Record<string, StringKey> = {
  password: 'account.providerPassword',
  google: 'account.providerGoogle',
  phone: 'account.providerPhone',
};

export function AccountScreen() {
  const { session, user, api, signOut, updateName, changePassword } =
    useSession();
  const { colors } = useTheme();
  const { t } = usePrefs();
  const { show } = useToast();
  const [sheet, setSheet] = useState<null | 'name' | 'password'>(null);
  const nav = useNav();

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
      <Screen back title={t('v4.account')}>
        <EmptyState
          icon="inbox"
          title={t('set3.demoName')}
          actionLabel={t('account.leaveDemo')}
          onAction={() => signOut()}
        />
      </Screen>
    );
  }

  const hasPassword = user.providers.includes('password');
  const nameChanged = name.trim() !== (user.name ?? '') && !!name.trim();

  const saveName = async () => {
    setNameError(null);
    if (!name.trim()) {
      setNameError(t('account.nameEmpty'));
      return;
    }
    setSavingName(true);
    try {
      await updateName(name);
      // Keep the app profile's display name in step (best effort).
      api?.updateMe({ display_name: name.trim() }).catch(() => undefined);
      show({ message: t('account.nameSaved') });
      setSheet(null);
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
      show({ message: t('account.pwChanged') });
      setSheet(null);
    } catch (e) {
      if (
        e instanceof ApiError &&
        (e.code === 'invalid_credentials' || e.status === 401)
      ) {
        setCurrentErr(t('account.currentWrong'));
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
      accessibilityLabel={shown ? t('account.hidePw') : t('account.showPw')}
      hitSlop={10}
      style={styles.toggle}
    >
      <Text style={[type.label, { color: colors.accent }]}>
        {shown ? t('account.hide') : t('account.show')}
      </Text>
    </Pressable>
  );

  return (
    <Screen back title={t('v4.account')}>
      <Card style={styles.profile}>
        <Avatar name={user.name || user.email || user.phone || '?'} size={56} />
        <View style={styles.profileText}>
          <Text
            style={[type.heading, { color: colors.text }]}
            numberOfLines={1}
          >
            {user.name || t('account.noName')}
          </Text>
          <Text
            style={[type.body, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {user.email ?? user.phone ?? ''}
          </Text>
        </View>
      </Card>

      <TrackingForSection />

      <Section>
        <Row
          glyph="edit"
          tone="info"
          title={t('v4.name')}
          value={user.name || undefined}
          onPress={() => setSheet('name')}
          testID="account-edit-name"
        />
        {hasPassword ? (
          <Row
            glyph="key"
          tone="rose"
            title={t('v4.password')}
            onPress={() => setSheet('password')}
            testID="account-edit-password"
          />
        ) : null}
        {user.providers.map(p => (
          <Row
            key={p}
            glyph={p === 'google' ? 'google' : p === 'phone' ? 'phone' : 'mail'}
            title={PROVIDER_LABEL[p] ? t(PROVIDER_LABEL[p]) : p}
            value={
              p === 'phone'
                ? user.phone ?? undefined
                : p === 'google'
                ? undefined
                : user.email ?? undefined
            }
          />
        ))}
      </Section>

      <Section>
        <Row
          glyph="lock"
          tone="rose"
          title={t('ways.title')}
          onPress={() => nav.push('SignInWays')}
          testID="signin-ways"
        />
        <Row
          glyph="phone"
          tone="teal"
          title={t('phones.title')}
          onPress={() => nav.push('YourPhones')}
          testID="signin-phones"
        />
        <Row
          glyph="health"
          tone="in"
          title={t('recovery.title')}
          onPress={() => nav.push('AccountRecovery')}
          testID="signin-recovery"
        />
      </Section>

      <BottomSheet
        visible={sheet === 'name'}
        onClose={() => setSheet(null)}
        title={t('v4.name')}
      >
        <TextField
          label={t('account.displayName')}
          value={name}
          onChangeText={v => {
            setNameError(null);
            setName(v);
          }}
          autoCapitalize="words"
          error={nameError}
          testID="account-name"
        />
        <PrimaryButton
          label={t('account.saveName')}
          onPress={async () => {
            await saveName();
          }}
          loading={savingName}
          disabled={!nameChanged}
          testID="account-save-name"
        />
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'password'}
        onClose={() => setSheet(null)}
        title={t('v4.password')}
      >
        <TextField
          label={t('account.currentPw')}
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
            (pwSubmitted && !current ? t('account.enterCurrent') : null)
          }
          testID="account-current-password"
        />
        <TextField
          label={t('account.newPw')}
          value={next}
          onChangeText={setNext}
          secureTextEntry={!shown}
          autoCapitalize="none"
          error={
            pwSubmitted && next.length < PASSWORD_MIN
              ? t('signin.pwShort', { n: PASSWORD_MIN })
              : pwError
          }
          testID="account-new-password"
        />
        <PrimaryButton
          label={t('account.changePw')}
          onPress={savePassword}
          loading={pwBusy}
          testID="account-change-password"
        />
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center' },
  profileText: { flex: 1, marginLeft: spacing.lg },
  toggle: {
    minHeight: TOUCH,
    justifyContent: 'center',
    paddingLeft: spacing.md,
  },
});
