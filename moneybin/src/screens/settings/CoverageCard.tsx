/**
 * Settings → Tracking: where payments come from. One row per automatic source (SMS, payment apps, email) with a
 * switch or a "Turn on" button, the last captured payment, the last sync, the chosen banks with their limits,
 * and the smallest payments SEEN so far (never presented as a bank limit). Plain about what it cannot do.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, Switch, Text, View } from 'react-native';
import type { IconName } from '../../components';
import { Avatar, Row, Section, TextButton } from '../../components';
import { relTime } from '../../i18n/format';
import {
  captureSources,
  type CaptureSourceKind,
  type CaptureSourcesStatus,
} from '../../native/captureSources';
import { useIsFocused } from '../../navigation/focus';
import { useNav } from '../../navigation/NavContext';
import { usePrefs } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { formatPaise } from '../../utils/money';
import { LimitLines, useBankChoices } from './BankPicker';
import { useTrackingDiagnostics } from './TrackingScreens';

const KINDS: {
  kind: CaptureSourceKind;
  icon: IconName;
  label: string;
  tone: 'teal' | 'violet' | 'info';
}[] = [
  { kind: 'sms', icon: 'chat', label: 'cov.src.sms', tone: 'teal' },
  { kind: 'payments', icon: 'wallet', label: 'cov.src.payments', tone: 'violet' },
  { kind: 'email', icon: 'mail', label: 'cov.src.email', tone: 'info' },
];

/** The phone's per-source state; re-read on focus and when the user comes back from system settings. */
export function useCaptureSourceStatus() {
  const focused = useIsFocused();
  const [status, setStatus] = useState<CaptureSourcesStatus | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () =>
      captureSources.status().then(s => {
        if (alive) {
          setStatus(s);
        }
      });
    if (focused) {
      load();
    }
    const sub = AppState.addEventListener('change', s => s === 'active' && load());
    return () => {
      alive = false;
      sub.remove();
    };
  }, [focused, tick]);
  return { status, reload: useCallback(() => setTick(x => x + 1), []) };
}

export function CoverageDashboard() {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const supported = captureSources.isSupported();
  const { status, reload } = useCaptureSourceStatus();
  const { diag } = useTrackingDiagnostics();
  const cov = useQuery(api => api.getTrackingCoverage(), []);
  const banks = useBankChoices();
  const chosen = banks.set.banks.filter(b => banks.selected.includes(b.id));
  const when = (iso: string | null | undefined) =>
    iso ? relTime(t, iso) : t('cov.none');
  const money = (p: number | null | undefined) =>
    p == null ? t('cov.none') : formatPaise(p, { decimals: 'auto' });

  const toggle = async (kind: CaptureSourceKind, on: boolean) => {
    await captureSources.setEnabled(kind, on).catch(() => undefined);
    reload();
  };
  const allow = async (kind: CaptureSourceKind) => {
    await captureSources.openPermissionSettings(kind).catch(() => undefined);
    reload();
  };

  return (
    <View testID="coverage">
      <Section title={t('cov.dash')}>
        {KINDS.map(({ kind, icon, label, tone }) => {
          const s = status?.[kind];
          const on = !!s && s.permitted && s.enabled;
          return (
            <Row
              key={kind}
              compact
              glyph={icon}
              tone={tone}
              title={t(label as 'cov.src.sms')}
              value={
                !supported ? undefined : s && !s.permitted ? t('cov.needsAllow') : undefined
              }
              right={
                !supported ? undefined : s && !s.permitted ? (
                  <TextButton
                    label={t('cov.turnOn')}
                    onPress={() => allow(kind)}
                    testID={`cov-allow-${kind}`}
                  />
                ) : (
                  <Switch
                    value={on}
                    onValueChange={v => toggle(kind, v)}
                    accessibilityLabel={t(label as 'cov.src.sms')}
                    trackColor={{ false: colors.borderStrong, true: colors.accent }}
                    thumbColor={on ? colors.onAccent : colors.surface}
                    testID={`cov-switch-${kind}`}
                  />
                )
              }
              testID={`cov-${kind}`}
            />
          );
        })}
        <Row
          compact
          icon="mail"
          tone="info"
          title={t('cap6.email.title')}
          onPress={() => nav.push('EmailTracking')}
          testID="cov-email-setup"
        />
        <Row
          compact
          title={t('cov.lastPayment')}
          value={when(cov.data?.last_capture_at)}
          testID="cov-last-capture"
        />
        <Row
          compact
          title={t('cov.lastSync')}
          value={when(diag?.lastInboxReadAt)}
          testID="cov-last-sync"
        />
      </Section>

      <Section title={t('cov.banks')}>
        <Row
          compact
          glyph="bank"
          tone="slate"
          title={t('cov.banks')}
          value={chosen.length ? t('cov.banksN', { n: chosen.length }) : t('cov.banksNone')}
          onPress={() => nav.push('Banks')}
          testID="cov-banks"
        />
        {chosen.slice(0, 6).map(b => (
          <View key={b.id} style={styles.bank} testID={`cov-bank-${b.id}`}>
            <Avatar name={b.short_names[0] ?? b.name} size={36} />
            <View style={styles.bankMid}>
              <Text style={styles.bankName}>{b.name}</Text>
              <LimitLines bank={b} />
            </View>
          </View>
        ))}
      </Section>
      <Text style={styles.note}>{t('cov.small')}</Text>

      <Section title={t('cov.limits')}>
        <Row
          compact
          title={t('cov.smallIn')}
          value={money(cov.data?.min_in_paise)}
          testID="cov-min-in"
        />
        <Row
          compact
          title={t('cov.smallOut')}
          value={money(cov.data?.min_out_paise)}
          testID="cov-min-out"
        />
      </Section>
      <Text style={styles.note}>{t('cov.smallNote')}</Text>
      <Text style={styles.note} testID="cov-honest">
        {t('cov.honest')}
      </Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    bank: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    bankMid: { flex: 1, marginLeft: spacing.md },
    bankName: { ...type.bodyStrong, color: c.text },
    note: { ...type.caption, color: c.textMuted, marginBottom: spacing.md },
  });
