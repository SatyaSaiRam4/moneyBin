import React, { useState } from 'react';
import { Linking, Share, StyleSheet, Text, View } from 'react-native';
import type {
  ExportLink,
  PersonMerge,
  ShareLink,
} from '../../api/accuracyTypes';
import type { Person } from '../../api/types';
import {
  Badge,
  Button,
  Card,
  Icon,
  InfoNote,
  ListRow,
  SectionHeader,
  Sheet,
  SwitchRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDate, formatDateTime } from '../../utils/date';
import { ConfirmSheet } from '../shared/Pickers';

/**
 * Person detail additions: merge history with Undo (B05), settlement share links (B11)
 * and the PDF report with redaction options (B10).
 */
export function PersonAccuracySection({
  person,
  range,
}: {
  person: Person;
  range: { from?: string; to?: string };
}) {
  const merges = useQuery(a => a.listPersonMerges(person.id), [person.id]);
  const links = useQuery(a => a.listShareLinks(person.id), [person.id]);
  const [reportOpen, setReportOpen] = useState(false);
  return (
    <>
      {merges.data?.length ? (
        <MergedFrom person={person} merges={merges.data} />
      ) : null}
      <Settlement person={person} links={links.data ?? []} />
      <SectionHeader title="Report" />
      <Button
        label="PDF report…"
        variant="outline"
        onPress={() => setReportOpen(true)}
        accessibilityHint="Choose what to include, then open or share the PDF"
      />
      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        person={person}
        range={range}
      />
    </>
  );
}

function MergedFrom({
  person,
  merges,
}: {
  person: Person;
  merges: PersonMerge[];
}) {
  const mutate = useMutate();
  const nav = useNav();
  const { colors } = useTheme();
  const [undo, setUndo] = useState<PersonMerge | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <SectionHeader title="Merged from…" />
      <Card padded={false} style={styles.list}>
        {merges.map((m, i) => (
          <ListRow
            key={m.id}
            title={m.merged_name ?? 'Another person'}
            subtitle={`Merged ${formatDate(m.created_at)} · ${
              m.moved_transaction_count
            } payment${m.moved_transaction_count === 1 ? '' : 's'}${
              m.moved_obligation_count
                ? ` · ${m.moved_obligation_count} loan${
                    m.moved_obligation_count === 1 ? '' : 's'
                  }`
                : ''
            }`}
            divider={i < merges.length - 1}
            right={
              <Button
                label="Undo"
                size="sm"
                variant="outline"
                onPress={() => setUndo(m)}
                accessibilityHint={`Separates ${m.merged_name} from ${person.display_name} again`}
              />
            }
          />
        ))}
      </Card>
      <Text style={[type.caption, styles.mtXs, { color: colors.textFaint }]}>
        Undo restores the other person with their aliases, payments and loans.
      </Text>
      <ConfirmSheet
        visible={!!undo}
        onClose={() => setUndo(null)}
        title={`Separate ${undo?.merged_name ?? 'this person'}?`}
        body={`Payments and loans that came from ${
          undo?.merged_name ?? 'them'
        } move back to them. Changes you made to those payments since are kept.`}
        confirmLabel="Undo merge"
        loading={busy}
        onConfirm={async () => {
          if (!undo) {
            return;
          }
          setBusy(true);
          const r = await mutate(a => a.unmergePerson(person.id, undo.id), {
            success: `${undo.merged_name ?? 'Person'} restored`,
          });
          setBusy(false);
          setUndo(null);
          if (r) {
            nav.push('PersonDetail', { id: r.restored_person_id });
          }
        }}
      />
    </>
  );
}

function Settlement({ person, links }: { person: Person; links: ShareLink[] }) {
  const api = useApi();
  const mutate = useMutate();
  const { show } = useToast();
  const { colors } = useTheme();
  const [creating, setCreating] = useState(false);
  const active = links.filter(l => l.state === 'active');
  const answered = links.find(l => l.response);

  const share = async () => {
    setCreating(true);
    try {
      const l = await api.createShareLink(person.id);
      const url = l.url ?? (l.path ? api.absoluteUrl(l.path) : null);
      if (!url) {
        throw new Error('Could not create a link');
      }
      await Share.share({
        title: 'Settlement summary',
        message: `Here’s our settlement summary on MoneyTrack — please Confirm or Dispute (no sign-in needed, valid 7 days): ${url}`,
      });
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <SectionHeader title="Settle up" />
      <Card>
        <Text style={[type.body, { color: colors.text }]}>
          Send {person.display_name} a private, read-only summary of what’s
          owed. They can confirm or dispute it without an account.
        </Text>
        {answered ? (
          <View style={styles.mtSm}>
            <Badge
              label={
                answered.response === 'confirmed'
                  ? `✓ Confirmed by ${person.display_name}`
                  : `! Disputed by ${person.display_name}`
              }
              tone={answered.response === 'confirmed' ? 'in' : 'warning'}
            />
            {answered.response_note ? (
              <Text
                style={[type.small, styles.mtXs, { color: colors.textMuted }]}
              >
                “{answered.response_note}”
              </Text>
            ) : null}
          </View>
        ) : null}
        <Button
          label="Share settlement link"
          onPress={share}
          loading={creating}
          style={styles.mtL}
          accessibilityHint="Creates a link valid for 7 days and opens the share sheet"
        />
        {active.map(l => (
          <View
            key={l.id}
            style={[styles.linkRow, { borderColor: colors.border }]}
          >
            <Icon name="swap" size={14} color={colors.textMuted} />
            <Text
              style={[type.caption, styles.flex, { color: colors.textMuted }]}
            >
              Link active until {formatDateTime(l.expires_at)}
              {l.response ? ` · ${l.response}` : ''}
            </Text>
            <Button
              label="Revoke"
              size="sm"
              variant="ghost"
              onPress={() =>
                mutate(a => a.revokeShareLink(l.id), {
                  success: 'Link switched off',
                })
              }
              accessibilityHint="The link stops working immediately"
            />
          </View>
        ))}
      </Card>
    </>
  );
}

function ReportSheet({
  visible,
  onClose,
  person,
  range,
}: {
  visible: boolean;
  onClose: () => void;
  person: Person;
  range: { from?: string; to?: string };
}) {
  const api = useApi();
  const { show } = useToast();
  const { colors } = useTheme();
  const [hideNotes, setHideNotes] = useState(false);
  const [hideGifts, setHideGifts] = useState(false);
  const [busy, setBusy] = useState<'open' | 'share' | null>(null);
  const [made, setMade] = useState<ExportLink | null>(null);

  const includes = [
    'Name, period and totals (sent, received, net, outstanding)',
    'Loans & dues with settled and outstanding amounts',
    'Payment history — dates, types and amounts',
    'UPI IDs masked (sa****@okaxis); references never printed',
    hideNotes ? 'Notes hidden' : 'Notes included',
    hideGifts
      ? 'Gift amounts hidden and left out of totals'
      : 'Gift amounts shown',
  ];

  const go = async (mode: 'open' | 'share') => {
    setBusy(mode);
    try {
      const l = await api.createPersonReport(person.id, {
        hide_notes: hideNotes,
        hide_gift_amounts: hideGifts,
        ...range,
      });
      setMade(l);
      const url = l.path ? api.absoluteUrl(l.path) : null;
      if (!url) {
        return; // demo mode: explained below
      }
      if (mode === 'open') {
        await Linking.openURL(url);
      } else {
        await Share.share({
          title: l.filename,
          message: `${person.display_name} — MoneyTrack report (link valid 10 minutes): ${url}`,
        });
      }
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="PDF report"
      subtitle={person.display_name}
      footer={
        <View style={styles.row}>
          <Button
            label="Open PDF"
            style={styles.flex}
            loading={busy === 'open'}
            onPress={() => go('open')}
          />
          <View style={styles.gap} />
          <Button
            label="Share"
            variant="outline"
            style={styles.flex}
            loading={busy === 'share'}
            onPress={() => go('share')}
          />
        </View>
      }
    >
      <SwitchRow
        title="Hide notes"
        subtitle="Leave your private notes out"
        value={hideNotes}
        onValueChange={setHideNotes}
      />
      <SwitchRow
        title="Hide gift amounts"
        subtitle="Gifts show as “hidden” and aren’t totalled"
        value={hideGifts}
        onValueChange={setHideGifts}
      />
      <Text style={[type.label, styles.mtL, { color: colors.gold }]}>
        WHAT’S INCLUDED
      </Text>
      {includes.map(line => (
        <View key={line} style={styles.incRow}>
          <Icon name="check" size={12} color={colors.gold} />
          <Text style={[type.small, styles.flex, { color: colors.text }]}>
            {line}
          </Text>
        </View>
      ))}
      {made && !made.path ? (
        <View style={styles.mtSm}>
          <InfoNote
            tone="warning"
            text="Demo mode can’t generate PDFs. Sign in to create a real report."
          />
        </View>
      ) : (
        <Text style={[type.caption, styles.mtSm, { color: colors.textFaint }]}>
          The download link works for 10 minutes and needs no sign-in, so share
          it only with people you trust.
        </Text>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.lg },
  mtXs: { marginTop: spacing.xs },
  mtSm: { marginTop: spacing.sm },
  mtL: { marginTop: spacing.lg },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  gap: { width: spacing.sm },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  incRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
