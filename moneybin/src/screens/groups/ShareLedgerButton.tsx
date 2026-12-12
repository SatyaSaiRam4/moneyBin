import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Button, InfoNote, Sheet } from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useMutate } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { shareInvite } from './common';

/**
 * B12: "Share ledger with Sagar" — creates (or reuses) a 2-member group with this
 * person and shares an invite. Nothing is visible to them until they accept.
 */
export function ShareLedgerButton({
  personId,
  name,
}: {
  personId: string;
  name: string;
}) {
  const nav = useNav();
  const mutate = useMutate();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button
        label={`Share ledger with ${name}`}
        variant="outline"
        onPress={() => setOpen(true)}
        style={styles.mt}
      />
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={`Share a ledger with ${name}`}
      >
        <Text style={[type.body, { color: colors.textMuted }]}>
          Creates a private two-person group where you both add shared expenses
          and settle up. {name} joins only by accepting your invite.
        </Text>
        <InfoNote text="Your personal transactions with them are not shared. Only what you add to the ledger is visible to both of you." />
        <Button
          label="Create & send invite"
          loading={busy}
          style={styles.mt}
          onPress={async () => {
            setBusy(true);
            const r = await mutate(
              api => api.groups.shareLedgerWithPerson(personId),
              { silentError: false },
            );
            setBusy(false);
            if (!r) {
              return;
            }
            setOpen(false);
            try {
              await shareInvite(r.invite, r.group.name);
            } catch {
              // dismissed: the invite can be re-shared from the group
            }
            nav.pushInTab('people', 'GroupDetail', { id: r.group.id });
          }}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({ mt: { marginTop: spacing.md } });
