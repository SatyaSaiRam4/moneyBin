import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import { notificationCapture } from '../../native/notificationCapture';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime, relativeTime } from '../../utils/date';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { useCaptureStatus } from '../shared/hooks';
import { ConfirmSheet } from '../shared/Pickers';

// ---------------- Accounts ----------------

const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: 'bank', label: 'Bank' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'cash', label: 'Cash' },
  { value: 'credit_card', label: 'Card' },
];

export function AccountsScreen() {
  const nav = useNav();
  const accounts = useQuery(api => api.listAccounts(), []);
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  return (
    <Screen
      back
      title="Accounts"
      eyebrow="Where money lives"
      refreshing={accounts.refreshing}
      onRefresh={accounts.refetch}
      right={
        <Button
          label="Add"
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
              title="No accounts"
              body="Add your bank, wallet or cash so payments can be tagged."
              actionLabel="Add account"
              onAction={() => setEditing('new')}
            />
          ) : (
            <Card padded={false} style={styles.listCard}>
              {list.map((a, i) => (
                <ListRow
                  key={a.id}
                  title={a.label}
                  subtitle={[
                    ACCOUNT_TYPES.find(t => t.value === a.type)?.label,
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
      title={existing ? 'Edit account' : 'Add account'}
    >
      <SegmentedControl
        options={ACCOUNT_TYPES}
        value={kind}
        onChange={setKind}
      />
      <TextField
        label="Name"
        value={label}
        onChangeText={setLabel}
        placeholder="e.g. HDFC Savings"
        style={styles.mtL}
      />
      <TextField
        label="Last 4 digits (optional)"
        value={masked}
        onChangeText={setMasked}
        placeholder="XX1234"
        maxLength={8}
        hint="Never enter the full account number."
      />
      <TextField
        label="Opening balance (optional)"
        value={opening}
        onChangeText={setOpening}
        keyboardType="decimal-pad"
        prefix="₹"
        error={ob === null ? 'Invalid amount' : null}
      />
      <Button
        label={existing ? 'Save' : 'Add account'}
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
            { success: 'Saved' },
          );
          if (r) {
            onClose();
          }
        }}
      />
      {existing ? (
        <Button
          label="Delete account"
          variant="danger"
          style={styles.mtSm}
          onPress={() => setConfirmDel(true)}
        />
      ) : null}
      <ConfirmSheet
        visible={confirmDel}
        danger
        onClose={() => setConfirmDel(false)}
        title="Delete this account?"
        body="Payments stay, but are no longer linked to this account."
        confirmLabel="Delete"
        onConfirm={async () => {
          setConfirmDel(false);
          await mutate(api => api.deleteAccount(existing!.id), {
            success: 'Account deleted',
          });
          onClose();
        }}
      />
    </Sheet>
  );
}

// ---------------- Categories ----------------

export function CategoriesScreen() {
  const cats = useQuery(api => api.listCategories(), []);
  const mutate = useMutate();
  const { colors } = useTheme();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  return (
    <Screen
      back
      title="Categories"
      refreshing={cats.refreshing}
      onRefresh={cats.refetch}
      right={
        <Button
          label="Add"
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
                    <Badge label="Built-in" />
                  ) : (
                    <Badge label="Yours" tone="gold" />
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
        title="New category"
      >
        <TextField
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Pets"
          autoCapitalize="words"
        />
        <Button
          label="Add category"
          disabled={!name.trim()}
          onPress={async () => {
            const r = await mutate(
              api =>
                api.createCategory({ name: name.trim(), color: '#D4B483' }),
              { success: 'Category added' },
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
  const { prefs, update } = usePrefs();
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
      show({ message: "Couldn't open settings on this device", tone: 'error' });
    }
  };

  return (
    <Screen back title="Notifications" eyebrow="Capture & alerts">
      <Card variant={capture.status === 'granted' ? 'gold' : 'default'}>
        <Badge
          label={
            capture.status === 'granted'
              ? '✓ Capture on'
              : capture.status === 'unsupported'
              ? 'Not available'
              : '! Capture off'
          }
          tone={capture.status === 'granted' ? 'in' : 'warning'}
        />
        <Text style={[type.body, styles.mtSm, { color: colors.text }]}>
          {capture.status === 'unsupported'
            ? 'Automatic capture works on Android only. On this device, add payments manually or import a CSV.'
            : 'MoneyTrack reads payment alerts from PhonePe, Google Pay, Paytm and bank apps to record amount, payee and time. OTPs, PINs and passwords are never read or stored.'}
        </Text>
        {capture.status === 'granted' ? (
          <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
            Last capture {relativeTime(capture.lastCaptureAt)}
            {session?.mode === 'demo' ? ' · demo mode does not upload' : ''}
          </Text>
        ) : null}
        {capture.status !== 'unsupported' ? (
          <Button
            label={
              capture.status === 'granted'
                ? 'Open notification access settings'
                : 'Allow notification access'
            }
            variant={capture.status === 'granted' ? 'outline' : 'primary'}
            onPress={openSettings}
            style={styles.mtL}
          />
        ) : null}
      </Card>

      <SectionHeader title="Alerts we send you" />
      <Card style={styles.prefCard}>
        <SwitchRow
          title="Budget alerts"
          subtitle="When a budget reaches its alert level"
          value={prefs.notifyBudgetAlerts}
          onValueChange={v => update({ notifyBudgetAlerts: v })}
        />
        <SwitchRow
          title="Due-date reminders"
          subtitle="Loans and bills due soon"
          value={prefs.notifyDueReminders}
          onValueChange={v => update({ notifyDueReminders: v })}
        />
        <SwitchRow
          title="Weekly review digest"
          subtitle="Items waiting in your review inbox"
          value={prefs.notifyReviewDigest}
          onValueChange={v => update({ notifyReviewDigest: v })}
        />
      </Card>

      <SectionHeader title="Quiet hours (IST)" />
      <Card>
        <SwitchRow
          title="Quiet hours"
          subtitle="No alerts during these hours"
          value={qh.enabled}
          onValueChange={v => setQh({ ...qh, enabled: v })}
        />
        <View style={[styles.row, styles.mtL]}>
          <TextField
            label="From"
            value={qh.start}
            onChangeText={v => setQh({ ...qh, start: v })}
            placeholder="22:00"
            style={styles.flex}
            error={valid(qh.start) ? null : 'HH:MM'}
            keyboardType="numbers-and-punctuation"
          />
          <View style={styles.gap} />
          <TextField
            label="To"
            value={qh.end}
            onChangeText={v => setQh({ ...qh, end: v })}
            placeholder="07:00"
            style={styles.flex}
            error={valid(qh.end) ? null : 'HH:MM'}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <Button
          label="Save quiet hours"
          size="sm"
          disabled={!valid(qh.start) || !valid(qh.end)}
          onPress={() => {
            update({ quietHours: qh });
            show({ message: 'Quiet hours saved' });
          }}
        />
      </Card>
    </Screen>
  );
}

// ---------------- Consents ----------------

const CONSENT_COPY: Record<ConsentScope, { title: string; body: string }> = {
  notification_capture: {
    title: 'Payment notification capture',
    body: 'Read UPI and bank payment alerts to record payments automatically.',
  },
  analytics: {
    title: 'Anonymous usage analytics',
    body: 'Helps us find bugs. Never includes amounts, names or UPI IDs.',
  },
  ai: {
    title: 'AI assistant (Google Gemini)',
    body: 'Answer your questions with minimal, masked data sent to Google Gemini. Read-only; never guesses purposes.',
  },
};

export function ConsentsScreen() {
  const consents = useQuery(api => api.listConsents(), []);
  const mutate = useMutate();
  const { colors } = useTheme();
  return (
    <Screen
      back
      title="Consents"
      eyebrow="You're in control"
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
                    title={CONSENT_COPY[scope].title}
                    subtitle={`${CONSENT_COPY[scope].body}${
                      c?.created_at
                        ? `\nLast changed ${formatDateTime(c.created_at)}`
                        : ''
                    }`}
                    value={!!c?.granted}
                    onValueChange={v =>
                      mutate(
                        api =>
                          api.setConsent({ scope, granted: v, version: '1' }),
                        { success: v ? 'Consent given' : 'Consent withdrawn' },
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
        Withdrawing a consent stops that processing from now on. Existing
        records stay until you delete them.
      </Text>
    </Screen>
  );
}

// ---------------- Help / support ----------------

const FAQ: { q: string; a: string }[] = [
  {
    q: 'Why is "net outgoing" not what someone owes me?',
    a: 'Net outgoing is everything you sent minus everything you received — including dinners and gifts. Only payments you mark as a Loan create an amount owed. Repayments reduce the oldest open loan first.',
  },
  {
    q: 'A payment is missing',
    a: 'Check notification access is on, then pull to refresh. Some banks only send SMS. You can add it manually or import a statement CSV — or report it below.',
  },
  {
    q: 'I see the same payment twice',
    a: 'The app flags likely duplicates in the review inbox. Compare them side by side and Merge, or Keep both if they are really separate.',
  },
  {
    q: 'What do you read from notifications?',
    a: 'Only payment alerts from known UPI and bank apps: amount, direction, payee, reference and time. Never OTPs, PINs or passwords.',
  },
  {
    q: 'What does "Estimated" mean?',
    a: 'Pending payments and anything still waiting for your review. Totals only count confirmed (successful) payments.',
  },
];

export function HelpScreen({ params }: ScreenProps<'Help'>) {
  const { colors } = useTheme();
  const mutate = useMutate();
  const nav = useNav();
  const [open, setOpen] = useState<number | null>(null);
  const [kind, setKind] = useState<SupportType>(params?.type ?? 'feedback');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const placeholder =
    kind === 'missing_payment'
      ? 'Amount, date, app (PhonePe/GPay/Paytm/bank) and who it was with'
      : kind === 'bug'
      ? 'What happened, and what did you expect?'
      : 'Tell us what would make MoneyTrack better';
  return (
    <Screen back title="Help center" eyebrow="Answers & support">
      {FAQ.map((f, i) => (
        <Card
          key={f.q}
          style={styles.mbSm}
          onPress={() => setOpen(open === i ? null : i)}
          accessibilityLabel={`${f.q}. ${open === i ? 'Collapse' : 'Expand'}`}
        >
          <Text style={[type.bodyStrong, { color: colors.text }]}>{f.q}</Text>
          {open === i ? (
            <Text
              style={[type.small, styles.mtSm, { color: colors.textMuted }]}
            >
              {f.a}
            </Text>
          ) : null}
        </Card>
      ))}

      <SectionHeader title="Contact us" />
      {sent ? (
        <Card variant="gold">
          <Text style={[type.heading, { color: colors.text }]}>
            ✓ Sent — thank you
          </Text>
          <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
            We read every message. If you reported a missing payment, you can
            also add it now.
          </Text>
          <Button
            label="Add the payment"
            variant="outline"
            style={styles.mtL}
            onPress={() => nav.openAddPayment()}
          />
          <Button
            label="Send another"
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
              { value: 'missing_payment', label: 'Missing' },
              { value: 'bug', label: 'Bug' },
              { value: 'feedback', label: 'Feedback' },
              { value: 'other', label: 'Other' },
            ]}
            value={kind}
            onChange={setKind}
            accessibilityLabel="Message type"
          />
          <TextField
            value={message}
            onChangeText={setMessage}
            placeholder={placeholder}
            multiline
            style={styles.mtL}
          />
          <InfoNote text="Please don't include OTPs, PINs, passwords or full account numbers." />
          <Button
            label="Send"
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
  const { session } = useSession();
  return (
    <Screen back title="About">
      <Card variant="gold" style={styles.center}>
        <Text style={[type.display, { color: colors.gold }]}>MoneyTrack</Text>
        <Text style={[type.small, styles.mtSm, { color: colors.textMuted }]}>
          Every rupee. Every person. Every reason.
        </Text>
        <Text style={[type.caption, styles.mtL, { color: colors.textFaint }]}>
          Version {APP_VERSION}
        </Text>
      </Card>
      <SectionHeader title="Details" />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title="Mode"
          subtitle={
            session?.mode === 'demo'
              ? 'Demo (in-memory sample data)'
              : 'Signed in'
          }
        />
        <ListRow title="Server" subtitle={API_BASE_URL} />
        <ListRow
          title="Time zone"
          subtitle="Asia/Kolkata (IST, UTC+05:30)"
          divider={false}
        />
      </Card>
      <Text style={[type.caption, styles.mtL, { color: colors.textFaint }]}>
        Made in India. Amounts are stored as whole paise and shown with Indian
        digit grouping.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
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
