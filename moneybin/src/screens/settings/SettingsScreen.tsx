import React, { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  ListRow,
  BigActionButton,
  Chip,
  MoreOptions,
  Screen,
  SectionHeader,
  Sheet,
  SwitchRow,
  TextField,
} from '../../components';
import { APP_VERSION } from '../../config';
import { LANGUAGES } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { relTime } from '../../i18n/format';
import { useCaptureStatus } from '../shared/hooks';
import { ConfirmSheet } from '../shared/Pickers';

export function SettingsScreen() {
  const nav = useNav();
  const { prefs, update, t } = usePrefs();
  const { session, api, signOut, user } = useSession();
  const { colors } = useTheme();
  const { show } = useToast();
  const mutate = useMutate();
  const me = useQuery(a => a.getMe(), []);
  const capture = useCaptureStatus();
  const [sheet, setSheet] = useState<
    null | 'profile' | 'language' | 'delete1' | 'delete2' | 'signout'
  >(null);
  const [name, setName] = useState('');
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const demo = session?.mode === 'demo';
  const displayName =
    user?.name ||
    me.data?.profile.display_name ||
    (demo ? t('settings.demoUser') : t('settings.you'));
  const email = user?.email ?? user?.phone ?? me.data?.email ?? null;

  const exportAll = async () => {
    if (!api) {
      return;
    }
    setExporting(true);
    try {
      const csv = await api.exportData({ type: 'transactions', format: 'csv' });
      await Share.share({ title: t('settings.exportTitle'), message: csv });
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen
      title={t('settings.title')}
      subtitle={t('set.sub')}
      guide={{
        key: 'settings',
        steps: [
          { glyph: '🔤', text: t('set.guide.1') },
          { glyph: '🙈', text: t('set.guide.2') },
          { glyph: '🔒', text: t('set.guide.3') },
        ],
      }}
    >
      <BigActionButton
        glyph="🔤"
        label={t('set.lang.big')}
        hint={t('set.lang.hint', {
          lang: LANGUAGES.find(l => l.code === prefs.language)?.native ?? '',
        })}
        onPress={() => setSheet('language')}
        testID="settings-language"
      />

      <SectionHeader title={t('set.easy')} />
      <Card style={styles.prefCard}>
        <View style={styles.themeRow}>
          <Text
            style={[
              type.body,
              { color: colors.text, marginBottom: spacing.sm },
            ]}
          >
            {t('settings.theme')}
          </Text>
          <View style={styles.chips}>
            <Chip
              label={t('settings.themeNoir')}
              selected={prefs.theme === 'dark'}
              onPress={() => update({ theme: 'dark' })}
            />
            <Chip
              label={t('settings.themeIvory')}
              selected={prefs.theme === 'light'}
              onPress={() => update({ theme: 'light' })}
            />
          </View>
        </View>
        <SwitchRow
          title={t('settings.privacyMode')}
          subtitle={t('settings.privacyModeSub')}
          value={prefs.privacyMode}
          onValueChange={v => update({ privacyMode: v })}
        />
        <ListRow
          title={t('security.title')}
          subtitle={
            prefs.appLock ? t('settings.lockOnSub') : t('settings.lockOffSub')
          }
          chevron
          onPress={() => nav.push('Security')}
        />
        <ListRow
          title={t('settings.notifQuiet')}
          chevron
          onPress={() => nav.push('NotificationSettings')}
          divider={false}
        />
      </Card>

      <SectionHeader title={t('settings.account')} />
      <Card
        variant="gold"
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
          <Text style={[type.heading, { color: colors.text }]}>
            {displayName}
          </Text>
          <Text style={[type.small, { color: colors.textMuted }]}>
            {email ?? (me.error ? t('settings.profileOffline') : '—')}
          </Text>
          <View style={styles.mtXs}>
            <Badge
              label={
                demo
                  ? t('settings.demoBadge')
                  : user && user.email && !user.email_verified
                  ? t('account.notVerified')
                  : t('settings.signedIn')
              }
              tone={
                demo || (user && user.email && !user.email_verified)
                  ? 'warning'
                  : 'in'
              }
            />
          </View>
        </View>
        <Icon name="chevronRight" size={14} color={colors.textMuted} />
      </Card>
      {!demo ? (
        <Card padded={false} style={[styles.listCard, styles.mtSm]}>
          <ListRow
            title={t('settings.accountSignIn')}
            subtitle={
              user
                ? `${user.providers
                    .map(p =>
                      p === 'google'
                        ? t('account.providerGoogle')
                        : p === 'phone'
                        ? t('account.providerPhone')
                        : t('account.providerPassword'),
                    )
                    .join(' · ')}`
                : t('settings.accountSub')
            }
            chevron
            onPress={() => nav.push('Account')}
          />
          <ListRow
            title={t('phones.title')}
            subtitle={t('phones.sub')}
            chevron
            onPress={() => nav.push('YourPhones')}
            divider={false}
          />
        </Card>
      ) : null}

      <SectionHeader title={t('settings.paymentCapture')} />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title={
            capture.status === 'granted'
              ? t('settings.captureOn')
              : capture.status === 'unsupported'
              ? t('settings.captureNA')
              : t('settings.captureOff')
          }
          subtitle={
            capture.status === 'granted'
              ? t('notifSettings.lastCapture', {
                  when: relTime(t, capture.lastCaptureAt),
                })
              : capture.status === 'unsupported'
              ? t('settings.captureNASub')
              : t('settings.captureOffSub')
          }
          chevron
          onPress={() => nav.push('NotificationSettings')}
        />
        <ListRow
          title={t('track.entry')}
          subtitle={t('track.entrySub')}
          chevron
          onPress={() => nav.push('TrackingCheck')}
          divider={false}
        />
      </Card>

      <SectionHeader title={t('settings.money')} />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title={t('accounts.title')}
          subtitle={t('settings.accountsSub')}
          chevron
          onPress={() => nav.push('Accounts')}
        />
        <ListRow
          title={t('bank.title')}
          subtitle={t('bank.entrySub')}
          chevron
          onPress={() => nav.push('BankAccounts')}
        />
        <ListRow
          title={t('categories.title')}
          chevron
          onPress={() => nav.push('Categories')}
        />
        <ListRow
          title={t('settings.importCsv')}
          chevron
          onPress={() => nav.push('Import')}
        />
        <ListRow
          title={t('settings.reviewInbox')}
          chevron
          onPress={() => nav.push('Review')}
          divider={false}
        />
      </Card>

      <SectionHeader title={t('settings.help')} />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title={t('help.title')}
          chevron
          onPress={() => nav.push('Help')}
        />
        <ListRow
          title={t('settings.reportMissing')}
          chevron
          onPress={() => nav.push('Help', { type: 'missing_payment' })}
        />
        <ListRow
          title={t('settings.sendFeedback')}
          chevron
          onPress={() => nav.push('Help', { type: 'feedback' })}
          divider={false}
        />
      </Card>

      <MoreOptions label={t('set.more')} testID="settings-more">
        <SectionHeader title={t('settings.privacyData')} />
        <Card padded={false} style={styles.listCard}>
          <ListRow
            title={t('set.ai')}
            subtitle={t('set.aiSub')}
            chevron
            onPress={() => nav.push('AiSettings')}
          />
          <ListRow
            title={t('consents.title')}
            subtitle={t('settings.consentsSub')}
            chevron
            onPress={() => nav.push('Consents')}
          />
          <ListRow
            title={exporting ? t('settings.exporting') : t('settings.export')}
            subtitle={t('settings.upiMasked')}
            onPress={exporting ? undefined : exportAll}
            chevron
          />
          <ListRow
            title={t('vault.title')}
            subtitle={t('vault.settingsSub')}
            chevron
            onPress={() => nav.push('Vault')}
          />
          <ListRow
            title={t('set.yourData')}
            subtitle={t('set.yourDataSub')}
            chevron
            onPress={() => nav.push('DataPrivacy')}
          />
          <ListRow
            title={t('settings.about')}
            subtitle={t('about.version', { v: APP_VERSION })}
            chevron
            onPress={() => nav.push('About')}
          />
          <ListRow
            title={t('settings.deleteAccount')}
            danger
            onPress={() => nav.push('DataPrivacy')}
            divider={false}
          />
        </Card>
      </MoreOptions>

      <BigActionButton
        glyph="🚪"
        label={demo ? t('account.leaveDemo') : t('account.signOut')}
        variant="secondary"
        onPress={() => setSheet('signout')}
        style={styles.mtL}
        testID="settings-signout"
      />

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

      <Sheet
        visible={sheet === 'language'}
        onClose={() => setSheet(null)}
        title={t('settings.language')}
      >
        {LANGUAGES.map(l => (
          <ListRow
            key={l.code}
            title={l.native}
            subtitle={l.label}
            right={
              prefs.language === l.code ? (
                <Icon name="check" size={16} color={colors.gold} />
              ) : undefined
            }
            onPress={() => {
              update({ language: l.code });
              api?.updateMe({ locale: `${l.code}-IN` }).catch(() => undefined);
              setSheet(null);
            }}
          />
        ))}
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
      <ConfirmSheet
        visible={sheet === 'delete1'}
        onClose={() => setSheet(null)}
        danger
        title={t('settings.deleteQ')}
        body={t('settings.deleteBody')}
        confirmLabel={t('common.continue')}
        onConfirm={() => setSheet('delete2')}
      />
      <ConfirmSheet
        visible={sheet === 'delete2'}
        onClose={() => setSheet(null)}
        danger
        loading={deleting}
        title={t('settings.deleteQ2')}
        body={t('settings.deleteBody2')}
        confirmLabel={t('settings.deleteConfirm')}
        onConfirm={async () => {
          if (!api) {
            return;
          }
          setDeleting(true);
          try {
            await api.deleteMyAccount();
            setSheet(null);
            show({ message: t('settings.deletionScheduled') });
            signOut();
          } catch (e) {
            show({ message: errorMessage(e), tone: 'error' });
          } finally {
            setDeleting(false);
          }
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center' },
  profileText: { flex: 1, marginLeft: spacing.lg },
  mtXs: { marginTop: spacing.xs },
  mtL: { marginTop: spacing.xxl },
  listCard: { paddingHorizontal: spacing.lg },
  prefCard: { paddingVertical: spacing.xs },
  themeRow: { paddingVertical: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  mtSm: { marginTop: spacing.sm },
});
