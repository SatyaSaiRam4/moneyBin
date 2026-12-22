import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Avatar,
  Card,
  Icon,
  PrimaryButton,
  Row,
  Screen,
  Section,
  Sheet,
  Tag,
  TextField,
} from '../../components';
import { LANGUAGES } from '../../i18n';
import { SignOutSheet } from './SignOutSheet';
import { useNav } from '../../navigation/NavContext';
import { useTrackingSetup } from '../../services/trackingSetup';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, TOUCH, type, useTheme } from '../../theme';
import { ConfirmSheet } from '../shared/Pickers';

/** "ravi.kumar@gmail.com" → "r•••••@gmail.com"; a phone shows only its last 2 digits. */
export function maskContact(c: string | null): string {
  if (!c) {
    return '—';
  }
  const at = c.indexOf('@');
  if (at > 0) {
    return `${c[0]}•••••${c.slice(at)}`;
  }
  const digits = c.replace(/\D/g, '');
  return digits.length > 4 ? `•••••• ${digits.slice(-2)}` : c;
}

/** Settings: profile card, ONE grouped list (icon + title [+ short value]), then Sign out. */
export function SettingsScreen() {
  const nav = useNav();
  const { t, prefs } = usePrefs();
  const { session, signOut, user } = useSession();
  const { colors } = useTheme();
  const mutate = useMutate();
  const me = useQuery(a => a.getMe(), []);
  const setup = useTrackingSetup();
  const [sheet, setSheet] = useState<null | 'profile' | 'signout'>(null);
  const [name, setName] = useState('');

  const demo = session?.mode === 'demo';
  const displayName =
    user?.name ||
    me.data?.profile.display_name ||
    (demo ? t('settings.demoUser') : t('settings.you'));
  const contact = user?.email ?? user?.phone ?? me.data?.email ?? null;

  // a small dot ONLY when tracking needs attention; otherwise nothing
  const trackingDot = setup.supported && setup.ready && !setup.allOn;
  const lang = LANGUAGES.find(l => l.code === prefs.language)?.native;

  return (
    <Screen back title={t('settings.title')}>
      <Card
        style={styles.profile}
        onPress={() => {
          if (!demo) {
            nav.push('Account');
            return;
          }
          setName(me.data?.profile.display_name ?? '');
          setSheet('profile');
        }}
        accessibilityLabel={t('settings.accountA11y', { name: displayName })}
      >
        <Avatar name={displayName} size={56} />
        <View style={styles.profileText}>
          <Text
            style={[type.heading, { color: colors.text }]}
            numberOfLines={2}
          >
            {displayName}
          </Text>
          <Text
            style={[type.body, { color: colors.textMuted }]}
            numberOfLines={1}
          >
            {demo ? t('set3.demoName') : maskContact(contact)}
          </Text>
          <View style={styles.primaryTag}>
            <Tag tone="in" icon="check" label={t('v6s.set.primary')} />
          </View>
        </View>
        <Icon name="chevronRight" size={14} color={colors.textMuted} />
      </Card>

      <Section title={t('v6s.set.sec.track')} style={styles.list}>
        <Row
          glyph="bolt"
          tone="teal"
          title={t('v4.tracking')}
          subtitle={t('set5.tracking.sub')}
          dot={trackingDot}
          onPress={() => nav.push('SetupTracking')}
          testID="settings-tracking"
        />
        <Row
          glyph="bank"
          tone="slate"
          title={t('set3.row.bank')}
          subtitle={t('set5.bank.sub')}
          onPress={() => nav.push('BankAccounts')}
          testID="settings-bank"
        />
        <Row
          glyph="bell"
          tone="warn"
          title={t('set3.row.alerts')}
          subtitle={t('set5.alerts.sub')}
          onPress={() => nav.push('Alerts')}
          testID="settings-alerts"
        />
      </Section>
      <Section title={t('v6s.set.sec.look')} style={styles.list}>
        <Row
          glyph="mic"
          tone="in"
          title={t('v4.maya')}
          subtitle={t('set5.maya.sub')}
          onPress={() => nav.push('MayaSettings')}
          testID="settings-maya"
        />
        <Row
          glyph="palette"
          tone="violet"
          title={t('set3.row.appearance')}
          subtitle={t('set5.appearance.sub')}
          value={lang}
          onPress={() => nav.push('Appearance')}
          testID="settings-appearance"
        />
      </Section>
      <Section title={t('v6s.set.sec.safe')} style={styles.list}>
        <Row
          glyph="lock"
          tone="rose"
          title={t('v4.privacy')}
          subtitle={t('set5.privacy.sub')}
          onPress={() => nav.push('PrivacyLock')}
          testID="settings-privacy"
        />
        <Row
          glyph="user"
          tone="info"
          title={t('v4.account')}
          subtitle={t('set5.account.sub')}
          onPress={() => nav.push('Account')}
          testID="settings-account"
        />
      </Section>
      <Section title={t('v6s.set.sec.help')} style={styles.list}>
        <Row
          glyph="chat"
          tone="gold"
          title={t('v4.help')}
          subtitle={t('set5.help.sub')}
          onPress={() => nav.push('Help')}
          testID="settings-help"
        />
      </Section>

      <Pressable
        onPress={() => setSheet('signout')}
        accessibilityRole="button"
        accessibilityLabel={
          demo ? t('account.leaveDemo') : t('account.signOut')
        }
        style={styles.signout}
        testID="settings-signout"
      >
        <Text style={[type.bodyStrong, { color: colors.moneyOut }]}>
          {demo ? t('account.leaveDemo') : t('account.signOut')}
        </Text>
      </Pressable>

      <Sheet
        visible={sheet === 'profile'}
        onClose={() => setSheet(null)}
        title={t('settings.profile')}
      >
        <TextField
          label={t('account.displayName')}
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
        <PrimaryButton
          label={t('common.save')}
          disabled={!name.trim()}
          onPress={async () => {
            const r = await mutate(
              a => a.updateMe({ display_name: name.trim() }),
              { success: t('settings.profileSaved') },
            );
            if (r) {
              setSheet(null);
            }
          }}
        />
      </Sheet>

      {demo ? (
        <ConfirmSheet
          visible={sheet === 'signout'}
          onClose={() => setSheet(null)}
          title={t('settings.leaveDemoQ')}
          body={t('settings.leaveDemoBody')}
          confirmLabel={t('settings.leaveDemo')}
          onConfirm={() => {
            setSheet(null);
            signOut();
          }}
        />
      ) : (
        <SignOutSheet
          visible={sheet === 'signout'}
          onClose={() => setSheet(null)}
          onConfirm={() => {
            setSheet(null);
            signOut();
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center' },
  profileText: { flex: 1, marginLeft: spacing.lg },
  list: { marginTop: spacing.xl },
  primaryTag: { marginTop: spacing.xs },
  signout: {
    minHeight: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg,
  },
});
