import type { IconName } from '../../components/Icon';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { GroupType } from '../../api/groups/types';
import {
  BigActionButton,
  Button,
  Card,
  Chip,
  InfoNote,
  ListRow,
  Sheet,
  StepButtons,
  StepHeader,
  SuccessPanel,
  TextField,
} from '../../components';
import { useMutate } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { parseRupeesToPaise } from '../../utils/money';
import { usePersons } from '../shared/hooks';
import { GROUP_TYPES, useGroupWords, useMoney } from './common';

const TOTAL = 4;
const TYPE_GLYPH: Record<GroupType, IconName> = {
  trip: 'tag',
  roommates: 'store',
  family: 'home',
  event: 'sparkle',
  other: 'group',
};

type Member = { display_name: string; person_id: string | null };

/**
 * "Start a new group" as small steps: name → kind (+ home budget) → who is in it → check → done.
 * Same API call as before: groups.create(name, type, budget for family groups, members).
 */
export function CreateGroupSheet({
  visible,
  onClose,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const mutate = useMutate();
  const { colors } = useTheme();
  const w = useGroupWords();
  const t = w.t;
  const money = useMoney();
  const persons = usePersons();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GroupType>('trip');
  const [budget, setBudget] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: string; name: string } | null>(
    null,
  );
  useEffect(() => {
    if (visible) {
      setStep(0);
      setName('');
      setKind('trip');
      setBudget('');
      setMembers([]);
      setNewName('');
      setCreated(null);
    }
  }, [visible]);
  const budgetPaise = budget.trim() ? parseRupeesToPaise(budget) : null;
  const budgetErr =
    kind === 'family' &&
    budget.trim() &&
    (budgetPaise === null || budgetPaise <= 0)
      ? t('grp.new.budgetBad')
      : null;
  const togglePerson = (id: string, display_name: string) =>
    setMembers(ms =>
      ms.some(m => m.person_id === id)
        ? ms.filter(m => m.person_id !== id)
        : [...ms, { display_name, person_id: id }],
    );
  const addTyped = () => {
    const n = newName.trim();
    if (n && !members.some(m => m.display_name === n)) {
      setMembers(ms => [...ms, { display_name: n, person_id: null }]);
    }
    setNewName('');
  };
  const suggestions = (persons.data ?? []).slice(0, 12);
  const typed = members.filter(m => !m.person_id);

  const save = async () => {
    setBusy(true);
    const n = name.trim();
    const g = await mutate(
      api =>
        api.groups.create({
          name: n,
          type: kind,
          monthly_budget_paise:
            kind === 'family' && budgetPaise ? budgetPaise : null,
          members,
        }),
      { success: t('grp.new.toast', { name: n }) },
    );
    setBusy(false);
    if (g) {
      setCreated({ id: g.id, name: n });
      setStep(TOTAL);
    }
  };

  const footer =
    step === 0 ? (
      <StepButtons
        onNext={() => setStep(1)}
        nextDisabled={!name.trim()}
        nextTestID="group-new-next"
      />
    ) : step === 1 ? (
      <StepButtons
        onBack={() => setStep(0)}
        onNext={() => setStep(2)}
        nextDisabled={!!budgetErr}
        nextTestID="group-new-next"
      />
    ) : step === 2 ? (
      <StepButtons
        onBack={() => setStep(1)}
        onNext={() => {
          addTyped();
          setStep(3);
        }}
        nextTestID="group-new-next"
      />
    ) : step === 3 ? (
      <StepButtons
        onBack={() => setStep(2)}
        onNext={save}
        nextLabel={t('grp.new.save')}
        nextGlyph="check"
        nextLoading={busy}
        nextDisabled={!name.trim() || !!budgetErr}
        nextTestID="group-new-save"
      />
    ) : undefined;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('grp.new.title')}
      tall
      footer={footer}
    >
      {step === 0 ? (
        <>
          <StepHeader
            step={1}
            total={TOTAL}
            title={t('grp.new.nameQ')}
            subtitle={t('grp.new.nameHint')}
          />
          <TextField
            label={t('grp.new.name')}
            value={name}
            onChangeText={setName}
            placeholder={t('grp.new.namePh')}
            autoCapitalize="words"
            maxLength={120}
            testID="group-new-name"
          />
        </>
      ) : step === 1 ? (
        <>
          <StepHeader
            step={2}
            total={TOTAL}
            title={t('grp.new.typeQ')}
            subtitle={t('grp.new.typeHint')}
          />
          <View style={styles.chips}>
            {GROUP_TYPES.map(k => (
              <Chip
                key={k}
                icon={TYPE_GLYPH[k]}
                label={w.typeLabel(k)}
                accessibilityLabel={w.typeLabel(k)}
                selected={kind === k}
                onPress={() => setKind(k)}
              />
            ))}
          </View>
          {kind === 'family' && (
            <>
              <TextField
                label={t('grp.new.budget')}
                value={budget}
                onChangeText={setBudget}
                keyboardType="decimal-pad"
                prefix="₹"
                placeholder="60000"
                error={budgetErr}
                testID="group-new-budget"
              />
              <InfoNote text={t('grp.new.budgetNote')} />
            </>
          )}
        </>
      ) : step === 2 ? (
        <>
          <StepHeader
            step={3}
            total={TOTAL}
            title={t('grp.new.whoQ')}
            subtitle={t('grp.new.whoHint')}
          />
          {suggestions.length > 0 && (
            <>
              <Text
                style={[type.label, styles.label, { color: colors.textMuted }]}
              >
                {t('grp.new.fromPeople')}
              </Text>
              <View style={styles.chips}>
                {suggestions.map(p => (
                  <Chip
                    key={p.id}
                    label={p.display_name}
                    selected={members.some(m => m.person_id === p.id)}
                    onPress={() => togglePerson(p.id, p.display_name)}
                  />
                ))}
              </View>
            </>
          )}
          <TextField
            label={t('grp.new.typeName')}
            value={newName}
            onChangeText={setNewName}
            placeholder={t('grp.new.typeNamePh')}
            autoCapitalize="words"
            onSubmitEditing={addTyped}
            testID="group-new-member"
          />
          <Button
            label={t('grp.new.add')}
            variant="outline"
            onPress={addTyped}
            disabled={!newName.trim()}
            accessibilityHint={t('grp.new.addA11y')}
            testID="group-new-member-add"
          />
          {typed.length > 0 && (
            <>
              <Text
                style={[type.label, styles.label, { color: colors.textMuted }]}
              >
                {t('grp.new.added')}
              </Text>
              <View style={styles.chips}>
                {typed.map(m => (
                  <Chip
                    key={m.display_name}
                    icon="close"
                    label={m.display_name}
                    selected
                    accessibilityLabel={t('grp.new.remove', {
                      name: m.display_name,
                    })}
                    onPress={() =>
                      setMembers(ms =>
                        ms.filter(x => x.display_name !== m.display_name),
                      )
                    }
                  />
                ))}
              </View>
            </>
          )}
        </>
      ) : step === 3 ? (
        <>
          <StepHeader
            step={4}
            total={TOTAL}
            title={t('grp.new.checkQ')}
            subtitle={t('grp.new.checkHint')}
          />
          <Card padded={false} style={styles.list}>
            <ListRow
              title={name.trim()}
              subtitle={t('grp.new.name')}
              chevron
              onPress={() => setStep(0)}
            />
            <ListRow
              icon={TYPE_GLYPH[kind]}
              title={w.typeLabel(kind)}
              subtitle={t('grp.new.rowType')}
              chevron
              onPress={() => setStep(1)}
            />
            {kind === 'family' ? (
              <ListRow
                title={budgetPaise ? money(budgetPaise) : t('grp.new.notGiven')}
                subtitle={t('grp.set.budget')}
                chevron
                onPress={() => setStep(1)}
              />
            ) : null}
            <ListRow
              title={
                members.length
                  ? t('grp.new.youAnd', {
                      names: members.map(m => m.display_name).join(', '),
                    })
                  : t('grp.new.onlyYou')
              }
              subtitle={t('grp.new.rowWho')}
              chevron
              divider={false}
              onPress={() => setStep(2)}
            />
          </Card>
        </>
      ) : created ? (
        <SuccessPanel
          title={t('grp.new.saved', { name: created.name })}
          sentence={t('grp.new.savedSentence')}
        >
          {onCreated ? (
            <BigActionButton
              glyph="group"
              label={t('grp.new.open', { name: created.name })}
              onPress={() => {
                onClose();
                onCreated(created.id);
              }}
              testID="group-new-open"
            />
          ) : null}
          <BigActionButton
            label={t('grp.done')}
            variant="secondary"
            onPress={onClose}
            style={styles.mtS}
            testID="group-new-done"
          />
        </SuccessPanel>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: spacing.md, marginBottom: spacing.sm },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  list: { paddingHorizontal: spacing.lg },
  mtS: { marginTop: spacing.sm },
});
