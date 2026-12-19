import React, { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import {
  Button,
  Card,
  Icon,
  InfoNote,
  ListRow,
  MenuRow,
  menuCardStyle,
  Screen,
  SectionHeader,
  SwitchRow,
  TextField,
} from '../../components';
import { LANGUAGES } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage } from '../../state/useQuery';
import { spacing, useTheme } from '../../theme';

const card = [menuCardStyle, { marginTop: spacing.sm }];

/** Settings → Appearance: Light / Dark / Match phone, and the language. */
export function AppearanceScreen() {
  const { prefs, update, t } = usePrefs();
  const { api } = useSession();
  const { colors } = useTheme();
  const check = <Icon name="check" size={18} color={colors.accent} />;
  const themes = [
    { v: 'light', label: t('set3.light') },
    { v: 'dark', label: t('set3.dark') },
    { v: 'system', label: t('set3.system') },
  ] as const;
  return (
    <Screen back title={t('set3.row.appearance')} subtitle={t('set3.row.appearanceSub')}>
      <SectionHeader title={t('set3.look')} />
      <Card padded={false} style={card}>
        {themes.map((o, i) => (
          <ListRow
            key={o.v}
            title={o.label}
            right={prefs.theme === o.v ? check : undefined}
            onPress={() => update({ theme: o.v })}
            divider={i < themes.length - 1}
            testID={`theme-${o.v}`}
          />
        ))}
      </Card>
      <SectionHeader title={t('settings.language')} />
      <Card padded={false} style={card}>
        {LANGUAGES.map((l, i) => (
          <ListRow
            key={l.code}
            title={l.native}
            subtitle={l.label}
            right={prefs.language === l.code ? check : undefined}
            onPress={() => {
              update({ language: l.code });
              api?.updateMe({ locale: `${l.code}-IN` }).catch(() => undefined);
            }}
            divider={i < LANGUAGES.length - 1}
            testID={`lang-${l.code}`}
          />
        ))}
      </Card>
    </Screen>
  );
}

/** Settings → Privacy & lock: lock, hide amounts, Maya / AI, what we collect, export, delete. */
export function PrivacyLockScreen() {
  const nav = useNav();
  const { prefs, update, t } = usePrefs();
  const { api } = useSession();
  const { show } = useToast();
  const [exporting, setExporting] = useState(false);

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
    <Screen back title={t('set3.row.privacy')} subtitle={t('set3.row.privacySub')}>
      <SectionHeader title={t('set3.sec.lock')} />
      <Card padded={false} style={card}>
        <MenuRow
          glyph="🔐"
          title={t('security.title')}
          subtitle={
            prefs.appLock ? t('settings.lockOnSub') : t('settings.lockOffSub')
          }
          onPress={() => nav.push('Security')}
          testID="privacy-lock"
        />
        <View style={styles.switchPad}>
          <SwitchRow
            title={t('settings.privacyMode')}
            subtitle={t('settings.privacyModeSub')}
            value={prefs.privacyMode}
            onValueChange={v => update({ privacyMode: v })}
          />
        </View>
      </Card>

      <SectionHeader title={t('set3.sec.ai')} />
      <Card padded={false} style={card}>
        <MenuRow
          glyph="✨"
          title={t('set.ai')}
          subtitle={t('set.aiSub')}
          onPress={() => nav.push('AiSettings')}
          testID="privacy-ai"
        />
        <MenuRow
          glyph="📋"
          title={t('consents.title')}
          subtitle={t('settings.consentsSub')}
          onPress={() => nav.push('Consents')}
          testID="privacy-consents"
        />
        <MenuRow
          glyph="📤"
          title={exporting ? t('settings.exporting') : t('settings.export')}
          subtitle={t('settings.upiMasked')}
          onPress={exporting ? undefined : exportAll}
          testID="privacy-export"
        />
        <MenuRow
          glyph="🧾"
          title={t('vault.title')}
          subtitle={t('vault.settingsSub')}
          onPress={() => nav.push('Vault')}
        />
        <MenuRow
          glyph="🗂"
          title={t('set.yourData')}
          subtitle={t('set.yourDataSub')}
          onPress={() => nav.push('DataPrivacy')}
          testID="privacy-data"
        />
        <MenuRow
          glyph="🗑"
          title={t('settings.deleteAccount')}
          danger
          onPress={() => nav.push('DataPrivacy')}
          divider={false}
          testID="privacy-delete"
        />
      </Card>
    </Screen>
  );
}

const validTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Settings → Alerts: what we tell you, reminders and quiet hours, all as simple switches. */
export function AlertsScreen() {
  const nav = useNav();
  const { prefs, update, t } = usePrefs();
  const { show } = useToast();
  const [qh, setQh] = useState(prefs.quietHours);
  const dirty = qh.start !== prefs.quietHours.start || qh.end !== prefs.quietHours.end;
  return (
    <Screen back title={t('set3.row.alerts')} subtitle={t('set3.row.alertsSub')}>
      <SectionHeader title={t('set3.alerts.phone')} />
      <Card padded={false} style={card}>
        <View style={styles.switchPad}>
          <SwitchRow
            title={t('notifSettings.paymentPrompt')}
            subtitle={t('notifSettings.paymentPromptSub')}
            value={prefs.notifyPaymentPrompts}
            onValueChange={v => update({ notifyPaymentPrompts: v })}
          />
          <SwitchRow
            title={t('notifSettings.budget')}
            subtitle={t('notifSettings.budgetSub')}
            value={prefs.notifyBudgetAlerts}
            onValueChange={v => update({ notifyBudgetAlerts: v })}
          />
          <SwitchRow
            title={t('notifSettings.due')}
            subtitle={t('notifSettings.dueSub')}
            value={prefs.notifyDueReminders}
            onValueChange={v => update({ notifyDueReminders: v })}
          />
          <SwitchRow
            title={t('notifSettings.digest')}
            subtitle={t('notifSettings.digestSub')}
            value={prefs.notifyReviewDigest}
            onValueChange={v => update({ notifyReviewDigest: v })}
          />
        </View>
      </Card>

      <SectionHeader title={t('notifSettings.quietIst')} />
      <Card style={card}>
        <SwitchRow
          title={t('notifSettings.quiet')}
          subtitle={
            prefs.quietHours.enabled
              ? t('set3.alerts.quietTimes', {
                  from: prefs.quietHours.start,
                  to: prefs.quietHours.end,
                })
              : t('notifSettings.quietSub')
          }
          value={prefs.quietHours.enabled}
          onValueChange={v => {
            setQh({ ...qh, enabled: v });
            update({ quietHours: { ...prefs.quietHours, enabled: v } });
          }}
        />
        {prefs.quietHours.enabled ? (
          <>
            <View style={styles.times}>
              <TextField
                label={t('notifSettings.from')}
                value={qh.start}
                onChangeText={v => setQh({ ...qh, start: v })}
                placeholder="22:00"
                style={styles.timeField}
                error={validTime(qh.start) ? null : t('notif.badTime')}
                keyboardType="numbers-and-punctuation"
              />
              <TextField
                label={t('notifSettings.to')}
                value={qh.end}
                onChangeText={v => setQh({ ...qh, end: v })}
                placeholder="07:00"
                style={styles.timeField}
                error={validTime(qh.end) ? null : t('notif.badTime')}
                keyboardType="numbers-and-punctuation"
              />
            </View>
            {dirty ? (
              <Button
                label={t('notifSettings.saveQuiet')}
                testID="alerts-quiet-save"
                disabled={!validTime(qh.start) || !validTime(qh.end)}
                onPress={() => {
                  update({ quietHours: qh });
                  show({ message: t('notifSettings.quietSaved') });
                }}
              />
            ) : null}
          </>
        ) : null}
      </Card>

      <SectionHeader title={t('set3.more')} />
      <Card padded={false} style={card}>
        <MenuRow
          glyph="🔔"
          title={t('set3.alerts.types')}
          subtitle={t('set3.alerts.typesSub')}
          onPress={() => nav.push('NotificationTypes')}
          testID="alerts-types"
        />
        <MenuRow
          glyph="⚙️"
          title={t('set3.alerts.all')}
          subtitle={t('notifSettings.title')}
          onPress={() => nav.push('NotificationSettings')}
          divider={false}
          testID="alerts-all"
        />
      </Card>
    </Screen>
  );
}

/** Settings → Sign-in & phones: one place for how you sign in, your password and your phones. */
export function SignInPhonesScreen() {
  const nav = useNav();
  const { t } = usePrefs();
  const { session } = useSession();
  const demo = session?.mode === 'demo';
  return (
    <Screen back title={t('set3.row.signin')} subtitle={t('set3.row.signinSub')}>
      {demo ? <InfoNote text={t('login.demoSub')} /> : null}
      <Card padded={false} style={card}>
        <MenuRow
          glyph="👤"
          title={t('set3.password')}
          subtitle={t('settings.accountSub')}
          onPress={() => nav.push('Account')}
          testID="signin-account"
        />
        <MenuRow
          glyph="🔑"
          title={t('ways.title')}
          subtitle={t('ways.sub')}
          onPress={() => nav.push('SignInWays')}
          testID="signin-ways"
        />
        <MenuRow
          glyph="📱"
          title={t('phones.title')}
          subtitle={t('phones.sub')}
          onPress={() => nav.push('YourPhones')}
          testID="signin-phones"
        />
        <MenuRow
          glyph="🛟"
          title={t('recovery.title')}
          subtitle={t('recovery.sub')}
          onPress={() => nav.push('AccountRecovery')}
          divider={false}
          testID="signin-recovery"
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  switchPad: { paddingHorizontal: 0 },
  times: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md },
  timeField: { flex: 1 },
});

