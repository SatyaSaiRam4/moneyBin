import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon, PrimaryButton, Sheet } from '../../components';
import { useCaptureWaiting } from '../../services/useCaptureWaiting';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { spacing, type, useTheme } from '../../theme';
import { maskedAccount } from '../../utils/mask';
import { useCaptureSession } from '../../services/useCaptureSession';

/**
 * What signing out (or deleting) means for payment tracking on this phone, in short lines.
 * Used by the sign-out sheet and by the "Delete account" sheet, so the words never differ.
 */
export function AccountExitNotice({ kind }: { kind: 'signout' | 'delete' }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const { user } = useSession();
  const session = useCaptureSession();
  const { waiting } = useCaptureWaiting();
  const who = maskedAccount(user) ?? t('acc.thisAccount');
  const owns = session?.owner === true;
  const lines =
    kind === 'signout'
      ? owns
        ? [t('acc.out1'), t('acc.out2'), t('acc.out3', { who })]
        : [
            t('acc.out1'),
            t('acc.outNotOwner', {
              who: session?.ownerMasked ?? t('acc.thisAccount'),
            }),
          ]
      : [t('acc.del1'), t('acc.del2'), t('acc.del3')];
  return (
    <View style={styles.lines}>
      {lines.map((l, i) => (
        <View key={i} style={styles.line}>
          <Icon name="check" size={14} color={colors.textMuted} />
          <Text style={[type.body, styles.flex, { color: colors.textMuted }]}>
            {l}
          </Text>
        </View>
      ))}
      {waiting.mine > 0 ? (
        <Text style={[type.bodyStrong, { color: colors.text }]} testID="exit-waiting">
          {t('acc.outWaiting', { n: waiting.mine })}
        </Text>
      ) : null}
    </View>
  );
}

/** "Sign out of s***@gmail.com?": never a silent logout. */
export function SignOutSheet({
  visible,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = usePrefs();
  const { user } = useSession();
  const who = maskedAccount(user) ?? t('acc.thisAccount');
  return (
    <Sheet visible={visible} onClose={onClose} title={t('acc.outTitle', { who })}>
      <AccountExitNotice kind="signout" />
      <PrimaryButton
        variant="danger"
        label={t('acc.signOut')}
        onPress={onConfirm}
        style={styles.mb}
        testID="signout-confirm"
      />
      <PrimaryButton
        variant="soft"
        label={t('common.cancel')}
        onPress={onClose}
        testID="signout-cancel"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lines: { gap: spacing.md, marginBottom: spacing.xl },
  line: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  mb: { marginBottom: spacing.md },
});
