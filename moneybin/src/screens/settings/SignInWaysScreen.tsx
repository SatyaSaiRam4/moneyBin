import { Icon, type IconName } from '../../components/Icon';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Badge,
  BigActionButton,
  Card,
  InfoNote,
  Screen,
  Sheet,
  TextField,
} from '../../components';
import { googleSignIn, GoogleSignInError } from '../../native/googleSignIn';
import {
  isLikelyPhone,
  isValidEmail,
  type Identity,
  type IdentityList,
} from '../../state/auth';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { spacing, type, useTheme } from '../../theme';
import { authError } from '../auth/AuthFlow';
import { CodeInput, CODE_LENGTH, emptyCode } from '../auth/CodeInput';
import { ConfirmSheet } from '../shared/Pickers';

const GLYPH: Record<Identity['provider'], IconName> = {
  google: 'google',
  email: 'mail',
  phone: 'phone',
};

type AddKind = 'email' | 'phone';

/** Phase 1B "Your sign-in ways": Google accounts, emails and mobile numbers that open this account. */
export function SignInWaysScreen() {
  const { session, auth, reloadUser } = useSession();
  const { t } = usePrefs();
  const { colors } = useTheme();
  const { show } = useToast();
  const [list, setList] = useState<IdentityList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Identity | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<Identity | null>(null);
  const [adding, setAdding] = useState(false);
  const [addKind, setAddKind] = useState<AddKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleId, setGoogleId] = useState<string | null>(null);
  const real = session?.mode === 'real';

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      setList(await auth.identities());
    } catch (e) {
      setLoadError(authError(e, t));
    }
  }, [auth, t]);

  useEffect(() => {
    if (!real) {
      return;
    }
    load();
    auth
      .config()
      .then(c => setGoogleId(c.google_web_client_id))
      .catch(() => undefined);
  }, [real, load, auth]);

  const changed = (next: IdentityList, msg: string) => {
    setList(next);
    reloadUser().catch(() => undefined);
    show({ message: msg });
  };

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (!(e instanceof GoogleSignInError && e.code === 'CANCELLED')) {
        setError(authError(e, t));
      }
    } finally {
      setBusy(false);
    }
  };

  const kindLabel = (i: Identity) =>
    i.provider === 'google'
      ? t('ways.kindGoogle')
      : i.provider === 'email'
      ? t('ways.kindEmail')
      : t('ways.kindPhone');

  if (!real) {
    return (
      <Screen back title={t('ways.title')}>
        <InfoNote text={t('ways.demo')} />
      </Screen>
    );
  }

  return (
    <Screen back title={t('ways.title')}>
      <BigActionButton
        glyph="plus"
        label={t('ways.add')}
        hint={t('ways.addHint')}
        onPress={() => {
          setError(null);
          setAdding(true);
        }}
        style={styles.mb}
        testID="ways-add"
      />
      {loadError ? <InfoNote tone="warning" text={loadError} /> : null}
      {error && !picked && !adding && !addKind ? (
        <InfoNote tone="warning" text={error} />
      ) : null}
      {(list?.items ?? []).map(i => (
        <Card key={i.id} style={styles.mb}>
          <View style={styles.kindRow}>
            <Icon name={GLYPH[i.provider]} size={16} color={colors.textMuted} />
            <Text
              style={[type.small, styles.kindText, { color: colors.textMuted }]}
            >
              {kindLabel(i)}
            </Text>
          </View>
          <Text style={[type.heading, styles.mtXs, { color: colors.text }]}>
            {i.display}
          </Text>
          <View style={styles.badges}>
            {i.is_first ? (
              <Badge label={t('acc.primary')} tone="gold" />
            ) : i.verified ? (
              <Badge label={t('acc.linked')} tone="neutral" />
            ) : null}
            {i.is_primary &&
            !i.is_first &&
            (list?.items ?? []).filter(x => x.provider === i.provider).length >
              1 ? (
              <Badge label={t('ways.main')} tone="gold" />
            ) : null}
            <Badge
              label={i.verified ? t('ways.confirmed') : t('ways.notConfirmed')}
              tone={i.verified ? 'in' : 'warning'}
            />
          </View>
          <BigActionButton
            glyph="settings"
            label={t('ways.change')}
            variant="secondary"
            onPress={() => {
              setError(null);
              setPicked(i);
            }}
            style={styles.mtS}
            testID={`ways-change-${i.provider}`}
          />
        </Card>
      ))}
      {list && list.items.length > 1 ? (
        <InfoNote text={t('acc.primaryNote')} />
      ) : null}
      {list && !list.has_password ? (
        <InfoNote text={t('ways.noPassword')} />
      ) : null}

      {/* actions on one sign-in way */}
      <Sheet
        visible={!!picked}
        onClose={() => setPicked(null)}
        title={picked?.display}
        subtitle={picked ? kindLabel(picked) : undefined}
      >
        {picked &&
        picked.verified &&
        !picked.is_primary &&
        picked.provider !== 'google' ? (
          <BigActionButton
            glyph="sparkle"
            label={t('ways.makeMain')}
            hint={
              picked.provider === 'email'
                ? t('ways.makeMainEmailHint')
                : t('ways.makeMainPhoneHint')
            }
            onPress={() =>
              act(async () => {
                changed(await auth.makePrimary(picked.id), t('ways.mainDone'));
                setPicked(null);
              })
            }
            loading={busy}
            style={styles.mb}
            testID="ways-make-main"
          />
        ) : null}
        {picked?.can_remove ? (
          <BigActionButton
            glyph="trash"
            label={t('ways.remove')}
            variant="danger"
            onPress={() => {
              setConfirmRemove(picked);
              setPicked(null);
            }}
            style={styles.mb}
            testID="ways-remove"
          />
        ) : (
          <InfoNote text={t('ways.onlyOne')} />
        )}
        {error ? <InfoNote tone="warning" text={error} /> : null}
      </Sheet>

      <ConfirmSheet
        visible={!!confirmRemove}
        onClose={() => setConfirmRemove(null)}
        title={t('ways.removeQ')}
        body={t('ways.removeBody', { what: confirmRemove?.display ?? '' })}
        confirmLabel={t('ways.remove')}
        danger
        loading={busy}
        onConfirm={() =>
          act(async () => {
            const target = confirmRemove;
            if (!target) {
              return;
            }
            try {
              changed(await auth.unlinkIdentity(target.id), t('ways.removed'));
            } finally {
              setConfirmRemove(null);
            }
          })
        }
      />

      {/* choose what to add */}
      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        title={t('ways.add')}
        subtitle={t('ways.addSub')}
      >
        {googleId && googleSignIn.isSupported() ? (
          <BigActionButton
            glyph="google"
            label={t('ways.addGoogle')}
            onPress={() =>
              act(async () => {
                const tok = await googleSignIn.signIn(googleId);
                changed(await auth.linkGoogle(tok), t('ways.added'));
                setAdding(false);
              })
            }
            loading={busy}
            style={styles.mb}
            testID="ways-add-google"
          />
        ) : null}
        <BigActionButton
          glyph="mail"
          label={t('ways.addEmail')}
          variant="secondary"
          onPress={() => {
            setAdding(false);
            setError(null);
            setAddKind('email');
          }}
          style={styles.mb}
          testID="ways-add-email"
        />
        <BigActionButton
          glyph="phone"
          label={t('ways.addPhone')}
          hint={list?.phone_enabled ? undefined : t('ways.phoneOff')}
          variant="secondary"
          disabled={!list?.phone_enabled}
          onPress={() => {
            setAdding(false);
            setError(null);
            setAddKind('phone');
          }}
          style={styles.mb}
          testID="ways-add-phone"
        />
        {error ? <InfoNote tone="warning" text={error} /> : null}
      </Sheet>

      <AddWithCode
        kind={addKind}
        onClose={() => setAddKind(null)}
        onDone={next => {
          setAddKind(null);
          changed(next, t('ways.added'));
        }}
      />
    </Screen>
  );
}

/** Step 1: type the email / number. Step 2: type the code we sent to it. */
function AddWithCode({
  kind,
  onClose,
  onDone,
}: {
  kind: AddKind | null;
  onClose: () => void;
  onDone: (l: IdentityList) => void;
}) {
  const { auth } = useSession();
  const { t } = usePrefs();
  const { colors } = useTheme();
  const [value, setValue] = useState('');
  const [step, setStep] = useState<1 | 2>(1);
  const [sentTo, setSentTo] = useState('');
  const [digits, setDigits] = useState(emptyCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (kind) {
      setValue('');
      setStep(1);
      setDigits(emptyCode());
      setError(null);
    }
  }, [kind]);

  const wrap = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(authError(e, t));
      setDigits(emptyCode());
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    wrap(async () => {
      if (kind === 'email') {
        if (!isValidEmail(value)) {
          setError(t('auth.err.email'));
          return;
        }
        const r = await auth.linkEmailStart(value);
        setSentTo(r.hint);
      } else {
        if (!isLikelyPhone(value)) {
          setError(t('phone.badNumber'));
          return;
        }
        const r = await auth.linkPhoneStart(value);
        setSentTo(r.phone_masked);
      }
      setStep(2);
    });

  const verify = (code: string) =>
    wrap(async () => {
      onDone(
        kind === 'email'
          ? await auth.linkEmailVerify(value, code)
          : await auth.linkPhoneVerify(value, code),
      );
    });

  return (
    <Sheet
      visible={!!kind}
      onClose={onClose}
      title={kind === 'email' ? t('ways.addEmail') : t('ways.addPhone')}
      subtitle={t('onb.step', { n: step, total: 2 })}
    >
      {step === 1 ? (
        <View>
          <TextField
            label={kind === 'email' ? t('auth.email') : t('phone.number')}
            value={value}
            onChangeText={v => {
              setError(null);
              setValue(v);
            }}
            keyboardType={kind === 'email' ? 'email-address' : 'phone-pad'}
            autoCapitalize="none"
            prefix={
              kind === 'phone' && !value.trim().startsWith('+')
                ? '+91'
                : undefined
            }
            autoFocus
            testID="ways-add-value"
          />
          <BigActionButton
            glyph="chevronRight"
            label={t('ways.sendCode')}
            onPress={send}
            loading={busy}
            disabled={!value.trim()}
            style={styles.mb}
            testID="ways-add-send"
          />
        </View>
      ) : (
        <View>
          <Text style={[type.lead, styles.mb, { color: colors.text }]}>
            {t('reauth.codeSent', { to: sentTo })}
          </Text>
          <CodeInput
            value={digits}
            onChange={d => {
              setError(null);
              setDigits(d);
            }}
            onComplete={verify}
            error={!!error}
            disabled={busy}
          />
          <BigActionButton
            glyph="check"
            label={t('reauth.check')}
            onPress={() => verify(digits.join(''))}
            disabled={digits.join('').length !== CODE_LENGTH}
            loading={busy}
            style={styles.mb}
            testID="ways-add-verify"
          />
        </View>
      )}
      {error ? <InfoNote tone="warning" text={error} /> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  kindRow: { flexDirection: 'row', alignItems: 'center' },
  kindText: { marginLeft: 6 },
  mb: { marginBottom: spacing.md },
  mtXs: { marginTop: spacing.xs },
  mtS: { marginTop: spacing.md },
  badges: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
});
