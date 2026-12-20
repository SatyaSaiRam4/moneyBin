import React, { useState } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import { PrimaryButton, Row, Sheet } from '../../components';
import { smsInbox } from '../../native/smsInbox';
import { kickCaptureSync } from '../../services/captureSync';
import { setLastSmsImport } from '../../services/trackingSetup';
import { usePrefs } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { spacing, type, useTheme } from '../../theme';

/**
 * "Add my last 3 months of bank messages": the ONLY way old bank messages are read. It is a choice for
 * people who want it (a new profile starts fresh), with one line of explanation and a confirmation.
 */
export function HistoryImportRow({ divider }: { divider?: boolean }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const { show } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (Platform.OS !== 'android' || !smsInbox.isSupported()) {
    return null;
  }
  const go = async () => {
    setBusy(true);
    try {
      if (!(await smsInbox.hasPermissions())) {
        const r = await smsInbox.requestPermissions();
        if (r !== 'ok') {
          show({ message: t('acc.histAllow'), tone: 'error' });
          return;
        }
      }
      const r = await smsInbox.importHistory();
      setLastSmsImport(r);
      setOpen(false);
      const n = r?.found ?? 0;
      show({ message: n > 0 ? t('acc.histFound', { n }) : t('acc.histNone') });
      kickCaptureSync(); // upload what was found
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Row
        compact
        divider={divider}
        title={t('acc.histTitle')}
        onPress={() => setOpen(true)}
        testID="history-import-row"
      />
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={t('acc.histTitle')}
      >
        <Text style={[type.body, styles.mb, { color: colors.textMuted }]}>
          {t('acc.histBody')}
        </Text>
        <PrimaryButton
          label={t('acc.histGo')}
          onPress={go}
          loading={busy}
          style={styles.mb}
          testID="history-import-go"
        />
        <PrimaryButton
          variant="soft"
          label={t('acc.histNotNow')}
          onPress={() => setOpen(false)}
          disabled={busy}
        />
      </Sheet>
    </>
  );
}

(HistoryImportRow as unknown as { isPremiumRow: boolean }).isPremiumRow = true;

const styles = StyleSheet.create({ mb: { marginBottom: spacing.md } });
