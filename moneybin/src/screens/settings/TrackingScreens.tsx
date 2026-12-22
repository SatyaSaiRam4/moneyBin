/**
 * Phase 1A — "Is tracking working?" (capture diagnostics with fix-it buttons) and
 * "My bank accounts" (accounts found from bank SMS), plus the Home card that asks once
 * about a newly found account. Plain words, big labelled buttons (DESIGN_SIMPLE.md).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import type { Account, Direction, UnsureEvent } from '../../api/types';
import {
  BottomSheet,
  Card,
  EmptyState,
  PrimaryButton,
  QueryView,
  Row,
  Screen,
  Section,
  SwitchRow,
  TextButton,
  TextField,
} from '../../components';
import { relTime } from '../../i18n/format';
import {
  notificationCapture,
  type TrackingDiagnostics,
} from '../../native/notificationCapture';
import { useIsFocused } from '../../navigation/focus';
import { useNav } from '../../navigation/NavContext';
import { smsInbox } from '../../native/smsInbox';
import {
  kickCaptureSync,
  syncCapturedEvents,
} from '../../services/captureSync';
import { HistoryImportRow } from './HistoryImport';
import { TrackingForSection, WaitingLine } from './TrackingOwnerSheet';
import { useData } from '../../state/DataContext';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import { formatPaise, MASK } from '../../utils/money';

// ---------------- helpers ----------------

/** Friendly names for common SMS apps (package -> name). */
export const SMS_APP_NAMES: Record<string, string> = {
  'com.google.android.apps.messaging': 'Google Messages',
  'com.samsung.android.messaging': 'Samsung Messages',
  'com.android.messaging': 'Messaging',
  'com.motorola.messaging': 'Motorola Messages',
  'com.oneplus.mms': 'OnePlus Messages',
  'com.android.mms': 'Messages',
  'com.miui.mms': 'Xiaomi Messages',
  'com.truecaller': 'Truecaller',
};

export const smsAppName = (pkg: string | null): string | null =>
  pkg ? SMS_APP_NAMES[pkg] ?? pkg : null;

/** "••8266" from the account's suffix (or the last 4 digits of masked_number). */
export function maskedTail(a: Account): string {
  const digits =
    a.masked_suffix ?? (a.masked_number ?? '').replace(/\D/g, '').slice(-4);
  return digits ? `••${digits}` : '';
}

export const bankTitle = (a: Account): string =>
  a.nickname?.trim() || a.bank_name || a.label;

/** Reported balance with paise, masked in privacy mode. */
function useBalanceText() {
  const { prefs } = usePrefs();
  return (p: number) =>
    prefs.privacyMode ? MASK : formatPaise(p, { decimals: 'auto' });
}

type LineState = 'ok' | 'fix' | 'unknown';

/** Reads the native diagnostics on focus and whenever the app comes back to the front. */
export function useTrackingDiagnostics(): {
  diag: TrackingDiagnostics | null;
  loading: boolean;
  reload: () => void;
} {
  const focused = useIsFocused();
  const [diag, setDiag] = useState<TrackingDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const d = await notificationCapture.getDiagnostics().catch(() => null);
      if (alive) {
        setDiag(d);
        setLoading(false);
      }
    };
    if (focused) {
      load();
    }
    const sub = AppState.addEventListener(
      'change',
      s => s === 'active' && load(),
    );
    return () => {
      alive = false;
      sub.remove();
    };
  }, [focused, tick]);
  const reload = useCallback(() => setTick(x => x + 1), []);
  return { diag, loading, reload };
}

// ---------------- Troubleshooting (compact table) ----------------

/** The troubleshooting table (no screen frame): label ↔ value rows, fix buttons only when needed. */
export function TrackingDetails() {
  const { t } = usePrefs();
  const { api } = useSession();
  const { show } = useToast();
  const nav = useNav();
  const { colors } = useTheme();
  const supported = notificationCapture.isSupported();
  const demo = api?.mode === 'demo';
  const { diag, reload } = useTrackingDiagnostics();
  const [syncing, setSyncing] = useState(false);
  // Android 15+ hides bank SMS notifications that mention "OTP" from notification readers, so bank
  // SMS are also received directly (RECEIVE_SMS). Only bank / commercial senders are ever read.
  const [smsPerm, setSmsPerm] = useState<LineState>('unknown');
  const checkSmsPerm = useCallback(() => {
    if (Platform.OS !== 'android') {
      return;
    }
    smsInbox
      .hasPermissions()
      .then(ok => setSmsPerm(ok ? 'ok' : 'fix'))
      .catch(() => setSmsPerm('unknown'));
  }, []);
  useEffect(() => {
    checkSmsPerm();
    // re-check when the user comes back from the phone's settings
    const sub = AppState.addEventListener('change', st => {
      if (st === 'active') {
        checkSmsPerm();
      }
    });
    return () => sub.remove();
  }, [checkSmsPerm]);
  const askSmsPerm = async () => {
    try {
      // "receive" + "read" together: one system dialog
      const r = await smsInbox.requestPermissions();
      if (r === 'never') {
        notificationCapture.openAppDetails().catch(() => undefined);
      } else if (r === 'ok') {
        kickCaptureSync(); // recording starts / continues, then upload (no history back-fill)
      }
    } catch {
      // ignore: the row keeps showing "Off"
    }
    checkSmsPerm();
  };
  const { invalidate } = useData();

  const when = (iso: string | null | undefined) =>
    iso ? relTime(t, iso) : t('v4.never');

  const restart = async () => {
    const ok = await notificationCapture.requestRebind();
    show({
      message: ok ? t('track.restartDone') : t('track.restartFailed'),
      tone: ok ? 'default' : 'error',
    });
    setTimeout(reload, 1500);
  };

  const syncNow = async () => {
    if (!api) {
      return;
    }
    setSyncing(true);
    try {
      const r = await syncCapturedEvents(api);
      if (!r || r.sent === 0) {
        show({ message: t('track.syncNothing') });
      } else {
        show({
          message: t('track.syncDone', { n: r.accepted + r.duplicates }),
        });
        // let every screen reload with the new payments
        invalidate();
      }
      if (r && r.kept > 0) {
        show({ message: t('track.syncKept', { n: r.kept }), tone: 'error' });
      }
    } finally {
      setSyncing(false);
      reload();
    }
  };

  const onOff = (v: boolean | null | undefined) =>
    v == null ? '—' : v ? t('setup.isOn') : t('v4.off');
  const smsApp = smsAppName(diag?.defaultSmsPackage ?? null);
  const lastApp = [diag?.lastSeen.upi_app, diag?.lastSeen.bank_app]
    .filter((x): x is string => !!x)
    .sort()
    .pop();
  const skipped = diag
    ? diag.counts.ignored_personal +
      diag.counts.ignored_otp +
      diag.counts.not_understood
    : 0;

  return (
    <>
      {demo ? (
        <Text style={[styles.caption, { color: colors.textMuted }]}>
          {t('track.demo')}
        </Text>
      ) : null}
      {!supported ? (
        <Text style={[styles.caption, { color: colors.textMuted }]}>
          {t('track.notAndroid')}
        </Text>
      ) : (
        <>
          <WaitingLine />
          <Section>
            <Row
              compact
              title={t('v4.access')}
              value={onOff(diag?.notificationAccess)}
              right={
                diag?.notificationAccess === false ? (
                  <TextButton
                    label={t('v4.allow')}
                    onPress={() =>
                      notificationCapture
                        .openPermissionSettings()
                        .catch(() => undefined)
                    }
                    testID="track-open-access"
                  />
                ) : undefined
              }
              testID="track-access"
            />
            <Row
              compact
              title={t('v4.smsPerm')}
              value={onOff(smsPerm === 'unknown' ? null : smsPerm === 'ok')}
              right={
                smsPerm === 'fix' ? (
                  <TextButton
                    label={t('v4.allow')}
                    onPress={askSmsPerm}
                    testID="track-sms-perm-btn"
                  />
                ) : undefined
              }
              testID="track-sms-perm"
            />
            <Row
              compact
              title={t('v4.background')}
              value={onOff(diag?.batteryOptimizationExempt)}
              right={
                diag?.batteryOptimizationExempt === false ? (
                  <TextButton
                    label={t('v4.allow')}
                    onPress={() =>
                      notificationCapture
                        .openBatterySettings()
                        .catch(() => undefined)
                    }
                    testID="track-battery-btn"
                  />
                ) : undefined
              }
              testID="track-battery"
            />
            <Row
              compact
              title={t('v4.reader')}
              value={onOff(diag?.listenerConnected)}
              right={
                <TextButton
                  label={t('v4.restart')}
                  onPress={restart}
                  testID="track-restart"
                />
              }
              testID="track-listener"
            />
            <Row
              compact
              title={t('v4.lastRead')}
              value={when(diag?.lastInboxReadAt)}
              testID="track-last-inbox"
            />
            <Row
              compact
              title={t('v4.lastSms')}
              value={when(diag?.lastSeen.sms)}
              testID="track-last-sms"
            />
            {lastApp ? (
              <Row compact title={t('v4.lastApp')} value={when(lastApp)} />
            ) : null}
            <Row
              compact
              title={t('v4.lastPayment')}
              value={when(diag?.lastCaptureAt)}
              testID="track-last-capture"
            />
            <Row
              compact
              title={t('v4.waiting')}
              value={String(diag?.queued ?? 0)}
              testID="track-pending"
            />
            <Row compact title={t('v4.skipped')} value={String(skipped)} />
            <Row
              compact
              title={t('v4.smsApp')}
              value={smsApp ?? '—'}
              testID="track-sms-app"
            />
          </Section>

          <PrimaryButton
            variant="soft"
            label={t('v4.sendNow')}
            loading={syncing}
            onPress={syncNow}
            style={styles.mtL}
            testID="track-sync"
          />
          <View style={styles.actions}>
            <TextButton
              label={t('v4.checkAgain')}
              onPress={reload}
              testID="track-refresh"
            />
            <TextButton
              label={t('v4.phoneSettings')}
              onPress={() =>
                notificationCapture.openAppDetails().catch(() => undefined)
              }
              testID="track-app-settings"
            />
            <TextButton
              label={t('bank.title')}
              onPress={() => nav.push('BankAccounts')}
              testID="track-bank-accounts"
            />
          </View>
        </>
      )}

      <UnsureSection />
    </>
  );
}

export function TrackingCheckScreen() {
  const { t } = usePrefs();
  return (
    <Screen back title={t('v4.troubleshooting')}>
      <TrackingDetails />
    </Screen>
  );
}

/** "Messages we could not fully read": money came in / went out / ignore (hidden when none). */
function UnsureSection() {
  const { t } = usePrefs();
  const mutate = useMutate();
  const money = useBalanceText();
  const list = useQuery(a => a.listUnsureEvents(), []);
  const [busy, setBusy] = useState<string | null>(null);

  const answer = async (ev: UnsureEvent, d: Direction | 'ignore') => {
    setBusy(ev.id);
    try {
      if (d === 'ignore') {
        await mutate(a => a.ignoreUnsureEvent(ev.id), {
          success: t('track.unsureIgnored'),
        });
      } else {
        await mutate(a => a.resolveUnsureEvent(ev.id, d), {
          success: t('track.unsureSaved'),
        });
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <QueryView query={list}>
      {items =>
        items.length === 0 ? null : (
          <Section title={t('track.unsureTitle')}>
            {items.map(ev => {
              const bank =
                [
                  ev.bank_name,
                  ev.account_suffix ? `••${ev.account_suffix}` : null,
                ]
                  .filter(Boolean)
                  .join(' ') || t('track.someBank');
              const whenText = formatDateTime(ev.occurred_at);
              return (
                <View key={ev.id} style={styles.unsure}>
                  <Text
                    style={styles.unsureLine}
                    accessibilityLabel={t('track.unsureA11y', {
                      amount: money(ev.amount_paise),
                      bank,
                      when: whenText,
                    })}
                  >
                    {t('track.unsureLine', {
                      amount: money(ev.amount_paise),
                      bank,
                      when: whenText,
                    })}
                  </Text>
                  <View style={styles.btnRow}>
                    <PrimaryButton
                      variant="soft"
                      label={t('track.unsureIn')}
                      disabled={busy === ev.id}
                      onPress={() => answer(ev, 'in')}
                      style={styles.half}
                      testID={`unsure-in-${ev.id}`}
                    />
                    <PrimaryButton
                      variant="soft"
                      label={t('track.unsureOut')}
                      disabled={busy === ev.id}
                      onPress={() => answer(ev, 'out')}
                      style={styles.half}
                      testID={`unsure-out-${ev.id}`}
                    />
                  </View>
                  <TextButton
                    label={t('track.unsureIgnore')}
                    disabled={busy === ev.id}
                    onPress={() => answer(ev, 'ignore')}
                    style={styles.ignore}
                    testID={`unsure-ignore-${ev.id}`}
                  />
                </View>
              );
            })}
          </Section>
        )
      }
    </QueryView>
  );
}

// ---------------- found account: ask once ----------------

function DecisionButtons({ account }: { account: Account; compact?: boolean }) {
  const { t } = usePrefs();
  const mutate = useMutate();
  const [busy, setBusy] = useState(false);
  const decide = async (d: 'confirm' | 'reject' | 'later') => {
    setBusy(true);
    try {
      await mutate(a => a.decideAccount(account.id, d), {
        success:
          d === 'confirm'
            ? t('bank.added')
            : d === 'reject'
            ? t('bank.rejected')
            : t('bank.laterDone'),
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.mtSm}>
      <PrimaryButton
        label={t('bank.add')}
        disabled={busy}
        onPress={() => decide('confirm')}
        testID={`bank-add-${account.id}`}
      />
      <View style={styles.btnRow}>
        <TextButton
          label={t('bank.notMine')}
          disabled={busy}
          onPress={() => decide('reject')}
          testID={`bank-reject-${account.id}`}
        />
        {account.prompt_state !== 'later' ? (
          <TextButton
            label={t('bank.later')}
            disabled={busy}
            onPress={() => decide('later')}
            testID={`bank-later-${account.id}`}
          />
        ) : null}
      </View>
    </View>
  );
}

function FoundAccountCard({ account }: { account: Account }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  return (
    <View testID="bank-found-card">
      <Card style={styles.line}>
        <Text style={[type.heading, { color: colors.text }]}>
          {t('bank.found')}
        </Text>
        <Text style={[type.body, styles.mtXs, { color: colors.textMuted }]}>
          {`${account.bank_name ?? account.label} ${maskedTail(
            account,
          )}`.trim()}
        </Text>
        <DecisionButtons account={account} />
      </Card>
    </View>
  );
}

/** Home: asks once about a newly found bank account (hidden when there is none). */
export function DetectedAccountsCard() {
  const found = useQuery(a => a.listDetectedAccounts(), []);
  const first = found.data?.[0];
  return first ? <FoundAccountCard account={first} /> : null;
}

// ---------------- "Bank accounts" ----------------

export function BankAccountsScreen() {
  const { t } = usePrefs();
  const nav = useNav();
  const money = useBalanceText();
  const accounts = useQuery(a => a.listAccounts({ include_all: true }), []);
  const [renaming, setRenaming] = useState<Account | null>(null);
  const [open, setOpen] = useState<Account | null>(null);
  const mutate = useMutate();

  return (
    <Screen
      back
      title={t('set3.row.bank')}
      refreshing={accounts.refreshing}
      onRefresh={accounts.refetch}
    >
      <TrackingForSection />
      <WaitingLine />
      <QueryView query={accounts}>
        {all => {
          const banks = all.filter(a => a.type === 'bank' || !!a.bank_code);
          const pending = banks.filter(a => a.confirmation_state === 'pending');
          const rejected = banks.filter(
            a => a.confirmation_state === 'rejected',
          );
          const mine = banks.filter(
            a => (a.confirmation_state ?? 'confirmed') === 'confirmed',
          );
          const openNow = open ? all.find(a => a.id === open.id) ?? open : null;
          const on = openNow ? openNow.tracking_enabled !== false : true;
          return (
            <>
              {banks.length === 0 ? (
                <EmptyState
                  icon="inbox"
                  title={t('bank.none')}
                  actionLabel={t('v4.troubleshooting')}
                  onAction={() => nav.push('TrackingCheck')}
                />
              ) : null}
              {pending.length ? (
                <Section title={t('bank.waiting')}>
                  {pending.map(a => (
                    <View key={a.id} style={styles.pad}>
                      <Text style={type.bodyStrong}>
                        {`${bankTitle(a)} ${maskedTail(a)}`.trim()}
                      </Text>
                      <DecisionButtons account={a} />
                    </View>
                  ))}
                </Section>
              ) : null}
              {mine.length ? (
                <Section title={t('bank.yours')}>
                  {mine.map(a => (
                    <Row
                      key={a.id}
                      glyph="bank"
          tone="slate"
                      title={`${bankTitle(a)} ${maskedTail(a)}`.trim()}
                      value={
                        a.reported_balance_paise != null
                          ? money(a.reported_balance_paise)
                          : undefined
                      }
                      onPress={() => setOpen(a)}
                      testID={`bank-card-${a.id}`}
                    />
                  ))}
                </Section>
              ) : null}
              {rejected.length ? (
                <Section title={t('v4.notMine')}>
                  {rejected.map(a => (
                    <Row
                      key={a.id}
                      compact
                      title={`${bankTitle(a)} ${maskedTail(a)}`.trim()}
                      right={<AddBackButton account={a} />}
                    />
                  ))}
                </Section>
              ) : null}
              <BottomSheet
                visible={!!openNow}
                onClose={() => setOpen(null)}
                title={openNow ? bankTitle(openNow) : undefined}
              >
                {openNow ? (
                  <Section>
                    <Row
                      compact
                      title={t('v4.lastPayment')}
                      value={
                        openNow.last_txn_at
                          ? formatDateTime(openNow.last_txn_at)
                          : '—'
                      }
                    />
                    <SwitchRow
                      title={t('bank.tracking')}
                      value={on}
                      onValueChange={v =>
                        mutate(
                          x =>
                            x.updateAccount(openNow.id, {
                              tracking_enabled: v,
                            }),
                          { success: t('bank.saved') },
                        )
                      }
                    />
                    <Row
                      glyph="edit"
          tone="info"
                      title={t('bank.rename')}
                      onPress={() => {
                        setOpen(null);
                        setRenaming(openNow);
                      }}
                      testID={`bank-rename-${openNow.id}`}
                    />
                  </Section>
                ) : null}
              </BottomSheet>
            </>
          );
        }}
      </QueryView>

      <Section title={t('set3.more')}>
        <HistoryImportRow />
        <Row
          compact
          title={t('v4.troubleshooting')}
          onPress={() => nav.push('TrackingCheck')}
          testID="bank-check-tracking"
        />
        <Row
          compact
          title={t('accounts.title')}
          onPress={() => nav.push('Accounts')}
        />
        <Row
          compact
          title={t('categories.title')}
          onPress={() => nav.push('Categories')}
        />
        <Row
          compact
          title={t('settings.importCsv')}
          onPress={() => nav.push('Import')}
        />
        <Row
          compact
          title={t('settings.reviewInbox')}
          onPress={() => nav.push('Review')}
        />
      </Section>
      <RenameSheet account={renaming} onClose={() => setRenaming(null)} />
    </Screen>
  );
}

function AddBackButton({ account }: { account: Account }) {
  const { t } = usePrefs();
  const mutate = useMutate();
  return (
    <TextButton
      label={t('v4.add')}
      onPress={() =>
        mutate(a => a.decideAccount(account.id, 'confirm'), {
          success: t('bank.added'),
        })
      }
      testID={`bank-addback-${account.id}`}
    />
  );
}

function RenameSheet({
  account,
  onClose,
}: {
  account: Account | null;
  onClose: () => void;
}) {
  const { t } = usePrefs();
  const mutate = useMutate();
  const [name, setName] = useState('');
  useEffect(() => {
    setName(account?.nickname ?? '');
  }, [account]);
  return (
    <BottomSheet
      visible={!!account}
      onClose={onClose}
      title={t('bank.renameTitle')}
    >
      <TextField
        label={t('bank.renameLabel')}
        value={name}
        onChangeText={setName}
        placeholder={t('bank.renamePlaceholder')}
        autoCapitalize="words"
        testID="bank-rename-field"
      />
      <PrimaryButton
        label={t('common.save')}
        onPress={async () => {
          if (!account) {
            return;
          }
          const r = await mutate(
            a => a.updateAccount(account.id, { nickname: name.trim() || null }),
            { success: t('bank.saved') },
          );
          if (r) {
            onClose();
          }
        }}
        testID="bank-rename-save"
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  line: { marginTop: spacing.md },
  caption: {
    ...type.caption,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  pad: { padding: spacing.lg },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  btnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  half: { flex: 1 },
  unsure: { padding: spacing.lg },
  unsureLine: { ...type.body, marginBottom: spacing.md },
  ignore: { alignSelf: 'center' },
  mtXs: { marginTop: spacing.xs },
  mtSm: { marginTop: spacing.md },
  mtL: { marginTop: spacing.xl },
});
