import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import type {
  Account,
  AccountType,
  ConsentScope,
  SupportType,
} from '../../api/types';
import {
  AmountText,
  Badge,
  Button,
  Card,
  EmptyState,
  InfoNote,
  ListRow,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  SwitchRow,
  TextField,
} from '../../components';
import { APP_VERSION, API_BASE_URL } from '../../config';
import { localNotify } from '../../native/localNotify';
import { notificationCapture } from '../../native/notificationCapture';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import type { StringKey } from '../../i18n';
import { relTime } from '../../i18n/format';
import { formatDateTime } from '../../utils/date';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { useCaptureStatus } from '../shared/hooks';
import { ConfirmSheet } from '../shared/Pickers';

// ---------------- Accounts ----------------

const ACCOUNT_TYPES: { value: AccountType; label: StringKey }[] = [
  { value: 'bank', label: 'accounts.type.bank' },
  { value: 'wallet', label: 'accounts.type.wallet' },
  { value: 'cash', label: 'accounts.type.cash' },
  { value: 'credit_card', label: 'accounts.type.card' },
];

export function AccountsScreen() {
  const nav = useNav();
  const { t } = usePrefs();
  const accounts = useQuery(api => api.listAccounts(), []);
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  return (
    <Screen
      back
      title={t('accounts.title')}
      eyebrow={t('accounts.eyebrow')}
      refreshing={accounts.refreshing}
      onRefresh={accounts.refetch}
      right={
        <Button
          label={t('common.add')}
          size="sm"
          variant="outline"
          icon="plus"
          onPress={() => setEditing('new')}
        />
      }
    >
      <QueryView query={accounts}>
        {list =>
          list.length === 0 ? (
            <EmptyState
              title={t('accounts.none')}
              body={t('accounts.noneBody')}
              actionLabel={t('accounts.add')}
              onAction={() => setEditing('new')}
            />
          ) : (
            <Card padded={false} style={styles.listCard}>
              {list.map((a, i) => (
                <ListRow
                  key={a.id}
                  title={a.label}
                  subtitle={[
                    (() => {
                      const at = ACCOUNT_TYPES.find(x => x.value === a.type);
                      return at ? t(at.label) : null;
                    })(),
                    a.masked_number,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  right={
                    <AmountText
                      paise={a.opening_balance_paise}
                      size="sm"
                      muted
                    />
                  }
                  chevron
                  onPress={() => nav.push('AccountDetail', { id: a.id })}
                  onLongPress={() => setEditing(a)}
                  accessibilityLabel={`${a.label}. Open balance history. Long press to edit.`}
                  divider={i < list.length - 1}
                />
              ))}
            </Card>
          )
        }
      </QueryView>
      <AccountSheet item={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

export function AccountSheet({
  item,
  onClose,
}: {
  item: Account | 'new' | null;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const { t } = usePrefs();
  const existing = item && item !== 'new' ? item : null;
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<AccountType>('bank');
  const [masked, setMasked] = useState('');
  const [opening, setOpening] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [lastItem, setLastItem] = useState<typeof item>(null);
  if (item !== lastItem) {
    setLastItem(item);
    setLabel(existing?.label ?? '');
    setKind(existing?.type ?? 'bank');
    setMasked(existing?.masked_number ?? '');
    setOpening(existing ? paiseToInput(existing.opening_balance_paise) : '');
  }
  const ob = opening.trim() ? parseRupeesToPaise(opening) : 0;
  return (
    <Sheet
      visible={!!item}
      onClose={onClose}
      title={existing ? t('accounts.edit') : t('accounts.add')}
    >
      <SegmentedControl
        options={ACCOUNT_TYPES.map(o => ({
          value: o.value,
          label: t(o.label),
        }))}
        value={kind}
        onChange={setKind}
      />
      <TextField
        label={t('accounts.name')}
        value={label}
        onChangeText={setLabel}
        placeholder={t('accounts.namePh')}
        style={styles.mtL}
      />
      <TextField
        label={t('accounts.last4')}
        value={masked}
        onChangeText={setMasked}
        placeholder="XX1234"
        maxLength={8}
        hint={t('accounts.last4Hint')}
      />
      <TextField
        label={t('accounts.opening')}
        value={opening}
        onChangeText={setOpening}
        keyboardType="decimal-pad"
        prefix="₹"
        error={ob === null ? t('accounts.invalidAmount') : null}
      />
      <Button
        label={existing ? t('common.save') : t('accounts.add')}
        disabled={!label.trim() || ob === null}
        onPress={async () => {
          const body = {
            type: kind,
            label: label.trim(),
            masked_number: masked.trim() || null,
            opening_balance_paise: ob ?? 0,
          };
          const r = await mutate(
            api =>
              existing
                ? api.updateAccount(existing.id, body)
                : api.createAccount(body),
            { success: t('accounts.saved') },
          );
          if (r) {
            onClose();
          }
        }}
      />
      {existing ? (
        <Button
          label={t('accounts.delete')}
          variant="danger"
          style={styles.mtSm}
          onPress={() => setConfirmDel(true)}
        />
      ) : null}
      <ConfirmSheet
        visible={confirmDel}
        danger
        onClose={() => setConfirmDel(false)}
        title={t('accounts.deleteTitle')}
        body={t('accounts.deleteBody')}
        confirmLabel={t('common.delete')}
        onConfirm={async () => {
          setConfirmDel(false);
          await mutate(api => api.deleteAccount(existing!.id), {
            success: t('accounts.deleted'),
          });
          onClose();
        }}
      />
    </Sheet>
  );
}

// ---------------- Categories ----------------

export function CategoriesScreen() {
  const { t } = usePrefs();
  const cats = useQuery(api => api.listCategories(), []);
  const mutate = useMutate();
  const { colors } = useTheme();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  return (
    <Screen
      back
      title={t('categories.title')}
      refreshing={cats.refreshing}
      onRefresh={cats.refetch}
      right={
        <Button
          label={t('common.add')}
          size="sm"
          variant="outline"
          icon="plus"
          onPress={() => setAdding(true)}
        />
      }
    >
      <QueryView query={cats}>
        {list => (
          <Card padded={false} style={styles.listCard}>
            {list.map((c, i) => (
              <ListRow
                key={c.id}
                title={c.name}
                left={
                  <View
                    style={[
                      styles.swatch,
                      { backgroundColor: c.color ?? colors.textMuted },
                    ]}
                  />
                }
                right={
                  c.is_system ? (
                    <Badge label={t('categories.builtIn')} />
                  ) : (
                    <Badge label={t('categories.yours')} tone="gold" />
                  )
                }
                divider={i < list.length - 1}
              />
            ))}
          </Card>
        )}
      </QueryView>
      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        title={t('categories.new')}
      >
        <TextField
          label={t('accounts.name')}
          value={name}
          onChangeText={setName}
          placeholder={t('categories.namePh')}
          autoCapitalize="words"
        />
        <Button
          label={t('categories.add')}
          disabled={!name.trim()}
          onPress={async () => {
            const r = await mutate(
              api =>
                api.createCategory({ name: name.trim(), color: '#D4B483' }),
              { success: t('categories.added') },
            );
            if (r) {
              setName('');
              setAdding(false);
            }
          }}
        />
      </Sheet>
    </Screen>
  );
}

// ---------------- Notifications ----------------

export function NotificationSettingsScreen() {
  const { prefs, update, t } = usePrefs();
  const { session } = useSession();
  const capture = useCaptureStatus();
  const mutate = useMutate();
  const { show } = useToast();
  const { colors } = useTheme();
  const [qh, setQh] = useState(prefs.quietHours);
  const valid = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

  const openSettings = async () => {
    try {
      await notificationCapture.openPermissionSettings();
      await mutate(
        api =>
          api.setConsent({
            scope: 'notification_capture',
            granted: true,
            version: '1',
          }),
        { silentError: true },
      );
    } catch {
      show({ message: t('notifSettings.openFailed'), tone: 'error' });
    }
  };

  return (
    <Screen
      back
      title={t('notifSettings.title')}
      eyebrow={t('notifSettings.eyebrow')}
    >
      <Card variant={capture.status === 'granted' ? 'gold' : 'default'}>
        <Badge
          label={
            capture.status === 'granted'
              ? t('notifSettings.captureOn')
              : capture.status === 'unsupported'
              ? t('notifSettings.notAvailable')
              : t('notifSettings.captureOff')
          }
          tone={capture.status === 'granted' ? 'in' : 'warning'}
        />
        <Text style={[type.body, styles.mtSm, { color: colors.text }]}>
          {capture.status === 'unsupported'
            ? t('notifSettings.androidOnly')
            : t('notifSettings.explain')}
        </Text>
        {capture.status === 'granted' ? (
          <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
            {t('notifSettings.lastCapture', {
              when: relTime(t, capture.lastCaptureAt),
            })}
            {session?.mode === 'demo' ? t('notifSettings.demoNoUpload') : ''}
          </Text>
        ) : null}
        {capture.status !== 'unsupported' ? (
          <Button
            label={
              capture.status === 'granted'
                ? t('notifSettings.openAccess')
                : t('notifSettings.allowAccess')
            }
            variant={capture.status === 'granted' ? 'outline' : 'primary'}
            onPress={openSettings}
            style={styles.mtL}
          />
        ) : null}
      </Card>

      <SectionHeader title={t('notifSettings.alertsWeSend')} />
      <SystemNotificationsRow />
      <Card style={styles.prefCard}>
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
      </Card>

      <SectionHeader title={t('notifSettings.quietIst')} />
      <Card>
        <SwitchRow
          title={t('notifSettings.quiet')}
          subtitle={t('notifSettings.quietSub')}
          value={qh.enabled}
          onValueChange={v => setQh({ ...qh, enabled: v })}
        />
        <View style={[styles.row, styles.mtL]}>
          <TextField
            label={t('notifSettings.from')}
            value={qh.start}
            onChangeText={v => setQh({ ...qh, start: v })}
            placeholder="22:00"
            style={styles.flex}
            error={valid(qh.start) ? null : 'HH:MM'}
            keyboardType="numbers-and-punctuation"
          />
          <View style={styles.gap} />
          <TextField
            label={t('notifSettings.to')}
            value={qh.end}
            onChangeText={v => setQh({ ...qh, end: v })}
            placeholder="07:00"
            style={styles.flex}
            error={valid(qh.end) ? null : 'HH:MM'}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <Button
          label={t('notifSettings.saveQuiet')}
          size="sm"
          disabled={!valid(qh.start) || !valid(qh.end)}
          onPress={() => {
            update({ quietHours: qh });
            show({ message: t('notifSettings.quietSaved') });
          }}
        />
      </Card>
    </Screen>
  );
}

/** Shows whether Android lets MoneyTrack post notifications, with a fix-it action. */
function SystemNotificationsRow() {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const [granted, setGranted] = useState<boolean | null>(null);
  const check = useCallback(() => {
    localNotify.hasPermission().then(setGranted);
  }, []);
  useEffect(() => {
    if (!localNotify.isSupported()) {
      return;
    }
    check();
    const sub = AppState.addEventListener('change', st => {
      if (st === 'active') {
        check();
      }
    });
    return () => sub.remove();
  }, [check]);
  if (!localNotify.isSupported() || granted !== false) {
    return null;
  }
  return (
    <Card style={styles.sysCard}>
      <Text style={[type.bodyStrong, { color: colors.text }]}>
        {t('notifSettings.blocked')}
      </Text>
      <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
        {t('notifSettings.blockedBody')}
      </Text>
      <Button
        label={t('notifSettings.allow')}
        size="sm"
        onPress={async () => {
          const ok = await localNotify.requestPermission();
          if (!ok) {
            await localNotify.openSettings();
          }
          check();
        }}
        style={styles.mtSm}
      />
    </Card>
  );
}

// ---------------- Consents ----------------

const CONSENT_COPY: Record<
  ConsentScope,
  { title: StringKey; body: StringKey }
> = {
  notification_capture: {
    title: 'consents.capture.title',
    body: 'consents.capture.body',
  },
  analytics: {
    title: 'consents.analytics.title',
    body: 'consents.analytics.body',
  },
  ai: { title: 'consents.ai.title', body: 'consents.ai.body' },
};

export function ConsentsScreen() {
  const { t } = usePrefs();
  const consents = useQuery(api => api.listConsents(), []);
  const mutate = useMutate();
  const { colors } = useTheme();
  return (
    <Screen
      back
      title={t('consents.title')}
      eyebrow={t('consents.eyebrow')}
      refreshing={consents.refreshing}
      onRefresh={consents.refetch}
    >
      <QueryView query={consents}>
        {list => (
          <Card style={styles.prefCard}>
            {(Object.keys(CONSENT_COPY) as ConsentScope[]).map(scope => {
              const c = list.find(x => x.scope === scope);
              return (
                <View key={scope}>
                  <SwitchRow
                    title={t(CONSENT_COPY[scope].title)}
                    subtitle={`${t(CONSENT_COPY[scope].body)}${
                      c?.created_at
                        ? `\n${t('consents.lastChanged', {
                            when: formatDateTime(c.created_at),
                          })}`
                        : ''
                    }`}
                    value={!!c?.granted}
                    onValueChange={v =>
                      mutate(
                        api =>
                          api.setConsent({ scope, granted: v, version: '1' }),
                        {
                          success: v
                            ? t('consents.given')
                            : t('consents.withdrawn'),
                        },
                      )
                    }
                  />
                </View>
              );
            })}
          </Card>
        )}
      </QueryView>
      <Text style={[type.caption, styles.mtL, { color: colors.textFaint }]}>
        {t('consents.footer')}
      </Text>
    </Screen>
  );
}

// ---------------- Help / support ----------------

const FAQ: { q: StringKey; a: StringKey }[] = [1, 2, 3, 4, 5].map(n => ({
  q: `help.faq${n}.q` as StringKey,
  a: `help.faq${n}.a` as StringKey,
}));

export function HelpScreen({ params }: ScreenProps<'Help'>) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const mutate = useMutate();
  const nav = useNav();
  const [open, setOpen] = useState<number | null>(null);
  const [kind, setKind] = useState<SupportType>(params?.type ?? 'feedback');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const placeholder =
    kind === 'missing_payment'
      ? t('help.missingPh')
      : kind === 'bug'
      ? t('help.bugPh')
      : t('help.feedbackPh');
  return (
    <Screen back title={t('help.title')} eyebrow={t('help.eyebrow')}>
      {FAQ.map((f, i) => (
        <Card
          key={f.q}
          style={styles.mbSm}
          onPress={() => setOpen(open === i ? null : i)}
          accessibilityLabel={`${t(f.q)}. ${
            open === i ? t('help.collapse') : t('help.expand')
          }`}
        >
          <Text style={[type.bodyStrong, { color: colors.text }]}>
            {t(f.q)}
          </Text>
          {open === i ? (
            <Text
              style={[type.small, styles.mtSm, { color: colors.textMuted }]}
            >
              {t(f.a)}
            </Text>
          ) : null}
        </Card>
      ))}

      <SectionHeader title={t('help.contact')} />
      {sent ? (
        <Card variant="gold">
          <Text style={[type.heading, { color: colors.text }]}>
            {t('help.sent')}
          </Text>
          <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
            {t('help.sentBody')}
          </Text>
          <Button
            label={t('help.addPayment')}
            variant="outline"
            style={styles.mtL}
            onPress={() => nav.openAddPayment()}
          />
          <Button
            label={t('help.sendAnother')}
            variant="ghost"
            onPress={() => {
              setSent(false);
              setMessage('');
            }}
          />
        </Card>
      ) : (
        <Card>
          <SegmentedControl
            options={[
              { value: 'missing_payment', label: t('help.type.missing') },
              { value: 'bug', label: t('help.type.bug') },
              { value: 'feedback', label: t('help.type.feedback') },
              { value: 'other', label: t('help.type.other') },
            ]}
            value={kind}
            onChange={setKind}
            accessibilityLabel={t('help.messageType')}
          />
          <TextField
            value={message}
            onChangeText={setMessage}
            placeholder={placeholder}
            multiline
            style={styles.mtL}
          />
          <InfoNote text={t('help.noSecrets')} />
          <Button
            label={t('help.send')}
            disabled={message.trim().length < 5}
            onPress={async () => {
              const r = await mutate(api =>
                api
                  .postSupport({ type: kind, message: message.trim() })
                  .then(() => true),
              );
              if (r) {
                setSent(true);
              }
            }}
          />
        </Card>
      )}
    </Screen>
  );
}

export function AboutScreen() {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const { session } = useSession();
  return (
    <Screen back title={t('about.title')}>
      <Card variant="gold" style={styles.center}>
        <Text style={[type.display, { color: colors.gold }]}>MoneyTrack</Text>
        <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
          {t('brand.tagline')}
        </Text>
        <Text style={[type.caption, styles.mtL, { color: colors.textFaint }]}>
          {t('about.version', { v: APP_VERSION })}
        </Text>
      </Card>
      <SectionHeader title={t('about.details')} />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title={t('about.mode')}
          subtitle={
            session?.mode === 'demo' ? t('about.demoMode') : t('about.signedIn')
          }
        />
        <ListRow title={t('about.server')} subtitle={API_BASE_URL} />
        <ListRow
          title={t('about.timeZone')}
          subtitle={t('about.tz')}
          divider={false}
        />
      </Card>
      <Text style={[type.caption, styles.mtL, { color: colors.textFaint }]}>
        {t('about.footer')}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sysCard: { marginBottom: spacing.md },
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  gap: { width: spacing.md },
  listCard: { paddingHorizontal: spacing.lg },
  prefCard: { paddingVertical: spacing.xs },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  mtSm: { marginTop: spacing.sm },
  mtL: { marginTop: spacing.lg },
  mbSm: { marginBottom: spacing.sm },
  center: { alignItems: 'center', paddingVertical: spacing.xxxl },
});
