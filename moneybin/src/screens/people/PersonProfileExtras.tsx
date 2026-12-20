import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Person } from '../../api/types';
import { ApiError } from '../../api/client';
import {
  IDENTITY_KINDS,
  type IdentityKind,
  type PersonProfile,
} from '../../api/peopleTypes';
import {
  BigActionButton,
  Card,
  Chip,
  SectionHeader,
  Sheet,
  TextField,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useT } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { useMoneyText } from '../insights/widgets';

/** Phase 2 additions to a person's page: confirmed payment details, purposes, groups, repayments, look-alikes. */
export function PersonProfileExtras({
  person,
  range,
}: {
  person: Person;
  range: { from?: string; to?: string };
}) {
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  const mutate = useMutate();
  const { show } = useToast();
  const profile = useQuery(
    api => api.getPersonProfile(person.id, range),
    [person.id, range.from, range.to],
  );
  const similar = useQuery(
    api => api.similarPersons(person.id).catch(() => []),
    [person.id],
  );
  const [adding, setAdding] = useState(false);
  const [merging, setMerging] = useState<{ id: string; name: string } | null>(null);
  const p: PersonProfile | undefined = profile.data;

  return (
    <View testID="person-extras">
      <SectionHeader title={t('pf.identities')} />
      <Card>
        <Text style={[type.small, { color: colors.textMuted }]}>{t('pf.identitiesSub')}</Text>
        {p && p.identities.length === 0 ? (
          <Text style={[type.body, styles.mtSm, { color: colors.text }]}>{t('pf.none')}</Text>
        ) : null}
        {(p?.identities ?? []).map(i => (
          <View key={i.id} style={[styles.row, styles.mtSm]}>
            <View style={styles.flex}>
              <Text style={[type.small, { color: colors.textMuted }]}>
                {t(`pf.kind.${i.kind}` as StringKey)}
              </Text>
              <Text style={[type.body, { color: colors.text }]}>{i.value}</Text>
            </View>
            <Chip
              label={t('pf.remove')}
              onPress={async () => {
                await mutate(api => api.removeIdentity(person.id, i.id));
                profile.refetch();
              }}
            />
          </View>
        ))}
        <BigActionButton
          glyph="plus"
          label={t('pf.add')}
          variant="secondary"
          onPress={() => setAdding(true)}
          style={styles.mtSm}
          testID="identity-add"
        />
      </Card>

      {p && p.payment_apps.length ? (
        <>
          <SectionHeader title={t('pf.apps')} />
          <Text style={[type.body, { color: colors.text }]}>
            {p.payment_apps.map(a => `${a.app_source} (${a.count})`).join(' · ')}
          </Text>
        </>
      ) : null}

      {p && p.purposes.length ? (
        <>
          <SectionHeader title={t('pf.purposes')} />
          {p.purposes.map(x => (
            <Text key={x.purpose} style={[type.body, { color: colors.text }]}>
              {t('pf.purposeLine', {
                purpose: t(`purpose.${x.purpose}` as StringKey) || x.purpose,
                n: x.count,
                amount: money(x.total_paise),
              })}
            </Text>
          ))}
        </>
      ) : null}

      {p && p.group_expenses.length ? (
        <>
          <SectionHeader title={t('pf.groups')} />
          {p.group_expenses.map(g => (
            <Text key={g.group_id} style={[type.body, { color: colors.text }]}>
              {t('pf.groupLine', {
                name: g.group_name,
                paid: money(g.paid_paise),
                owed: money(g.owed_paise),
              })}
            </Text>
          ))}
        </>
      ) : null}

      {p && p.repayment_history.length ? (
        <>
          <SectionHeader title={t('pf.repayments')} />
          {p.repayment_history.map(h => (
            <Text key={h.allocation_id} style={[type.body, { color: colors.text }]}>
              {t('pf.repayLine', {
                amount: money(h.amount_paise),
                date: h.occurred_at.slice(0, 10),
              })}
            </Text>
          ))}
        </>
      ) : null}

      {(similar.data ?? []).length ? (
        <>
          <SectionHeader title={t('pf.similar')} />
          <Text style={[type.small, { color: colors.textMuted }]}>{t('pf.similarHint')}</Text>
          <View style={styles.wrap}>
            {(similar.data ?? []).map(s => (
              <Chip
                key={s.person_id}
                label={s.display_name}
                onPress={() => setMerging({ id: s.person_id, name: s.display_name })}
              />
            ))}
          </View>
        </>
      ) : null}

      <AddIdentitySheet
        personId={person.id}
        visible={adding}
        onClose={() => setAdding(false)}
        onSaved={() => {
          setAdding(false);
          show({ message: t('pf.saved') });
          profile.refetch();
        }}
      />
      <Sheet
        visible={!!merging}
        onClose={() => setMerging(null)}
        title={merging ? t('pf.mergeAsk', { name: merging.name }) : undefined}
      >
        <BigActionButton
          glyph="swap"
          label={t('pf.merge')}
          onPress={async () => {
            if (merging && (await mutate(api => api.mergePersons(person.id, merging.id)))) {
              show({ message: t('pf.mergeDone') });
              setMerging(null);
              similar.refetch();
              profile.refetch();
            }
          }}
          testID="identity-merge-yes"
        />
        <BigActionButton
          glyph="close"
          label={t('common.cancel')}
          variant="secondary"
          onPress={() => setMerging(null)}
          style={styles.mtSm}
        />
      </Sheet>
    </View>
  );
}

function AddIdentitySheet({
  personId,
  visible,
  onClose,
  onSaved,
}: {
  personId: string;
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useT();
  const mutate = useMutate();
  const { colors } = useTheme();
  const [kind, setKind] = useState<IdentityKind>('upi_id');
  const [value, setValue] = useState('');
  const [bank, setBank] = useState('');
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    try {
      await mutate(
        api =>
          api.addIdentity(personId, {
            kind,
            value: value.trim(),
            bank_code: bank.trim() || undefined,
          }),
        { silentError: true },
      ).then(r => {
        if (!r) {
          throw new ApiError('validation_error', t('pf.badValue'), 422);
        }
      });
      setValue('');
      setBank('');
      onSaved();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? t('pf.inUse', { name: t('nc.someone') })
          : t('pf.badValue'),
      );
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t('pf.addTitle')} tall>
      <View style={styles.wrap}>
        {IDENTITY_KINDS.map(k => (
          <Chip
            key={k}
            label={t(`pf.kind.${k}` as StringKey)}
            selected={kind === k}
            onPress={() => setKind(k)}
          />
        ))}
      </View>
      <TextField label={t('pf.value')} value={value} onChangeText={setValue} autoCapitalize="none" />
      {kind === 'bank_account' ? (
        <TextField label={t('pf.bank')} value={bank} onChangeText={setBank} />
      ) : null}
      {error ? <Text style={[type.small, { color: colors.moneyOut }]}>{error}</Text> : null}
      <BigActionButton
        glyph="checkCircle"
        label={t('mn.add.save')}
        onPress={save}
        style={styles.mtSm}
        testID="identity-save"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  mtSm: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.sm },
});
