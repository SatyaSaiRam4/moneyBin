import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { PrimaryButton, Screen, TextButton } from '../../components';
import { saveSelectedIds } from '../../services/bankPolicy';
import { usePrefs } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { spacing, type, useTheme } from '../../theme';
import { BankPicker, useBankChoices } from './BankPicker';

/** "Banks you use" inside onboarding (after tracking is set up): Continue saves, Skip leaves it for later. */
export function BanksStep({ onDone }: { onDone: () => void }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const { show } = useToast();
  const c = useBankChoices();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const ok = await saveSelectedIds(c.api, c.userId, c.selected);
    setBusy(false);
    if (!ok) {
      show({ message: t('cov.saveLater') });
    }
    onDone();
  };
  return (
    <>
      <Text style={[type.title, { color: colors.text }]} accessibilityRole="header">
        {t('cov.title')}
      </Text>
      <Text style={[type.body, styles.sub, { color: colors.textMuted }]}>
        {t('cov.sub')}
      </Text>
      <BankPicker banks={c.set.banks} selected={c.selected} onChange={c.setSelected} />
      <PrimaryButton
        label={c.selected.length ? t('cov.continue') : t('cov.skip')}
        variant={c.selected.length ? 'primary' : 'soft'}
        loading={busy}
        onPress={c.selected.length ? save : onDone}
        style={styles.cta}
        testID="banks-continue"
      />
      {c.selected.length ? (
        <TextButton label={t('cov.skip')} onPress={onDone} style={styles.skip} testID="banks-skip" />
      ) : null}
    </>
  );
}

/** Settings → Tracking → Banks: the same list in edit mode. */
export function BanksScreen(_: { params?: unknown }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const { show } = useToast();
  const c = useBankChoices();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const ok = await saveSelectedIds(c.api, c.userId, c.selected);
    setBusy(false);
    show({ message: ok ? t('detail.saved') : t('cov.saveLater') });
  };
  return (
    <Screen back title={t('cov.title')}>
      <Text style={[type.body, styles.sub, { color: colors.textMuted }]}>
        {t('cov.sub')}
      </Text>
      {c.offline ? (
        <Text style={[type.caption, { color: colors.textMuted }]}>{t('cov.offlineCopy')}</Text>
      ) : null}
      <BankPicker banks={c.set.banks} selected={c.selected} onChange={c.setSelected} />
      <PrimaryButton
        label={t('cov.save')}
        loading={busy}
        onPress={save}
        style={styles.cta}
        testID="banks-save"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sub: { marginVertical: spacing.md },
  cta: { marginTop: spacing.xl },
  skip: { alignSelf: 'center', marginTop: spacing.sm },
});
