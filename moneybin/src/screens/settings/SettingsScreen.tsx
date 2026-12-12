import React, { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  InfoNote,
  ListRow,
  Screen,
  SectionHeader,
  SegmentedControl,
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
import { relativeTime } from '../../utils/date';
import { useCaptureStatus } from '../shared/hooks';
import { ConfirmSheet } from '../shared/Pickers';

export function SettingsScreen() {
  const nav = useNav();
  const { prefs, update } = usePrefs();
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
    user?.name || me.data?.profile.display_name || (demo ? 'Demo user' : 'You');
  const email = user?.email ?? me.data?.email ?? null;

  const exportAll = async () => {
    if (!api) {
      return;
    }
    setExporting(true);
    try {
      const csv = await api.exportData({ type: 'transactions', format: 'csv' });
      await Share.share({ title: 'MoneyTrack export', message: csv });
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen title="Settings" eyebrow="Your account & privacy">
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
        accessibilityLabel={`Account, ${displayName}. Open`}
      >
        <Avatar name={displayName} size={56} />
        <View style={styles.profileText}>
          <Text style={[type.heading, { color: colors.text }]}>
            {displayName}
          </Text>
          <Text style={[type.small, { color: colors.textMuted }]}>
            {email ?? (me.error ? 'Profile unavailable offline' : '—')}
          </Text>
          <View style={styles.mtXs}>
            <Badge
              label={
                demo
                  ? 'Demo mode — sample data'
                  : user && !user.email_verified
                  ? '! Email not verified'
                  : '✓ Signed in'
              }
              tone={demo || (user && !user.email_verified) ? 'warning' : 'in'}
            />
          </View>
        </View>
        <Icon name="chevronRight" size={14} color={colors.textMuted} />
      </Card>

      {!demo ? (
        <>
          <SectionHeader title="Account" />
          <Card padded={false} style={styles.listCard}>
            <ListRow
              title="Account & sign-in"
              subtitle={
                user
                  ? `${user.providers
                      .map(p =>
                        p === 'google' ? 'Google' : 'Email & password',
                      )
                      .join(' · ')}`
                  : 'Name, password, sign-in methods'
              }
              chevron
              onPress={() => nav.push('Account')}
              divider={false}
            />
          </Card>
        </>
      ) : null}

      <SectionHeader title="Payment capture" />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title={
            capture.status === 'granted'
              ? '✓ Notification capture on'
              : capture.status === 'unsupported'
              ? 'Capture not available on this device'
              : '! Notification capture off'
          }
          subtitle={
            capture.status === 'granted'
              ? `Last capture ${relativeTime(capture.lastCaptureAt)}`
              : capture.status === 'unsupported'
              ? 'Add payments manually or import CSV'
              : 'Allow access to read UPI & bank alerts'
          }
          chevron
          onPress={() => nav.push('NotificationSettings')}
          divider={false}
        />
      </Card>

      <SectionHeader title="Money" />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title="Accounts"
          subtitle="Banks, wallets, cash & cards"
          chevron
          onPress={() => nav.push('Accounts')}
        />
        <ListRow
          title="Categories"
          chevron
          onPress={() => nav.push('Categories')}
        />
        <ListRow
          title="Import bank CSV"
          chevron
          onPress={() => nav.push('Import')}
        />
        <ListRow
          title="Review inbox"
          chevron
          onPress={() => nav.push('Review')}
          divider={false}
        />
      </Card>

      <SectionHeader title="Preferences" />
      <Card style={styles.prefCard}>
        <ListRow
          title="Language"
          subtitle={LANGUAGES.find(l => l.code === prefs.language)?.native}
          chevron
          onPress={() => setSheet('language')}
        />
        <View style={styles.themeRow}>
          <Text
            style={[
              type.body,
              { color: colors.text, marginBottom: spacing.sm },
            ]}
          >
            Theme
          </Text>
          <SegmentedControl
            options={[
              { value: 'dark', label: 'Noir' },
              { value: 'light', label: 'Ivory' },
            ]}
            value={prefs.theme}
            onChange={v => update({ theme: v })}
            accessibilityLabel="Theme"
          />
        </View>
        <SwitchRow
          title="Privacy mode"
          subtitle="Hide all amounts as ₹ •••• — handy in public"
          value={prefs.privacyMode}
          onValueChange={v => update({ privacyMode: v })}
        />
        <SwitchRow
          title="App lock"
          subtitle="Biometric / PIN lock is coming soon. This saves your choice."
          value={prefs.appLock}
          onValueChange={v => update({ appLock: v })}
        />
        <ListRow
          title="Notifications & quiet hours"
          chevron
          onPress={() => nav.push('NotificationSettings')}
          divider={false}
        />
      </Card>

      <SectionHeader title="Privacy & data" />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title="AI assistant"
          subtitle="Ask MoneyTrack · consent, what's shared, clear history"
          chevron
          onPress={() => nav.push('AiSettings')}
        />
        <ListRow
          title="Consents"
          subtitle="What you've allowed, and when"
          chevron
          onPress={() => nav.push('Consents')}
        />
        <ListRow
          title={exporting ? 'Preparing export…' : 'Export my data (CSV)'}
          subtitle="UPI IDs are masked"
          onPress={exporting ? undefined : exportAll}
          chevron
        />
        <ListRow
          title="Your data"
          subtitle="Export everything, restore, deletion status"
          chevron
          onPress={() => nav.push('DataPrivacy')}
        />
        <ListRow
          title="Delete account"
          danger
          onPress={() => nav.push('DataPrivacy')}
          divider={false}
        />
      </Card>

      <SectionHeader title="Help" />
      <Card padded={false} style={styles.listCard}>
        <ListRow title="Help center" chevron onPress={() => nav.push('Help')} />
        <ListRow
          title="Report a missing payment"
          chevron
          onPress={() => nav.push('Help', { type: 'missing_payment' })}
        />
        <ListRow
          title="Send feedback"
          chevron
          onPress={() => nav.push('Help', { type: 'feedback' })}
        />
        <ListRow
          title="About MoneyTrack"
          subtitle={`Version ${APP_VERSION}`}
          chevron
          onPress={() => nav.push('About')}
          divider={false}
        />
      </Card>

      <Button
        label={demo ? 'Leave demo & sign in' : 'Sign out'}
        variant="outline"
        onPress={() => setSheet('signout')}
        style={styles.mtL}
      />

      <Sheet
        visible={sheet === 'profile'}
        onClose={() => setSheet(null)}
        title="Profile"
      >
        <TextField
          label="Display name"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
        <Button
          label="Save"
          disabled={!name.trim()}
          onPress={async () => {
            const r = await mutate(
              a => a.updateMe({ display_name: name.trim() }),
              { success: 'Profile saved' },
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
        title="Language"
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
        <InfoNote text="Full Telugu and Hindi translations are in progress; some screens stay in English for now." />
      </Sheet>

      <ConfirmSheet
        visible={sheet === 'signout'}
        onClose={() => setSheet(null)}
        title={demo ? 'Leave demo?' : 'Sign out?'}
        body={
          demo
            ? 'Demo data is discarded. You can explore again any time.'
            : 'Your data stays safe on the server. Captured payments wait on this phone until you sign in again.'
        }
        confirmLabel={demo ? 'Leave demo' : 'Sign out'}
        onConfirm={() => {
          setSheet(null);
          signOut();
        }}
      />
      <ConfirmSheet
        visible={sheet === 'delete1'}
        onClose={() => setSheet(null)}
        danger
        title="Delete your account?"
        body="All payments, people, loans, budgets and goals will be permanently deleted. This cannot be undone."
        confirmLabel="Continue"
        onConfirm={() => setSheet('delete2')}
      />
      <ConfirmSheet
        visible={sheet === 'delete2'}
        onClose={() => setSheet(null)}
        danger
        loading={deleting}
        title="Are you absolutely sure?"
        body="Last check. We'll schedule deletion and sign you out. Consider exporting your data first."
        confirmLabel="Yes, delete everything"
        onConfirm={async () => {
          if (!api) {
            return;
          }
          setDeleting(true);
          try {
            await api.deleteMyAccount();
            setSheet(null);
            show({ message: 'Account deletion scheduled' });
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
});
