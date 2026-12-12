import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Category, Direction, Person, TxnKind } from '../../api/types';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  ListRow,
  LoadingSkeleton,
  Sheet,
  TextField,
} from '../../components';
import { spacing, type, useTheme } from '../../theme';
import { KIND_LABELS, KINDS_BY_DIRECTION } from '../../utils/labels';
import { ContactPickRow } from './ContactPick';
import { useCategories, usePersons } from './hooks';

export type PersonChoice =
  | { id: string; display_name: string }
  | { id: null; display_name: string };

/** Search existing people or create a new one by name. */
export function PersonPickerSheet({
  visible,
  onClose,
  onPick,
  title = 'Who was it?',
  excludeId,
  allowCreate = true,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (p: PersonChoice) => void;
  title?: string;
  excludeId?: string;
  allowCreate?: boolean;
}) {
  const [q, setQ] = useState('');
  const persons = usePersons(q.trim() || undefined);
  const { colors } = useTheme();
  const list = (persons.data ?? []).filter((p: Person) => p.id !== excludeId);
  const exact = list.some(
    p => p.display_name.toLowerCase() === q.trim().toLowerCase(),
  );
  return (
    <Sheet visible={visible} onClose={onClose} title={title} tall>
      <TextField
        value={q}
        onChangeText={setQ}
        placeholder="Search by name or UPI ID"
        left={
          <Icon
            name="search"
            size={16}
            color={colors.textMuted}
            style={styles.searchIcon}
          />
        }
        autoCapitalize="words"
      />
      {allowCreate && !q.trim() ? (
        <ContactPickRow
          onPicked={c => {
            const existing = (persons.data ?? []).find(
              p => p.display_name.toLowerCase() === c.name.toLowerCase(),
            );
            onPick(
              existing
                ? { id: existing.id, display_name: existing.display_name }
                : { id: null, display_name: c.name },
            );
          }}
        />
      ) : null}
      {allowCreate && q.trim() && !exact ? (
        <ListRow
          title={`Create "${q.trim()}"`}
          subtitle="Add as a new person"
          left={<Avatar name={q} size={40} />}
          onPress={() => {
            onPick({ id: null, display_name: q.trim() });
            setQ('');
          }}
        />
      ) : null}
      {persons.loading ? (
        <LoadingSkeleton hero={false} rows={4} />
      ) : persons.error ? (
        <ErrorState error={persons.error} onRetry={persons.reload} compact />
      ) : list.length === 0 && !q ? (
        <EmptyState
          icon="people"
          title="No people yet"
          body="Type a name above to add someone."
          compact
        />
      ) : (
        list.map(p => (
          <ListRow
            key={p.id}
            title={p.display_name}
            subtitle={p.aliases.map(a => a.value).join(' · ') || p.note}
            left={<Avatar name={p.display_name} size={40} />}
            onPress={() => {
              onPick({ id: p.id, display_name: p.display_name });
              setQ('');
            }}
          />
        ))
      )}
    </Sheet>
  );
}

export function CategoryPickerSheet({
  visible,
  onClose,
  onPick,
  allowNone,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (c: Category | null) => void;
  allowNone?: boolean;
}) {
  const cats = useCategories();
  return (
    <Sheet visible={visible} onClose={onClose} title="Category" tall>
      {allowNone ? (
        <ListRow title="No category" onPress={() => onPick(null)} />
      ) : null}
      {cats.loading ? (
        <LoadingSkeleton hero={false} rows={6} />
      ) : cats.error ? (
        <ErrorState error={cats.error} onRetry={cats.reload} compact />
      ) : (
        (cats.data ?? []).map(c => (
          <ListRow
            key={c.id}
            title={c.name}
            left={
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: c.color ?? '#8E8A83' },
                ]}
              />
            }
            onPress={() => onPick(c)}
          />
        ))
      )}
    </Sheet>
  );
}

export function KindPickerSheet({
  visible,
  onClose,
  onPick,
  direction,
  value,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (k: TxnKind) => void;
  direction: Direction;
  value?: TxnKind;
}) {
  const { colors } = useTheme();
  const help: Partial<Record<TxnKind, string>> = {
    loan_given: 'Creates an amount they owe you',
    loan_taken: 'Creates an amount you owe them',
    repayment_received: 'Reduces what they owe you (oldest loan first)',
    repayment_made: 'Reduces what you owe them (oldest loan first)',
    gift_given: 'Never counted as owed',
    gift_received: 'Never counted as owed',
    self_transfer: 'Between your own accounts — not spending',
  };
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="What kind of payment?"
      tall
    >
      {KINDS_BY_DIRECTION[direction].map(k => (
        <ListRow
          key={k}
          title={KIND_LABELS[k]}
          subtitle={help[k]}
          onPress={() => onPick(k)}
          accessibilityLabel={`${KIND_LABELS[k]}${
            value === k ? ', selected' : ''
          }`}
          right={
            value === k ? (
              <Icon name="check" size={16} color={colors.gold} />
            ) : undefined
          }
        />
      ))}
    </Sheet>
  );
}

/** Two-step confirm used for destructive actions. */
export function ConfirmSheet({
  visible,
  onClose,
  title,
  body,
  confirmLabel,
  onConfirm,
  danger,
  loading,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  danger?: boolean;
  loading?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <Text
        style={[
          type.body,
          { color: colors.textMuted, marginBottom: spacing.xl },
        ]}
      >
        {body}
      </Text>
      <Button
        label={confirmLabel}
        variant={danger ? 'danger' : 'primary'}
        onPress={onConfirm}
        loading={loading}
      />
      <Button
        label="Cancel"
        variant="ghost"
        onPress={onClose}
        style={styles.cancel}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  searchIcon: { marginRight: spacing.sm },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  cancel: { marginTop: spacing.sm },
});
