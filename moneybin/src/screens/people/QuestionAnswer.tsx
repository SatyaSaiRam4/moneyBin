import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Question, QuestionAnswer as Answer } from '../../api/peopleTypes';
import { BigActionButton, Card, Chip, TextField } from '../../components';
import type { StringKey } from '../../i18n';
import { useT } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import { useMoneyText } from '../insights/widgets';

/** One question about one payment: who it was with, what it was for, or which way it went. */
export function QuestionAnswer({
  q,
  busy,
  onSubmit,
  onSkip,
  saveLabel,
}: {
  q: Question;
  busy?: boolean;
  onSubmit: (a: Answer) => void;
  onSkip: () => void;
  saveLabel?: string;
}) {
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  const people = useQuery(api => api.listPersons(), []);
  const [personId, setPersonId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [direction, setDirection] = useState<'in' | 'out' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tx = q.transaction;
  const amount = tx?.amount_paise ?? q.event?.amount_paise ?? 0;
  const who = tx?.counterparty_raw ?? q.event?.counterparty_raw;
  const when = tx?.occurred_at ?? q.event?.occurred_at;

  const submit = () => {
    const base = { transaction_id: q.transaction_id };
    if (q.kind === 'who') {
      if (!personId && !name.trim()) {
        setError(t('na.needName'));
        return;
      }
      onSubmit(
        personId
          ? { ...base, person_id: personId }
          : { ...base, new_person_name: name.trim() },
      );
    } else if (q.kind === 'purpose') {
      if (!purpose.trim()) {
        setError(t('na.purpose'));
        return;
      }
      onSubmit({ ...base, purpose: purpose.trim() });
    } else {
      if (!direction) {
        setError(t('na.direction'));
        return;
      }
      onSubmit({ ...base, direction });
    }
  };

  const heading =
    q.kind === 'who'
      ? t(tx?.direction === 'in' ? 'na.whoIn' : 'na.whoOut')
      : q.kind === 'purpose'
      ? t('na.purpose')
      : t('na.direction');

  return (
    <View testID={`question-${q.id}`}>
      <Card>
        <Text style={[type.amountLarge, { color: colors.text }]}>{money(amount)}</Text>
        {who ? (
          <Text style={[type.body, { color: colors.text }]}>{who}</Text>
        ) : null}
        {when ? (
          <Text style={[type.small, { color: colors.textMuted }]}>
            {formatDateTime(when)}
          </Text>
        ) : null}
      </Card>
      <Text style={[type.lead, styles.mt, { color: colors.text }]}>{heading}</Text>

      {q.kind === 'who' ? (
        <>
          {q.suggestions.length ? (
            <>
              <Text style={[type.small, styles.mt, { color: colors.textMuted }]}>
                {t('na.suggest')} · {t('na.suggestHint')}
              </Text>
              <View style={styles.wrap}>
                {q.suggestions.map(s => (
                  <Chip
                    key={s.person_id}
                    label={s.display_name}
                    selected={personId === s.person_id}
                    onPress={() => {
                      setPersonId(s.person_id);
                      setError(null);
                    }}
                  />
                ))}
              </View>
            </>
          ) : null}
          <Text style={[type.bodyStrong, styles.mt, { color: colors.text }]}>
            {t('na.pickPerson')}
          </Text>
          <View style={styles.wrap}>
            {(people.data ?? []).slice(0, 30).map(p => (
              <Chip
                key={p.id}
                label={p.display_name}
                selected={personId === p.id}
                onPress={() => {
                  setPersonId(personId === p.id ? null : p.id);
                  setError(null);
                }}
              />
            ))}
          </View>
          <TextField
            label={t('na.orType')}
            value={name}
            onChangeText={v => {
              setName(v);
              setPersonId(null);
              setError(null);
            }}
            placeholder={t('na.name')}
            testID="question-name"
            autoCapitalize="words"
          />
        </>
      ) : null}

      {q.kind === 'purpose' ? (
        <>
          <View style={styles.wrap}>
            {q.purposes.map(p => (
              <Chip
                key={p}
                label={t(`purpose.${p}` as StringKey)}
                selected={purpose === p}
                onPress={() => {
                  setPurpose(p);
                  setError(null);
                }}
              />
            ))}
          </View>
          <TextField
            label={t('na.purposeOwn')}
            value={purpose}
            onChangeText={v => {
              setPurpose(v);
              setError(null);
            }}
          />
        </>
      ) : null}

      {q.kind === 'direction' ? (
        <View style={styles.wrap}>
          <Chip
            label={t('na.moneyIn')}
            selected={direction === 'in'}
            onPress={() => setDirection('in')}
          />
          <Chip
            label={t('na.moneyOut')}
            selected={direction === 'out'}
            onPress={() => setDirection('out')}
          />
        </View>
      ) : null}

      {error ? (
        <Text style={[type.small, styles.mt, { color: colors.moneyOut }]}>
          {error}
        </Text>
      ) : null}
      <BigActionButton
        label={saveLabel ?? t('na.save')}
        glyph="checkCircle"
        onPress={submit}
        loading={busy}
        style={styles.mt}
        testID="question-save"
      />
      <BigActionButton
        label={t('na.skip')}
        glyph="chevronRight"
        variant="secondary"
        onPress={onSkip}
        style={styles.mtSm}
        testID="question-skip"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
});
