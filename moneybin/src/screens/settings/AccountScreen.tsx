import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../api/client';
import {
  Avatar,
  Badge,
  BigActionButton,
  Button,
  Card,
  InfoNote,
  ListRow,
  Screen,
  SectionHeader,
  TextField,
} from '../../components';
import type { StringKey } from '../../i18n';
import { authErrorMessage, PASSWORD_MIN } from '../../state/auth';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';
import { useNav } from '../../navigation/NavContext';
import { ConfirmSheet } from '../shared/Pickers';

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
  const [confirmOut, setConfirmOut] = useState(false);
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
      <Screen back title={t('account.title')} subtitle={t('signin.sub')}>
        <Card variant="gold">
          <Text style={[type.heading, { color: colors.text }]}>
            {t('account.demoTitle')}
          </Text>
          <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
            {t('account.demoBody')}
          </Text>
          <BigActionButton
            glyph="🔑"
            label={t('account.leaveDemo')}
            onPress={() => signOut()}
            style={styles.mtL}
            testID="account-leave-demo"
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
      setNameError(t('account.nameEmpty'));
      return;
    }
    setSavingName(true);
    try {
      await updateName(name);
      // Keep the app profile's display name in step (best effort).
      api?.updateMe({ display_name: name.trim() }).catch(() => undefined);
      show({ message: t('account.nameSaved') });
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
      <Text style={[type.label, { color: colors.gold }]}>
        {shown ? t('account.hide') : t('account.show')}
      </Text>
    </Pressable>
  );

  return (
    <Screen
      back
      title={t('account.title')}
      subtitle={t('signin.sub')}
      guide={{
        key: 'account',
        steps: [
          { glyph: '✏️', text: t('signin.guide.1') },
          { glyph: '🔑', text: t('signin.guide.2') },
          { glyph: '🚪', text: t('signin.guide.3') },
        ],
      }}
    >
      <Card variant="gold" style={styles.profile}>
        <Avatar name={user.name || user.email || user.phone || '?'} size={56} />
        <View style={styles.profileText}>
          <Text style={[type.heading, { color: colors.text }]}>
            {user.name || t('account.noName')}
          </Text>
          <Text style={[type.small, { color: colors.textMuted }]}>
            {user.email ?? user.phone ?? ''}
          </Text>
          <View style={styles.mtXs}>
            {user.email ? (
            <Badge
              label={
                user.email_verified
                  ? t('account.verified')
                  : t('account.notVerified')
              }
              tone={user.email_verified ? 'in' : 'warning'}
            />
            ) : null}
          </View>
        </View>
      </Card>

      <SectionHeader title={t('account.methods')} />
      <Card padded={false} style={styles.listCard}>
        {user.providers.map((p, i) => (
          <ListRow
            key={p}
            title={PROVIDER_LABEL[p] ? t(PROVIDER_LABEL[p]) : p}
            subtitle={
              p === 'google'
                ? t('account.continueGoogle')
                : p === 'phone'
                ? user.phone ?? null
                : user.email
            }
            right={<Badge label={t('account.linked')} tone="gold" />}
            divider={i < user.providers.length - 1}
          />
        ))}
      </Card>

      <SectionHeader title={t('account.safety')} />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title={t('ways.title')}
          subtitle={t('ways.sub')}
          chevron
          onPress={() => nav.push('SignInWays')}
        />
        <ListRow
          title={t('phones.title')}
          subtitle={t('phones.sub')}
          chevron
          onPress={() => nav.push('YourPhones')}
        />
        <ListRow
          title={t('recovery.title')}
          subtitle={t('recovery.sub')}
          chevron
          onPress={() => nav.push('AccountRecovery')}
          divider={false}
        />
      </Card>

      <SectionHeader title={t('account.nameSection')} />
      <Card>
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
        <Button
          label={t('account.saveName')}
          variant="outline"
          onPress={saveName}
          loading={savingName}
          disabled={!nameChanged}
          testID="account-save-name"
        />
      </Card>

      {hasPassword ? (
        <>
          <SectionHeader title={t('account.changePw')} />
          <Card>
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
              hint={t('account.minChars', { n: PASSWORD_MIN })}
              error={
                pwSubmitted && next.length < PASSWORD_MIN
                  ? t('signin.pwShort', { n: PASSWORD_MIN })
                  : null
              }
              testID="account-new-password"
            />
            {pwError ? <InfoNote tone="warning" text={pwError} /> : null}
            <Button
              label={t('account.changePw')}
              variant="outline"
              onPress={savePassword}
              loading={pwBusy}
              testID="account-change-password"
            />
          </Card>
        </>
      ) : (
        <InfoNote text={t('account.googleOnly')} />
      )}

      <BigActionButton
        glyph="🚪"
        label={t('account.signOut')}
        variant="secondary"
        onPress={() => setConfirmOut(true)}
        style={styles.mtXL}
        testID="account-sign-out"
      />
      <ConfirmSheet
        visible={confirmOut}
        onClose={() => setConfirmOut(false)}
        title={t('account.signOutQ')}
        body={t('account.signOutBody')}
        confirmLabel={t('account.signOut')}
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
