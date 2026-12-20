import { BRAND } from '../../theme/brand';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Category, Direction, Person, TxnKind } from '../../api/types';
import {
  Avatar,
  BigActionButton,
  ErrorState,
  Icon,
  ListRow,
  LoadingSkeleton,
  PlainEmptyState,
  Sheet,
  TextField,
} from '../../components';
import { spacing, type, useTheme } from '../../theme';
import { KINDS_BY_DIRECTION } from '../../utils/labels';
import { useT } from '../../state/PrefsContext';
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
  title,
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
  const tr = useT();
  const [q, setQ] = useState('');
  const persons = usePersons(q.trim() || undefined);
  const { colors } = useTheme();
  const list = (persons.data ?? []).filter((p: Person) => p.id !== excludeId);
  const exact = list.some(
    p => p.display_name.toLowerCase() === q.trim().toLowerCase(),
  );
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title ?? tr('pick.person.title')}
      subtitle={tr('pick.person.sub')}
      tall
    >
      <TextField
        label={tr('pick.person.searchLabel')}
        value={q}
        onChangeText={setQ}
        placeholder={tr('pick.person.search')}
        testID="pick-person-search"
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
          title={tr('pick.person.create', { name: q.trim() })}
          subtitle={tr('pick.person.createSub')}
          left={<Avatar name={q} size={40} />}
          accessibilityLabel={`${tr('pick.person.create', {
            name: q.trim(),
          })}. ${tr('pick.person.createSub')}`}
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
        <PlainEmptyState
          glyph="user"
          title={tr('pick.person.none')}
          body={tr('pick.person.noneBody')}
        />
      ) : (
        list.map(p => (
          <ListRow
            key={p.id}
            title={p.display_name}
            subtitle={p.aliases.map(a => a.value).join(' · ') || p.note}
            left={<Avatar name={p.display_name} size={40} />}
            accessibilityLabel={tr('pick.person.rowA11y', {
              name: p.display_name,
            })}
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
  const tr = useT();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={tr('pick.category.title')}
      subtitle={tr('pick.category.sub')}
      tall
    >
      {allowNone ? (
        <ListRow
          title={`— ${tr('pick.category.none')}`}
          onPress={() => onPick(null)}
          accessibilityLabel={tr('pick.category.none')}
        />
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
                  { backgroundColor: c.color ?? BRAND.neutralSwatch },
                ]}
              />
            }
            onPress={() => onPick(c)}
            accessibilityLabel={tr('pick.category.rowA11y', { name: c.name })}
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
  const tr = useT();
  const help: Partial<Record<TxnKind, string>> = {
    loan_given: tr('pick.kind.help.loan_given'),
    loan_taken: tr('pick.kind.help.loan_taken'),
    repayment_received: tr('pick.kind.help.repayment_received'),
    repayment_made: tr('pick.kind.help.repayment_made'),
    gift_given: tr('pick.kind.help.gift'),
    gift_received: tr('pick.kind.help.gift'),
    self_transfer: tr('pick.kind.help.self_transfer'),
  };
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={tr('pick.kind.title')}
      subtitle={tr('pick.kind.sub')}
      tall
    >
      {KINDS_BY_DIRECTION[direction].map(k => (
        <ListRow
          key={k}
          title={tr(`ui.kind.${k}`)}
          subtitle={help[k]}
          onPress={() => onPick(k)}
          accessibilityLabel={`${tr(`ui.kind.${k}`)}${
            value === k ? `, ${tr('onb.selected')}` : ''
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

/** Plain two-step confirm used for destructive actions: big "yes" + big "✕ Cancel". */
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
  const tr = useT();
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <Text
        style={[
          type.lead,
          { color: colors.text, marginBottom: spacing.xl },
        ]}
      >
        {body}
      </Text>
      <BigActionButton
        label={confirmLabel}
        variant={danger ? 'danger' : 'primary'}
        onPress={onConfirm}
        loading={loading}
        testID="confirm-yes"
      />
      <BigActionButton
        glyph="close"
        label={tr('pick.confirm.cancel')}
        variant="secondary"
        onPress={onClose}
        style={styles.cancel}
        testID="confirm-cancel"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  searchIcon: { marginRight: spacing.sm },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  cancel: { marginTop: spacing.sm },
});
