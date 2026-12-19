/**
 * Phase 1A — "Is tracking working?" (capture diagnostics with fix-it buttons) and
 * "My bank accounts" (accounts found from bank SMS), plus the Home card that asks once
 * about a newly found account. Plain words, big labelled buttons (DESIGN_SIMPLE.md).
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { Account, Direction, UnsureEvent } from '../../api/types';
import {
  InfoTip,
  Badge,
  BigActionButton,
  Button,
  Card,
  InfoNote,
  ListRow,
  MoreOptions,
  PlainEmptyState,
  QueryView,
  Screen,
  SectionHeader,
  Sheet,
  SwitchRow,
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
import { kickCaptureSync, syncCapturedEvents } from '../../services/captureSync';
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

function CheckLine({
  state,
  title,
  detail,
  children,
  testID,
}: {
  state: LineState;
  title: string;
  detail: string;
  children?: React.ReactNode;
  testID?: string;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const mark = state === 'ok' ? '✓' : state === 'fix' ? '!' : '?';
  const color =
    state === 'ok'
      ? colors.moneyIn
      : state === 'fix'
      ? colors.warning
      : colors.textMuted;
  const word =
    state === 'ok'
      ? t('track.ok')
      : state === 'fix'
      ? t('track.fix')
      : t('track.unknown');
  return (
    <View testID={testID}>
      <Card style={styles.line}>
        <View
          style={styles.lineHead}
          accessible
          accessibilityLabel={`${title}. ${word}. ${detail}`}
        >
          <Text style={[styles.mark, { color }]}>{mark}</Text>
          <View style={styles.flex}>
            <Text style={[type.bodyStrong, { color: colors.text }]}>
              {title}
            </Text>
            <Text style={[type.body, styles.mtXs, { color: colors.textMuted }]}>
              {detail}
            </Text>
          </View>
          <Badge
            label={word}
            tone={
              state === 'ok' ? 'in' : state === 'fix' ? 'warning' : 'neutral'
            }
          />
        </View>
        {children ? <View style={styles.mtSm}>{children}</View> : null}
      </Card>
    </View>
  );
}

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

// ---------------- "Is tracking working?" ----------------

/** The "Is tracking working?" checks (no screen frame): used as the Details part of Set up tracking. */
export function TrackingDetails() {
  const { t } = usePrefs();
  const { api } = useSession();
  const { show } = useToast();
  const { colors } = useTheme();
  const nav = useNav();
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
        await smsInbox.catchUp(); // read the last 3 months now, then upload
        kickCaptureSync();
      }
    } catch {
      // ignore: the line keeps showing "needs a fix"
    }
    checkSmsPerm();
  };
  const { invalidate } = useData();

  const when = (iso: string | null) => relTime(t, iso);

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

  const access: LineState =
    diag?.notificationAccess == null
      ? 'unknown'
      : diag.notificationAccess
      ? 'ok'
      : 'fix';
  const listener: LineState =
    diag?.listenerConnected == null
      ? 'unknown'
      : diag.listenerConnected
      ? 'ok'
      : 'fix';
  const battery: LineState =
    diag?.batteryOptimizationExempt == null
      ? 'unknown'
      : diag.batteryOptimizationExempt
      ? 'ok'
      : 'fix';
  const smsApp = smsAppName(diag?.defaultSmsPackage ?? null);
  // Bank SMS are received directly (any SMS app works), so naming the app is only a courtesy.
  const smsState: LineState = smsApp ? 'ok' : 'unknown';
  const lastApp = [diag?.lastSeen.upi_app, diag?.lastSeen.bank_app]
    .filter((x): x is string => !!x)
    .sort()
    .pop();

  return (
    <>
      {demo ? <InfoNote tone="gold" text={t('track.demo')} /> : null}
      {!supported ? (
        <InfoNote tone="warning" text={t('track.notAndroid')} />
      ) : (
        <>
          <BigActionButton
            glyph="📤"
            label={t('track.syncNow')}
            hint={t('track.syncNowHint')}
            loading={syncing}
            onPress={syncNow}
            testID="track-sync"
          />

          <CheckLine
            state={access}
            title={t('track.access')}
            detail={
              access === 'ok' ? t('track.accessOn') : t('track.accessOff')
            }
            testID="track-access"
          >
            {access !== 'ok' ? (
              <BigActionButton
                glyph="📩"
                label={t('track.accessBtn')}
                hint={t('track.accessBtnHint')}
                onPress={() =>
                  notificationCapture
                    .openPermissionSettings()
                    .catch(() => undefined)
                }
                testID="track-open-access"
              />
            ) : null}
          </CheckLine>

          <CheckLine
            state={smsPerm}
            title={t('track.smsPerm2')}
            detail={
              smsPerm === 'ok' ? t('track.smsPermOn2') : t('track.smsPermOff2')
            }
            testID="track-sms-perm"
          >
            {smsPerm !== 'ok' ? (
              <BigActionButton
                glyph="✉️"
                label={t('track.smsPermBtn')}
                hint={t('track.smsPermBtnHint')}
                onPress={askSmsPerm}
                testID="track-sms-perm-btn"
              />
            ) : null}
          </CheckLine>

          <CheckLine
            state={diag?.lastInboxReadAt ? 'ok' : 'unknown'}
            title={t('track.lastInbox')}
            detail={
              diag?.lastInboxReadAt
                ? t('track.lastInboxAt', {
                    when: when(diag.lastInboxReadAt),
                    n: diag.lastInboxFound ?? 0,
                  })
                : t('track.lastInboxNever')
            }
            testID="track-last-inbox"
          />

          <CheckLine
            state={diag?.queued ? 'fix' : diag?.queued === 0 ? 'ok' : 'unknown'}
            title={t('track.pending', { n: diag?.queued ?? 0 })}
            detail={
              diag?.queued ? t('track.pendingSome') : t('track.pendingNone')
            }
            testID="track-pending"
          />

          <CheckLine
            state={listener}
            title={t('track.listener')}
            detail={
              listener === 'ok'
                ? t('track.listenerOn', {
                    when: when(diag?.listenerConnectedAt ?? null),
                  })
                : t('track.listenerOff')
            }
            testID="track-listener"
          >
            <BigActionButton
              glyph="🔁"
              label={t('track.restart')}
              hint={t('track.restartHint')}
              variant={listener === 'fix' ? 'primary' : 'secondary'}
              onPress={restart}
              testID="track-restart"
            />
          </CheckLine>

          <CheckLine
            state={diag?.lastSeen.sms ? 'ok' : 'unknown'}
            title={t('track.lastSms')}
            detail={
              diag?.lastSeen.sms
                ? t('track.lastSmsAt', { when: when(diag.lastSeen.sms) })
                : t('track.lastSmsNever')
            }
            testID="track-last-sms"
          />
          {lastApp ? (
            <CheckLine
              state="ok"
              title={t('track.lastApp')}
              detail={t('track.lastSmsAt', { when: when(lastApp) })}
            />
          ) : null}

          <CheckLine
            state={diag?.lastCaptureAt ? 'ok' : 'unknown'}
            title={t('track.lastCapture')}
            detail={[
              diag?.lastCaptureAt
                ? t('track.lastCaptureAt', { when: when(diag.lastCaptureAt) })
                : t('track.lastCaptureNever'),
              diag?.queued ? t('track.waiting', { n: diag.queued }) : null,
              diag &&
              diag.counts.ignored_personal +
                diag.counts.ignored_otp +
                diag.counts.not_understood >
                0
                ? t('track.counts', {
                    personal: diag.counts.ignored_personal,
                    otp: diag.counts.ignored_otp,
                    unknown: diag.counts.not_understood,
                  })
                : null,
            ]
              .filter(Boolean)
              .join(' ')}
            testID="track-last-capture"
          />

          <CheckLine
            state={battery}
            title={t('track.battery')}
            detail={
              battery === 'ok'
                ? t('track.batteryOn')
                : `${t('track.batteryOff')} ${t('track.batteryWhy')}`
            }
            testID="track-battery"
          >
            {battery !== 'ok' ? (
              <BigActionButton
                glyph="🔋"
                label={t('track.batteryBtn')}
                hint={t('track.batteryBtnHint')}
                variant="secondary"
                onPress={() =>
                  notificationCapture
                    .openBatterySettings()
                    .catch(() => undefined)
                }
                testID="track-battery-btn"
              />
            ) : null}
          </CheckLine>

          <CheckLine
            state={smsState}
            title={t('track.sms')}
            detail={
              smsApp
                ? `${t('track.smsIs', { app: smsApp })} ${t('track.smsSupported')}`
                : t('track.smsUnknown2')
            }
            testID="track-sms-app"
          />

          <Text style={[type.small, styles.mtL, { color: colors.textMuted }]}>
            {t('track.privacy')}
          </Text>

          <MoreOptions label={t('simple.moreOptions')} testID="track-more">
            <Button
              label={t('track.refresh')}
              variant="outline"
              onPress={reload}
              testID="track-refresh"
            />
            <Button
              label={t('track.appSettings')}
              variant="outline"
              onPress={() =>
                notificationCapture.openAppDetails().catch(() => undefined)
              }
              testID="track-app-settings"
            />
            <Button
              label={t('bank.title')}
              variant="outline"
              onPress={() => nav.push('BankAccounts')}
              testID="track-bank-accounts"
            />
          </MoreOptions>
        </>
      )}

      <UnsureSection />
    </>
  );
}

export function TrackingCheckScreen() {
  const { t } = usePrefs();
  return (
    <Screen
      back
      title={t('track.title')}
      subtitle={t('track.sub')}
      guide={{
        key: 'trackingCheck',
        steps: [
          { glyph: '👀', text: t('track.guide.1') },
          { glyph: '🔧', text: t('track.guide.2') },
          { glyph: '🔁', text: t('track.guide.3') },
        ],
      }}
    >
      <TrackingDetails />
    </Screen>
  );
}

/** "Messages we could not fully read": money came in / went out / ignore. */
function UnsureSection() {
  const { t } = usePrefs();
  const { colors } = useTheme();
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
    <>
      <SectionHeader title={t('track.unsureTitle')} />
      <QueryView query={list}>
        {items =>
          items.length === 0 ? (
            <Text
              style={[type.body, { color: colors.textMuted }]}
              testID="track-unsure-none"
            >
              {t('track.unsureNone')}
            </Text>
          ) : (
            <>
              <Text style={[type.body, { color: colors.textMuted }]}>
                {t('track.unsureSub')}
              </Text>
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
                  <Card key={ev.id} style={styles.line}>
                    <Text
                      style={[type.lead, { color: colors.text }]}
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
                    <BigActionButton
                      glyph="⬇️"
                      label={t('track.unsureIn')}
                      variant="secondary"
                      disabled={busy === ev.id}
                      onPress={() => answer(ev, 'in')}
                      style={styles.mtSm}
                      testID={`unsure-in-${ev.id}`}
                    />
                    <BigActionButton
                      glyph="⬆️"
                      label={t('track.unsureOut')}
                      variant="secondary"
                      disabled={busy === ev.id}
                      onPress={() => answer(ev, 'out')}
                      style={styles.mtSm}
                      testID={`unsure-out-${ev.id}`}
                    />
                    <Button
                      label={t('track.unsureIgnore')}
                      variant="ghost"
                      disabled={busy === ev.id}
                      onPress={() => answer(ev, 'ignore')}
                      testID={`unsure-ignore-${ev.id}`}
                    />
                  </Card>
                );
              })}
            </>
          )
        }
      </QueryView>
    </>
  );
}

// ---------------- found account: ask once ----------------

function DecisionButtons({
  account,
  compact,
}: {
  account: Account;
  compact?: boolean;
}) {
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
      <BigActionButton
        glyph="✅"
        label={t('bank.add')}
        hint={t('bank.addHint')}
        disabled={busy}
        onPress={() => decide('confirm')}
        testID={`bank-add-${account.id}`}
      />
      <BigActionButton
        glyph="🚫"
        label={t('bank.notMine')}
        hint={compact ? undefined : t('bank.notMineHint')}
        variant="secondary"
        disabled={busy}
        onPress={() => decide('reject')}
        style={styles.mtSm}
        testID={`bank-reject-${account.id}`}
      />
      {account.prompt_state !== 'later' ? (
        <Button
          label={t('bank.later')}
          variant="ghost"
          disabled={busy}
          onPress={() => decide('later')}
          testID={`bank-later-${account.id}`}
        />
      ) : null}
    </View>
  );
}

function FoundAccountCard({ account }: { account: Account }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  return (
    <View testID="bank-found-card">
      <Card variant="gold" style={styles.line}>
        <Text style={[type.heading, { color: colors.text }]}>
          {t('bank.found')}
        </Text>
        <Text style={[type.lead, styles.mtXs, { color: colors.text }]}>
          {t('bank.foundBody', {
            bank: account.bank_name ?? account.label,
            masked: maskedTail(account),
          })}
        </Text>
        <DecisionButtons account={account} compact />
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

// ---------------- "My bank accounts" ----------------

export function BankAccountsScreen() {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const nav = useNav();
  const accounts = useQuery(a => a.listAccounts({ include_all: true }), []);
  const [renaming, setRenaming] = useState<Account | null>(null);

  return (
    <Screen
      back
      title={t('bank.title')}
      subtitle={t('bank.sub')}
      guide={{
        key: 'bankAccounts',
        steps: [
          { glyph: '🏦', text: t('bank.guide.1') },
          { glyph: '✅', text: t('bank.guide.2') },
          { glyph: '✏️', text: t('bank.guide.3') },
        ],
      }}
      refreshing={accounts.refreshing}
      onRefresh={accounts.refetch}
    >
      <BigActionButton
        glyph="🩺"
        label={t('bank.checkTracking')}
        variant="secondary"
        onPress={() => nav.push('TrackingCheck')}
        testID="bank-check-tracking"
      />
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
          if (banks.length === 0) {
            return (
              <PlainEmptyState
                glyph="🏦"
                title={t('bank.none')}
                body={t('bank.noneBody')}
                actionLabel={t('bank.checkTracking')}
                actionGlyph="🩺"
                onAction={() => nav.push('TrackingCheck')}
                testID="bank-empty"
              />
            );
          }
          return (
            <>
              {pending.length ? (
                <>
                  <SectionHeader title={t('bank.waiting')} />
                  {pending.map(a => (
                    <Card key={a.id} style={styles.line}>
                      <AccountFacts account={a} />
                      <DecisionButtons account={a} />
                    </Card>
                  ))}
                </>
              ) : null}
              {mine.length ? (
                <>
                  <SectionHeader title={t('bank.yours')} />
                  {mine.map(a => (
                    <MyAccountCard
                      key={a.id}
                      account={a}
                      onRename={() => setRenaming(a)}
                    />
                  ))}
                </>
              ) : null}
              {rejected.length ? (
                <MoreOptions
                  label={t('bank.notYours', { n: rejected.length })}
                  testID="bank-rejected-more"
                >
                  {rejected.map(a => (
                    <Card key={a.id} style={styles.line}>
                      <AccountFacts account={a} />
                      <AddBackButton account={a} />
                    </Card>
                  ))}
                </MoreOptions>
              ) : null}
              <View style={styles.noteRow}>
                <Text
                  style={[type.small, styles.noteText, { color: colors.textMuted }]}
                >
                  {t('bank.balanceNote')}
                </Text>
                <InfoTip tipKeys={['tip.bankBalance']} about={t('bank.balanceNote')} />
              </View>
            </>
          );
        }}
      </QueryView>

      {/* Everything money-related that used to sit in Settings */}
      <MoreOptions label={t('set3.bank.more')} testID="bank-more">
        <Card padded={false} style={styles.moreCard}>
          <ListRow
            title={t('accounts.title')}
            subtitle={t('settings.accountsSub')}
            chevron
            onPress={() => nav.push('Accounts')}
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
      </MoreOptions>
      <RenameSheet account={renaming} onClose={() => setRenaming(null)} />
    </Screen>
  );
}

function AccountFacts({ account }: { account: Account }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const money = useBalanceText();
  const a = account;
  const tail = maskedTail(a);
  return (
    <View
      accessible
      accessibilityLabel={t('bank.rowA11y', {
        bank: bankTitle(a),
        suffix: (a.masked_suffix ?? tail).replace(/•/g, ''),
      })}
    >
      <Text style={[type.heading, { color: colors.text }]} numberOfLines={2}>
        {`${bankTitle(a)} ${tail}`.trim()}
      </Text>
      {a.nickname && a.bank_name ? (
        <Text style={[type.body, { color: colors.textMuted }]}>
          {a.bank_name}
        </Text>
      ) : null}
      <Text style={[type.body, styles.mtXs, { color: colors.textMuted }]}>
        {a.last_txn_at
          ? t('bank.lastTxn', { when: formatDateTime(a.last_txn_at) })
          : t('bank.lastTxnNone')}
      </Text>
      {a.reported_balance_paise !== null &&
      a.reported_balance_paise !== undefined ? (
        <Text style={[type.body, styles.mtXs, { color: colors.text }]}>
          {t('bank.balance', { amount: money(a.reported_balance_paise) })}{' '}
          <Text style={{ color: colors.textMuted }}>
            {a.reported_balance_at
              ? t('bank.balanceAsOf', {
                  when: formatDateTime(a.reported_balance_at),
                })
              : ''}
          </Text>
        </Text>
      ) : (
        <Text style={[type.body, styles.mtXs, { color: colors.textMuted }]}>
          {t('bank.balanceNone')}
        </Text>
      )}
      {a.source_device ? (
        <Text style={[type.caption, styles.mtXs, { color: colors.textMuted }]}>
          {t('bank.device', { device: a.source_device })}
        </Text>
      ) : null}
    </View>
  );
}

function MyAccountCard({
  account,
  onRename,
}: {
  account: Account;
  onRename: () => void;
}) {
  const { t } = usePrefs();
  const mutate = useMutate();
  const on = account.tracking_enabled !== false;
  return (
    <View testID={`bank-card-${account.id}`}>
      <Card style={styles.line}>
        <AccountFacts account={account} />
        <SwitchRow
          title={t('bank.tracking')}
          subtitle={on ? t('bank.trackingOn') : t('bank.trackingOff')}
          value={on}
          onValueChange={v =>
            mutate(a => a.updateAccount(account.id, { tracking_enabled: v }), {
              success: t('bank.saved'),
            })
          }
        />
        <Button
          label={`✏️ ${t('bank.rename')}`}
          variant="outline"
          onPress={onRename}
          testID={`bank-rename-${account.id}`}
        />
      </Card>
    </View>
  );
}

function AddBackButton({ account }: { account: Account }) {
  const { t } = usePrefs();
  const mutate = useMutate();
  return (
    <Button
      label={t('bank.addBack')}
      variant="outline"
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
    <Sheet visible={!!account} onClose={onClose} title={t('bank.renameTitle')}>
      <TextField
        label={t('bank.renameLabel')}
        value={name}
        onChangeText={setName}
        placeholder={t('bank.renamePlaceholder')}
        autoCapitalize="words"
        testID="bank-rename-field"
      />
      <Button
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
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { marginTop: spacing.md },
  noteRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.lg },
  noteText: { flex: 1 },
  moreCard: { paddingHorizontal: spacing.lg, marginTop: spacing.sm },
  lineHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  mark: { fontSize: 22, fontWeight: '700', minWidth: 24 },
  flex: { flex: 1 },
  mtXs: { marginTop: spacing.xs },
  mtSm: { marginTop: spacing.sm },
  mtL: { marginTop: spacing.xl },
});
