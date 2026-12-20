import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { BigActionButton, Button, InfoNote, Sheet } from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useMutate } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { shareInvite } from './common';

/**
 * B12: "Share costs with Sagar" — creates (or reuses) a 2-person group with this person and
 * shares an invite. Nothing is visible to them until they accept.
 */
export function ShareLedgerButton({
  personId,
  name,
}: {
  personId: string;
  name: string;
}) {
  const nav = useNav();
  const t = useT();
  const mutate = useMutate();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button
        icon="swap" label={t('grp.ledger.btn', { name })}
        variant="outline"
        onPress={() => setOpen(true)}
        style={styles.mt}
        testID="person-share-ledger"
      />
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={t('grp.ledger.btn', { name })}
        footer={
          <BigActionButton
            glyph="upload"
            label={t('grp.ledger.go')}
            hint={t('grp.inv.sendHint')}
            loading={busy}
            testID="share-ledger-go"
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
                await shareInvite(r.invite, r.group.name, t);
              } catch {
                // dismissed: the invite can be re-shared from the group
              }
              nav.pushInTab('people', 'GroupDetail', { id: r.group.id });
            }}
          />
        }
      >
        <Text style={[type.lead, { color: colors.text }]}>
          {t('grp.ledger.body', { name })}
        </Text>
        <InfoNote text={t('grp.ledger.note')} />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({ mt: { marginTop: spacing.md } });
