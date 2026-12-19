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
  InfoNote,
  ListRow,
  BigActionButton,
  Chip,
  PlainEmptyState,
  QueryView,
  Screen,
  SectionHeader,
  Sheet,
  StepButtons,
  StepHeader,
  SuccessPanel,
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
import { useMoneyText } from '../insights/widgets';

// ---------------- Accounts ----------------

const ACCOUNT_TYPES: {
  value: AccountType;
  label: StringKey;
  kind: StringKey;
}[] = [
  { value: 'bank', label: 'accounts.type.bank', kind: 'acc.kind.bank' },
  { value: 'wallet', label: 'accounts.type.wallet', kind: 'acc.kind.wallet' },
  { value: 'cash', label: 'accounts.type.cash', kind: 'acc.kind.cash' },
  { value: 'credit_card', label: 'accounts.type.card', kind: 'acc.kind.card' },
];

export function AccountsScreen() {
  const nav = useNav();
  const { t } = usePrefs();
  const { colors } = useTheme();
  const accounts = useQuery(api => api.listAccounts(), []);
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  return (
    <Screen
      back
      title={t('accounts.title')}
      subtitle={t('acc.sub')}
      guide={{
        key: 'accounts',
        steps: [
          { glyph: '➕', text: t('acc.guide.1') },
          { glyph: '✏️', text: t('acc.guide.2') },
          { glyph: '👆', text: t('acc.guide.3') },
        ],
      }}
      refreshing={accounts.refreshing}
      onRefresh={accounts.refetch}
    >
      <BigActionButton
        glyph="➕"
        label={t('accounts.add')}
        onPress={() => setEditing('new')}
        testID="accounts-add"
      />
      <QueryView query={accounts}>
        {list =>
          list.length === 0 ? (
            <PlainEmptyState
              glyph="🏦"
              title={t('accounts.none')}
              body={t('accounts.noneBody')}
              actionLabel={t('accounts.add')}
              actionGlyph="➕"
              onAction={() => setEditing('new')}
              testID="accounts-empty"
            />
          ) : (
            <>
              <Text
                style={[type.small, styles.mtL, { color: colors.textMuted }]}
              >
                {t('acc.holdHint')}
              </Text>
              <Card padded={false} style={[styles.listCard, styles.mtSm]}>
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
                    accessibilityLabel={t('acc.rowA11y', { name: a.label })}
                    divider={i < list.length - 1}
                  />
                ))}
              </Card>
            </>
          )
        }
      </QueryView>
      <AccountSheet item={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

const A_TOTAL = 5;

function CheckRow({
  label,
  value,
  onPress,
  last,
}: {
  label: string;
  value: string;
  onPress: () => void;
  last?: boolean;
}) {
  const { t } = usePrefs();
  return (
    <ListRow
      title={value}
      subtitle={label}
      chevron
      divider={!last}
      onPress={onPress}
      accessibilityLabel={t('acc.rowA11yCheck', { label, value })}
    />
  );
}

/** Add / change an account, one question at a time: kind → name → last 4 → start money → check. */
export function AccountSheet({
  item,
  onClose,
}: {
  item: Account | 'new' | null;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const { t } = usePrefs();
  const money = useMoneyText();
  const existing = item && item !== 'new' ? item : null;
  const [step, setStep] = useState(0);
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<AccountType>('bank');
  const [masked, setMasked] = useState('');
  const [opening, setOpening] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [lastItem, setLastItem] = useState<typeof item>(null);
  if (item !== lastItem) {
    setLastItem(item);
    setLabel(existing?.label ?? '');
    setKind(existing?.type ?? 'bank');
    setMasked(existing?.masked_number ?? '');
    setOpening(existing ? paiseToInput(existing.opening_balance_paise) : '');
    setStep(existing ? A_TOTAL - 1 : 0);
    setDone(false);
  }
  const ob = opening.trim() ? parseRupeesToPaise(opening) : 0;
  const valid = !!label.trim() && ob !== null;
  const kindRow = ACCOUNT_TYPES.find(o => o.value === kind)!;

  const save = async () => {
    const body = {
      type: kind,
      label: label.trim(),
      masked_number: masked.trim() || null,
      opening_balance_paise: ob ?? 0,
    };
    setSaving(true);
    const r = await mutate(
      api =>
        existing ? api.updateAccount(existing.id, body) : api.createAccount(body),
      { success: t('accounts.saved') },
    );
    setSaving(false);
    if (r) {
      setDone(true);
    }
  };

  const canNext = [true, !!label.trim(), true, ob !== null][step];
  const back =
    step > 0 && !(existing && step === A_TOTAL - 1)
      ? () => setStep(step - 1)
      : undefined;
  const footer = done ? undefined : step < A_TOTAL - 1 ? (
    <StepButtons
      onBack={back}
      onNext={() => setStep(step + 1)}
      nextDisabled={!canNext}
      nextTestID="account-next"
    />
  ) : (
    <StepButtons
      onBack={back}
      onNext={save}
      nextLabel={t('acc.save')}
      nextGlyph="✓"
      nextLoading={saving}
      nextDisabled={!valid}
      nextTestID="account-save"
    />
  );

  return (
    <Sheet
      visible={!!item}
      onClose={onClose}
      title={existing ? t('accounts.edit') : t('accounts.add')}
      footer={footer}
    >
      {done ? (
        <SuccessPanel
          title={t('acc.savedTitle')}
          sentence={t('acc.savedSentence', { name: label.trim() })}
        >
          <BigActionButton
            label={t('common.done')}
            onPress={onClose}
            testID="account-done"
          />
        </SuccessPanel>
      ) : step === 0 ? (
        <>
          <StepHeader
            step={1}
            total={A_TOTAL}
            title={t('acc.q.kind')}
            subtitle={t('acc.q.kindHint')}
          />
          {ACCOUNT_TYPES.map((o, i) => (
            <BigActionButton
              key={o.value}
              label={t(o.kind)}
              variant={kind === o.value ? 'primary' : 'secondary'}
              onPress={() => {
                setKind(o.value);
                setStep(1);
              }}
              testID={`account-kind-${o.value}`}
              style={i ? styles.mtSm : undefined}
            />
          ))}
        </>
      ) : step === 1 ? (
        <>
          <StepHeader
            step={2}
            total={A_TOTAL}
            title={t('acc.q.name')}
            subtitle={t('acc.q.nameHint')}
          />
          <TextField
            label={t('accounts.name')}
            value={label}
            onChangeText={setLabel}
            placeholder={t('accounts.namePh')}
            testID="account-name-field"
          />
        </>
      ) : step === 2 ? (
        <>
          <StepHeader
            step={3}
            total={A_TOTAL}
            title={t('acc.q.last4')}
            subtitle={t('acc.q.last4Hint')}
          />
          <TextField
            label={t('accounts.last4')}
            value={masked}
            onChangeText={setMasked}
            placeholder="XX1234"
            maxLength={8}
            hint={t('accounts.last4Hint')}
            testID="account-last4"
          />
        </>
      ) : step === 3 ? (
        <>
          <StepHeader
            step={4}
            total={A_TOTAL}
            title={t('acc.q.opening')}
            subtitle={t('acc.q.openingHint')}
          />
          <TextField
            label={t('accounts.opening')}
            value={opening}
            onChangeText={setOpening}
            keyboardType="decimal-pad"
            prefix="₹"
            error={ob === null ? t('accounts.invalidAmount') : null}
            testID="account-opening"
          />
        </>
      ) : (
        <>
          <StepHeader
            step={5}
            total={A_TOTAL}
            title={t('acc.q.check')}
            subtitle={t('acc.q.checkHint')}
          />
          <Card padded={false} style={styles.listCard}>
            <CheckRow
              label={t('acc.kv.kind')}
              value={t(kindRow.kind)}
              onPress={() => setStep(0)}
            />
            <CheckRow
              label={t('acc.kv.name')}
              value={label.trim() || t('acc.notGiven')}
              onPress={() => setStep(1)}
            />
            <CheckRow
              label={t('acc.kv.last4')}
              value={masked.trim() || t('acc.notGiven')}
              onPress={() => setStep(2)}
            />
            <CheckRow
              label={t('acc.kv.opening')}
              value={opening.trim() ? money(ob ?? 0) : t('acc.notGiven')}
              onPress={() => setStep(3)}
              last
            />
          </Card>
          {existing ? (
            <Button
              label={t('accounts.delete')}
              variant="danger"
              style={styles.mtL}
              onPress={() => setConfirmDel(true)}
              testID="account-delete"
            />
          ) : null}
        </>
      )}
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
      subtitle={t('cat.sub')}
      guide={{
        key: 'categories',
        steps: [
          { glyph: '🏷️', text: t('cat.guide.1') },
          { glyph: '➕', text: t('cat.guide.2') },
          { glyph: '⭐', text: t('cat.guide.3') },
        ],
      }}
      refreshing={cats.refreshing}
      onRefresh={cats.refetch}
    >
      <BigActionButton
        glyph="➕"
        label={t('categories.add')}
        onPress={() => setAdding(true)}
        testID="categories-add"
      />
      <QueryView query={cats}>
        {list => (
          <Card padded={false} style={[styles.listCard, styles.mtL]}>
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
          label={t('cat.nameLabel')}
          value={name}
          onChangeText={setName}
          placeholder={t('categories.namePh')}
          autoCapitalize="words"
          testID="category-name"
        />
        <BigActionButton
          glyph="✓"
          label={t('categories.add')}
          testID="category-save"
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
  const nav = useNav();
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
      subtitle={t('notif.sub')}
      guide={{
        key: 'notifications',
        steps: [
          { glyph: '📩', text: t('notif.guide.1') },
          { glyph: '🔔', text: t('notif.guide.2') },
          { glyph: '🌙', text: t('notif.guide.3') },
        ],
      }}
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
          <BigActionButton
            glyph={capture.status === 'granted' ? '⚙️' : '📩'}
            label={
              capture.status === 'granted'
                ? t('notifSettings.openAccess')
                : t('notifSettings.allowAccess')
            }
            variant={capture.status === 'granted' ? 'secondary' : 'primary'}
            onPress={openSettings}
            style={styles.mtL}
            testID="notif-capture"
          />
        ) : null}
        <BigActionButton
          glyph="🩺"
          label={t('track.entry')}
          hint={t('track.entrySub')}
          variant="secondary"
          onPress={() => nav.push('TrackingCheck')}
          style={styles.mtSm}
          testID="notif-tracking-check"
        />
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
            error={valid(qh.start) ? null : t('notif.badTime')}
            keyboardType="numbers-and-punctuation"
          />
          <View style={styles.gap} />
          <TextField
            label={t('notifSettings.to')}
            value={qh.end}
            onChangeText={v => setQh({ ...qh, end: v })}
            placeholder="07:00"
            style={styles.flex}
            error={valid(qh.end) ? null : t('notif.badTime')}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <Button
          label={t('notifSettings.saveQuiet')}
          testID="notif-quiet-save"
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
  const [stopping, setStopping] = useState<ConsentScope | null>(null);
  const setConsent = (scope: ConsentScope, granted: boolean) =>
    mutate(api => api.setConsent({ scope, granted, version: '1' }), {
      success: granted ? t('consents.given') : t('consents.withdrawn'),
    });
  return (
    <Screen
      back
      title={t('consents.title')}
      subtitle={t('cons.sub')}
      guide={{
        key: 'consents',
        steps: [
          { glyph: '🔘', text: t('cons.guide.1') },
          { glyph: '✋', text: t('cons.guide.2') },
          { glyph: '↩️', text: t('cons.guide.3') },
        ],
      }}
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
                      v ? setConsent(scope, true) : setStopping(scope)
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
      <ConfirmSheet
        visible={!!stopping}
        onClose={() => setStopping(null)}
        title={t('cons.offQ')}
        body={t('cons.offBody', {
          name: stopping ? t(CONSENT_COPY[stopping].title) : '',
        })}
        confirmLabel={t('cons.offYes')}
        onConfirm={() => {
          const scope = stopping;
          setStopping(null);
          if (scope) {
            setConsent(scope, false);
          }
        }}
      />
    </Screen>
  );
}

// ---------------- Help / support ----------------

const FAQ: { q: StringKey; a: StringKey }[] = [1, 2, 3, 4, 5].map(n => ({
  q: `help.faq${n}.q` as StringKey,
  a: `help.faq${n}.a` as StringKey,
}));

const HELP_TYPES: { value: SupportType; label: StringKey }[] = [
  { value: 'missing_payment', label: 'help.type.missing' },
  { value: 'bug', label: 'help.type.bug' },
  { value: 'feedback', label: 'help.type.feedback' },
  { value: 'other', label: 'help.type.other' },
];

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
    <Screen
      back
      title={t('help.title')}
      subtitle={t('help.sub')}
      guide={{
        key: 'help',
        steps: [
          { glyph: '❓', text: t('help.guide.1') },
          { glyph: '✉️', text: t('help.guide.2') },
          { glyph: '📤', text: t('help.guide.3') },
        ],
      }}
    >
      <SectionHeader title={t('help.faqTitle')} />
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
            {open === i ? '▾ ' : '▸ '}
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
        <SuccessPanel title={t('help.sent')} sentence={t('help.sentBody')}>
          <BigActionButton
            glyph="➕"
            label={t('help.addPayment')}
            onPress={() => nav.openAddPayment()}
            testID="help-add-payment"
          />
          <BigActionButton
            glyph="✉️"
            label={t('help.sendAnother')}
            variant="secondary"
            style={styles.mtSm}
            onPress={() => {
              setSent(false);
              setMessage('');
            }}
            testID="help-send-another"
          />
        </SuccessPanel>
      ) : (
        <Card>
          <Text style={[type.bodyStrong, styles.mbSm, { color: colors.text }]}>
            {t('help.messageType')}
          </Text>
          <View style={styles.chips}>
            {HELP_TYPES.map(o => (
              <Chip
                key={o.value}
                label={t(o.label)}
                selected={kind === o.value}
                onPress={() => setKind(o.value)}
              />
            ))}
          </View>
          <TextField
            label={t('help.msgLabel')}
            testID="help-message"
            value={message}
            onChangeText={setMessage}
            placeholder={placeholder}
            multiline
            style={styles.mtL}
          />
          <InfoNote text={t('help.noSecrets')} />
          <BigActionButton
            glyph="📤"
            label={t('help.send')}
            testID="help-send"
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
      <Card padded={false} style={styles.aboutCard}>
        <ListRow
          title={t('set3.help.about')}
          subtitle={t('about.version', { v: APP_VERSION })}
          chevron
          onPress={() => nav.push('About')}
          divider={false}
          testID="help-about"
        />
      </Card>
    </Screen>
  );
}

export function AboutScreen() {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const { session } = useSession();
  return (
    <Screen
      back
      title={t('about.title')}
      subtitle={t('about.sub')}
      guide={{
        key: 'about',
        steps: [
          { glyph: '🔢', text: t('about.guide.1') },
          { glyph: '👤', text: t('about.guide.2') },
          { glyph: '⚙️', text: t('about.guide.3') },
        ],
      }}
    >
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
  aboutCard: { paddingHorizontal: spacing.lg, marginTop: spacing.xl },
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  center: { alignItems: 'center', paddingVertical: spacing.xxxl },
});
