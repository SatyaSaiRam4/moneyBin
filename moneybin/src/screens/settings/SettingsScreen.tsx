import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  MenuRow,
  menuCardStyle,
  Screen,
  Sheet,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useTrackingSetup } from '../../services/trackingSetup';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';
import { ConfirmSheet } from '../shared/Pickers';

/**
 * Settings, short and simple (like WhatsApp): your profile, then seven rows that each open one
 * clear screen, then Sign out. Everything else is inside those screens (under "More").
 */
export function SettingsScreen() {
  const nav = useNav();
  const { t } = usePrefs();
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

  const trackingRight = !setup.supported ? null : !setup.ready ? null : setup.allOn ? (
    <Badge label={`✓ ${t('setup.allOn')}`} tone="in" />
  ) : (
    <Badge label={t('setup.needs')} tone="warning" />
  );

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
        <Avatar name={displayName} size={60} />
        <View style={styles.profileText}>
          <Text style={[type.heading, { color: colors.text }]} numberOfLines={2}>
            {displayName}
          </Text>
          <Text style={[type.small, { color: colors.textMuted }]} numberOfLines={1}>
            {demo ? t('settings.demoBadge') : contact ?? '—'}
          </Text>
        </View>
        <Icon name="chevronRight" size={14} color={colors.textMuted} />
      </Card>

      <Card padded={false} style={[menuCardStyle, styles.list]}>
        <MenuRow
          glyph="⚡"
          title={t('set3.row.tracking')}
          right={trackingRight}
          onPress={() => nav.push('SetupTracking')}
          testID="settings-tracking"
        />
        <MenuRow
          glyph="🏦"
          title={t('set3.row.bank')}
          subtitle={t('set3.row.bankSub')}
          onPress={() => nav.push('BankAccounts')}
          testID="settings-bank"
        />
        <MenuRow
          glyph="🔑"
          title={t('set3.row.signin')}
          subtitle={t('set3.row.signinSub')}
          onPress={() => nav.push('SignInPhones')}
          testID="settings-signin"
        />
        <MenuRow
          glyph="🎙"
          title={t('mv.set.row')}
          subtitle={t('mv.set.rowSub')}
          onPress={() => nav.push('MayaSettings')}
          testID="settings-maya"
        />
        <MenuRow
          glyph="🎨"
          title={t('set3.row.appearance')}
          subtitle={t('set3.row.appearanceSub')}
          onPress={() => nav.push('Appearance')}
          testID="settings-appearance"
        />
        <MenuRow
          glyph="🔒"
          title={t('set3.row.privacy')}
          subtitle={t('set3.row.privacySub')}
          onPress={() => nav.push('PrivacyLock')}
          testID="settings-privacy"
        />
        <MenuRow
          glyph="🔔"
          title={t('set3.row.alerts')}
          subtitle={t('set3.row.alertsSub')}
          onPress={() => nav.push('Alerts')}
          testID="settings-alerts"
        />
        <MenuRow
          glyph="💬"
          title={t('set3.row.help')}
          subtitle={t('set3.row.helpSub')}
          onPress={() => nav.push('Help')}
          divider={false}
          testID="settings-help"
        />
      </Card>

      <Pressable
        onPress={() => setSheet('signout')}
        accessibilityRole="button"
        accessibilityLabel={demo ? t('account.leaveDemo') : t('account.signOut')}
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
        <Button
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

      <ConfirmSheet
        visible={sheet === 'signout'}
        onClose={() => setSheet(null)}
        title={demo ? t('settings.leaveDemoQ') : t('account.signOutQ')}
        body={demo ? t('settings.leaveDemoBody') : t('account.signOutBody')}
        confirmLabel={demo ? t('settings.leaveDemo') : t('account.signOut')}
        onConfirm={() => {
          setSheet(null);
          signOut();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center' },
  profileText: { flex: 1, marginLeft: spacing.lg },
  list: { marginTop: spacing.lg },
  signout: {
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xl,
  },
});
