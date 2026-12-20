import React, { useState } from 'react';
import { Button, ListRow } from '../../components';
import { contactPicker, type PickedContact } from '../../native/contactPicker';
import { usePrefs } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';

/** B13: pick ONE contact via the system picker. Hidden where unsupported. */
export function useContactPick(onPicked: (c: PickedContact) => void) {
  const { t } = usePrefs();
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  const pick = async () => {
    setBusy(true);
    try {
      const c = await contactPicker.pick();
      if (c && c.name) {
        onPicked(c);
      }
    } catch {
      show({ message: t('contacts.failed'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return { supported: contactPicker.isSupported(), busy, pick };
}

export function ContactPickButton({
  onPicked,
}: {
  onPicked: (c: PickedContact) => void;
}) {
  const { t } = usePrefs();
  const { supported, busy, pick } = useContactPick(onPicked);
  if (!supported) {
    return null;
  }
  return (
    <Button
      icon="contact"
      label={t('contacts.pick')}
      variant="outline"
      loading={busy}
      onPress={pick}
      accessibilityHint={t('contacts.hint')}
    />
  );
}

export function ContactPickRow({
  onPicked,
}: {
  onPicked: (c: PickedContact) => void;
}) {
  const { t } = usePrefs();
  const { supported, busy, pick } = useContactPick(onPicked);
  if (!supported) {
    return null;
  }
  return (
    <ListRow
      icon="contact"
      title={t('contacts.pick')}
      subtitle={t('contacts.hint')}
      accessibilityLabel={`${t('contacts.pick')}. ${t('contacts.hint')}`}
      onPress={busy ? undefined : pick}
      chevron
    />
  );
}
