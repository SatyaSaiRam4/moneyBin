import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  setDisclosureAsker,
  type DisclosureKind,
} from '../services/disclosure';
import { useT } from '../state/PrefsContext';
import { spacing, type, useTheme } from '../theme';
import { Icon } from './Icon';
import { PrimaryButton, TextButton } from './Premium';
import { Sheet } from './Sheet';

/**
 * The Play "prominent disclosure" sheet, mounted once at the app root. `askDisclosure('sms' | 'access')` opens it
 * right before Android's SMS dialog / the Notification-access page and resolves true (Allow) or false (Not now).
 */
export function DisclosureHost() {
  const t = useT();
  const { colors } = useTheme();
  const [kind, setKind] = useState<DisclosureKind | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    setDisclosureAsker(
      k =>
        new Promise<boolean>(resolve => {
          resolver.current?.(false); // a stale question is a "not now"
          resolver.current = resolve;
          setKind(k);
        }),
    );
    return () => setDisclosureAsker(null);
  }, []);

  const answer = (ok: boolean) => {
    const r = resolver.current;
    resolver.current = null;
    setKind(null);
    r?.(ok);
  };

  const sms = kind === 'sms';
  return (
    <Sheet
      visible={kind !== null}
      onClose={() => answer(false)}
      title={t(sms ? 'dc.sms.title' : 'dc.access.title')}
    >
      <View style={styles.icon}>
        <Icon name={sms ? 'sms' : 'bell'} size={28} color={colors.accent} />
      </View>
      <Text style={[type.body, styles.p, { color: colors.text }]}>
        {t(sms ? 'dc.sms.body1' : 'dc.access.body1')}
      </Text>
      <Text style={[type.body, styles.p, { color: colors.text }]}>
        {t(sms ? 'dc.sms.body2' : 'dc.access.body2')}
      </Text>
      <Text style={[type.caption, styles.p, { color: colors.textMuted }]}>
        {t('dc.off')}
      </Text>
      <PrimaryButton
        label={t(sms ? 'dc.sms.allow' : 'dc.access.allow')}
        onPress={() => answer(true)}
        testID="disclosure-allow"
      />
      <TextButton
        label={t('dc.later')}
        onPress={() => answer(false)}
        style={styles.later}
        testID="disclosure-later"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  icon: { alignItems: 'center', marginBottom: spacing.sm },
  p: { marginBottom: spacing.md },
  later: { alignSelf: 'center', marginTop: spacing.sm },
});
