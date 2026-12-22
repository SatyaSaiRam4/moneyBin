import React, { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import {
  PrimaryButton,
  Row,
  Screen,
  Section,
  SegmentedTabs,
  SwitchRow,
  TextField,
} from '../../components';
import { LANGUAGES, type Lang } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage } from '../../state/useQuery';
import { spacing } from '../../theme';
import { AccountScreen } from './AccountScreen';
import { FingerprintSetting } from './FingerprintSetting';

/** Settings → Appearance: two segmented controls (theme, language). */
export function AppearanceScreen() {
  const { prefs, update, t } = usePrefs();
  const { api } = useSession();
  return (
    <Screen back title={t('set3.row.appearance')}>
      <Section title={t('v4.theme')}>
        <View style={styles.pad}>
          <SegmentedTabs
            accessibilityLabel={t('v4.theme')}
            testIDPrefix="theme"
            value={prefs.theme}
            onChange={v => update({ theme: v })}
            options={[
              { value: 'light', label: t('v4.light') },
              { value: 'dark', label: t('v4.dark') },
              { value: 'system', label: t('v4.phone') },
            ]}
          />
        </View>
      </Section>
      <Section title={t('settings.language')}>
        <View style={styles.pad}>
          <SegmentedTabs<Lang>
            accessibilityLabel={t('settings.language')}
            testIDPrefix="lang"
            value={prefs.language}
            onChange={code => {
              update({ language: code });
              api?.updateMe({ locale: `${code}-IN` }).catch(() => undefined);
            }}
            options={LANGUAGES.map(l => ({ value: l.code, label: l.native }))}
          />
        </View>
      </Section>
    </Screen>
  );
}

/** Settings → Privacy & security: lock, hide amounts, export, delete; the rest under "More". */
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
    <Screen back title={t('v4.privacy')}>
      <Section title={t('set5.sec.protect')}>
        <Row
          glyph="lock"
          tone="rose"
          title={t('v4.appLock')}
          value={prefs.appLock ? t('setup.isOn') : t('v4.off')}
          onPress={() => nav.push('Security')}
          testID="privacy-lock"
        />
        <FingerprintSetting glyph="shield" />
        <SwitchRow
          glyph="eyeOff"
          title={t('settings.privacyMode')}
          value={prefs.privacyMode}
          onValueChange={v => update({ privacyMode: v })}
        />
      </Section>

      <Section title={t('set5.sec.data')}>
        <Row
          glyph="upload"
          tone="info"
          title={t('v4.export')}
          value={exporting ? '…' : undefined}
          onPress={exporting ? undefined : exportAll}
          testID="privacy-export"
        />
      </Section>

      <Section title={t('set3.more')}>
        <Row
          compact
          glyph="sparkle"
          tone="violet"
          title={t('set.ai')}
          onPress={() => nav.push('AiSettings')}
          testID="privacy-ai"
        />
        <Row
          compact
          glyph="receipt"
          tone="info"
          title={t('consents.title')}
          onPress={() => nav.push('Consents')}
          testID="privacy-consents"
        />
        <Row
          compact
          glyph="receipt"
          tone="info"
          title={t('vault.title')}
          onPress={() => nav.push('Vault')}
        />
        <Row
          compact
          glyph="folder"
          tone="info"
          title={t('set.yourData')}
          onPress={() => nav.push('DataPrivacy')}
          testID="privacy-data"
        />
      </Section>

      <Section>
        <Row
          glyph="trash"
          title={t('settings.deleteAccount')}
          danger
          onPress={() => nav.push('DataPrivacy')}
          testID="privacy-delete"
        />
      </Section>
    </Screen>
  );
}

const validTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Settings → Alerts: a short list of switches (titles only), quiet hours, and two "more" rows. */
export function AlertsScreen() {
  const nav = useNav();
  const { prefs, update, t } = usePrefs();
  const { show } = useToast();
  const [qh, setQh] = useState(prefs.quietHours);
  const dirty =
    qh.start !== prefs.quietHours.start || qh.end !== prefs.quietHours.end;
  return (
    <Screen back title={t('set3.row.alerts')}>
      <Section title={t('set5.sec.payments')}>
        <SwitchRow
          icon="bell"
          title={t('notifSettings.paymentPrompt')}
          value={prefs.notifyPaymentPrompts}
          onValueChange={v => update({ notifyPaymentPrompts: v })}
        />
      </Section>
      <Section title={t('set5.sec.reminders')}>
        <SwitchRow
          icon="plan"
          title={t('notifSettings.budget')}
          value={prefs.notifyBudgetAlerts}
          onValueChange={v => update({ notifyBudgetAlerts: v })}
        />
        <SwitchRow
          icon="calendar"
          title={t('notifSettings.due')}
          value={prefs.notifyDueReminders}
          onValueChange={v => update({ notifyDueReminders: v })}
        />
        <SwitchRow
          icon="receipt"
          title={t('notifSettings.digest')}
          value={prefs.notifyReviewDigest}
          onValueChange={v => update({ notifyReviewDigest: v })}
        />
      </Section>
      <Section>
        <SwitchRow
          icon="moon"
          title={t('notifSettings.quiet')}
          value={prefs.quietHours.enabled}
          onValueChange={v => {
            setQh({ ...qh, enabled: v });
            update({ quietHours: { ...prefs.quietHours, enabled: v } });
          }}
        />
      </Section>

      {prefs.quietHours.enabled ? (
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
      ) : null}
      {prefs.quietHours.enabled && dirty ? (
        <PrimaryButton
          label={t('notifSettings.saveQuiet')}
          testID="alerts-quiet-save"
          disabled={!validTime(qh.start) || !validTime(qh.end)}
          onPress={() => {
            update({ quietHours: qh });
            show({ message: t('notifSettings.quietSaved') });
          }}
        />
      ) : null}

      <Section title={t('set3.more')}>
        <Row
          compact
          glyph="bell"
          tone="warn"
          title={t('set3.alerts.types')}
          onPress={() => nav.push('NotificationTypes')}
          testID="alerts-types"
        />
        <Row
          compact
          glyph="settings"
          tone="slate"
          title={t('set3.alerts.all')}
          onPress={() => nav.push('NotificationSettings')}
          testID="alerts-all"
        />
      </Section>
    </Screen>
  );
}

/** Old route "Sign-in & phones": now the one Account screen. */
export function SignInPhonesScreen() {
  return <AccountScreen />;
}

const styles = StyleSheet.create({
  pad: { padding: spacing.md },
  times: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.lg },
  timeField: { flex: 1 },
});
