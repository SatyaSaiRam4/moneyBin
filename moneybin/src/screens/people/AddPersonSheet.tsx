import React, { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  BigActionButton,
  Card,
  ListRow,
  Sheet,
  StepButtons,
  StepHeader,
  SuccessPanel,
  TextField,
} from '../../components';
import { useT } from '../../state/PrefsContext';
import { useMutate } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { ContactPickButton } from '../shared/ContactPick';

const UPI_RE = /^[\w.-]+@[\w.-]+$/;
const TOTAL = 4;

/**
 * "Add a person" as small steps: name → phone / UPI ID → note → check → done.
 * Same API calls as before: createPerson, then confirmed phone / UPI aliases.
 */
export function AddPersonSheet({
  visible,
  onClose,
  onCreated,
  initialName = '',
}: {
  visible: boolean;
  onClose: () => void;
  onCreated?: (id: string) => void;
  initialName?: string;
}) {
  const t = useT();
  const { colors } = useTheme();
  const mutate = useMutate();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initialName);
  const [note, setNote] = useState('');
  const [upi, setUpi] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ id: string; name: string } | null>(
    null,
  );
  useEffect(() => {
    if (visible) {
      setStep(0);
      setName(initialName);
      setNote('');
      setUpi('');
      setPhone('');
      setCreated(null);
    }
  }, [visible, initialName]);
  const upiErr =
    upi && !UPI_RE.test(upi.trim()) ? t('people.new.upiBad') : null;

  const save = async () => {
    setSaving(true);
    const n = name.trim();
    const p = await mutate(
      async api => {
        const c = await api.createPerson({
          display_name: n,
          note: note.trim() || null,
        });
        if (phone.trim()) {
          await api.addAlias(c.id, {
            alias_type: 'phone',
            value: phone.trim(),
            confirmed: true,
          });
        }
        if (upi.trim()) {
          await api.addAlias(c.id, {
            alias_type: 'upi_id',
            value: upi.trim(),
            confirmed: true,
          });
        }
        return c;
      },
      { success: t('people.new.toast', { name: n }) },
    );
    setSaving(false);
    if (p) {
      setCreated({ id: p.id, name: n });
      setStep(TOTAL);
    }
  };

  const footer =
    step === 0 ? (
      <StepButtons
        onNext={() => setStep(1)}
        nextDisabled={!name.trim()}
        nextTestID="person-new-next"
      />
    ) : step === 1 ? (
      <StepButtons
        onBack={() => setStep(0)}
        onNext={() => setStep(2)}
        nextDisabled={!!upiErr}
        nextTestID="person-new-next"
      />
    ) : step === 2 ? (
      <StepButtons
        onBack={() => setStep(1)}
        onNext={() => setStep(3)}
        nextTestID="person-new-next"
      />
    ) : step === 3 ? (
      <StepButtons
        onBack={() => setStep(2)}
        onNext={save}
        nextLabel={t('people.new.save')}
        nextGlyph="check"
        nextLoading={saving}
        nextDisabled={!name.trim() || !!upiErr}
        nextTestID="person-new-save"
      />
    ) : undefined;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('people.add')}
      footer={footer}
    >
      {step === 0 ? (
        <>
          <StepHeader
            step={1}
            total={TOTAL}
            title={t('people.new.nameQ')}
            subtitle={t('people.new.nameHint')}
          />
          <TextField
            label={t('people.new.name')}
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            placeholder={t('people.new.namePh')}
            testID="person-new-name"
          />
          <ContactPickButton
            onPicked={c => {
              setName(c.name);
              setPhone(c.phone);
            }}
          />
        </>
      ) : step === 1 ? (
        <>
          <StepHeader
            step={2}
            total={TOTAL}
            title={t('people.new.payQ')}
            subtitle={t('people.new.payHint')}
          />
          <TextField
            label={
              phone ? t('people.phoneFromContacts') : t('people.new.phone')
            }
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            testID="person-new-phone"
          />
          <TextField
            label={t('people.new.upi')}
            value={upi}
            onChangeText={setUpi}
            autoCapitalize="none"
            placeholder={t('people.new.upiPh')}
            error={upiErr}
            testID="person-new-upi"
          />
        </>
      ) : step === 2 ? (
        <>
          <StepHeader
            step={3}
            total={TOTAL}
            title={t('people.new.noteQ')}
            subtitle={t('people.new.noteHint')}
          />
          <TextField
            label={t('people.new.note')}
            value={note}
            onChangeText={setNote}
            placeholder={t('people.new.notePh')}
            testID="person-new-note"
          />
        </>
      ) : step === 3 ? (
        <>
          <StepHeader
            step={4}
            total={TOTAL}
            title={t('people.new.checkQ')}
            subtitle={t('people.new.checkHint')}
          />
          <Card padded={false} style={styles.list}>
            <ListRow
              title={name.trim()}
              subtitle={t('people.new.name')}
              chevron
              onPress={() => setStep(0)}
            />
            <ListRow
              title={phone.trim() || t('people.new.notGiven')}
              subtitle={t('people.new.phone')}
              chevron
              onPress={() => setStep(1)}
            />
            <ListRow
              title={upi.trim() || t('people.new.notGiven')}
              subtitle={t('people.new.upi')}
              chevron
              onPress={() => setStep(1)}
            />
            <ListRow
              title={note.trim() || t('people.new.notGiven')}
              subtitle={t('people.new.note')}
              chevron
              divider={false}
              onPress={() => setStep(2)}
            />
          </Card>
        </>
      ) : created ? (
        <SuccessPanel
          title={t('people.new.saved', { name: created.name })}
          sentence={t('people.new.savedSentence', { name: created.name })}
        >
          {onCreated ? (
            <BigActionButton
              glyph="user"
              label={t('people.new.open', { name: created.name })}
              onPress={() => {
                onClose();
                onCreated(created.id);
              }}
              testID="person-new-open"
            />
          ) : null}
          <BigActionButton
            variant="secondary"
            label={t('common.done')}
            onPress={onClose}
            testID="person-new-done"
            style={styles.mt}
          />
        </SuccessPanel>
      ) : (
        <Text style={[type.body, { color: colors.textMuted }]}>…</Text>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.lg },
  mt: { marginTop: spacing.md },
});
