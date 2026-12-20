import React, { useState } from 'react';
import { Linking, Share, StyleSheet, Text, View } from 'react-native';
import type { ExportLink, PersonMerge } from '../../api/accuracyTypes';
import type { Person } from '../../api/types';
import {
  Badge,
  BigActionButton,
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
import { useT } from '../../state/PrefsContext';
import { useApi } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDate, formatDateTime } from '../../utils/date';
import { ConfirmSheet } from '../shared/Pickers';

/**
 * Person detail additions: merge history with Undo (B05), "paid back" share links (B11)
 * and the PDF report with redaction options (B10). Person detail places each part where it
 * fits (report button sits behind "More options"); PersonAccuracySection renders all three.
 */
export function PersonAccuracySection({
  person,
  range,
}: {
  person: Person;
  range: { from?: string; to?: string };
}) {
  const t = useT();
  return (
    <>
      <PersonMergeHistory person={person} />
      <PaidBackLinkCard person={person} />
      <SectionHeader title={t('pacc.report')} />
      <PersonReportButton person={person} range={range} />
    </>
  );
}

/** "Joined into this person" list with "Separate again" (only shown when there were merges). */
export function PersonMergeHistory({ person }: { person: Person }) {
  const merges = useQuery(a => a.listPersonMerges(person.id), [person.id]);
  if (!merges.data?.length) {
    return null;
  }
  return <MergedFrom person={person} merges={merges.data} />;
}

function MergedFrom({
  person,
  merges,
}: {
  person: Person;
  merges: PersonMerge[];
}) {
  const t = useT();
  const mutate = useMutate();
  const nav = useNav();
  const { colors } = useTheme();
  const [undo, setUndo] = useState<PersonMerge | null>(null);
  const [busy, setBusy] = useState(false);
  const another = t('pa.another');
  return (
    <>
      <SectionHeader title={t('pa.mergedTitle')} />
      <Card padded={false} style={styles.list}>
        {merges.map((m, i) => {
          const moved = t(
            m.moved_transaction_count === 1 ? 'pa.moved1' : 'pa.movedN',
            { n: m.moved_transaction_count },
          );
          const loans = m.moved_obligation_count
            ? ` · ${t(
                m.moved_obligation_count === 1 ? 'pa.loans1' : 'pa.loansN',
                { n: m.moved_obligation_count },
              )}`
            : '';
          return (
            <ListRow
              key={m.id}
              title={m.merged_name ?? another}
              subtitle={`${t('pa.joinedOn', {
                date: formatDate(m.created_at),
              })} · ${moved}${loans}`}
              divider={i < merges.length - 1}
              right={
                <Button
                  label={t('pa.separate')}
                  size="sm"
                  variant="outline"
                  onPress={() => setUndo(m)}
                  accessibilityHint={t('pa.separateHint', {
                    other: m.merged_name ?? another,
                    name: person.display_name,
                  })}
                />
              }
            />
          );
        })}
      </Card>
      <Text style={[type.caption, styles.mtXs, { color: colors.textFaint }]}>
        {t('pa.separateNote')}
      </Text>
      <ConfirmSheet
        visible={!!undo}
        onClose={() => setUndo(null)}
        title={t('pa.separateTitle', { other: undo?.merged_name ?? another })}
        body={t('pa.separateBody', { other: undo?.merged_name ?? another })}
        confirmLabel={t('pa.separate')}
        loading={busy}
        onConfirm={async () => {
          if (!undo) {
            return;
          }
          setBusy(true);
          const r = await mutate(a => a.unmergePerson(person.id, undo.id), {
            success: t('pa.restored', { other: undo.merged_name ?? another }),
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

/** Send the person a private link so they can agree (or not) with what is owed. */
export function PaidBackLinkCard({ person }: { person: Person }) {
  const t = useT();
  const api = useApi();
  const mutate = useMutate();
  const { show } = useToast();
  const { colors } = useTheme();
  const linksQ = useQuery(a => a.listShareLinks(person.id), [person.id]);
  const links = linksQ.data ?? [];
  const [creating, setCreating] = useState(false);
  const active = links.filter(l => l.state === 'active');
  const answered = links.find(l => l.response);
  const name = person.display_name;

  const share = async () => {
    setCreating(true);
    try {
      const l = await api.createShareLink(person.id);
      const url = l.url ?? (l.path ? api.absoluteUrl(l.path) : null);
      if (!url) {
        throw new Error(t('pa.linkFailed'));
      }
      await Share.share({
        title: t('pa.shareTitle'),
        message: t('pa.shareMessage', { url }),
      });
    } catch (e) {
      show({ message: errorMessage(e), tone: 'error' });
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <SectionHeader title={t('pa.linkTitle', { name })} />
      <Card>
        <Text style={[type.body, { color: colors.text }]}>
          {t('pa.linkBody', { name })}
        </Text>
        {answered ? (
          <View style={styles.mtSm}>
            <Badge
              label={
                answered.response === 'confirmed'
                  ? t('pa.agreed', { name })
                  : t('pa.notAgreed', { name })
              }
              tone={answered.response === 'confirmed' ? 'in' : 'warning'}
            />
            {answered.response_note ? (
              <Text
                style={[type.body, styles.mtXs, { color: colors.textMuted }]}
              >
                “{answered.response_note}”
              </Text>
            ) : null}
          </View>
        ) : null}
        <BigActionButton
          glyph="upload"
          label={t('pa.shareBtn')}
          hint={t('pa.shareHint')}
          variant="secondary"
          onPress={share}
          loading={creating}
          style={styles.mtL}
          testID="person-share-link"
        />
        {active.map(l => (
          <View
            key={l.id}
            style={[styles.linkRow, { borderColor: colors.border }]}
          >
            <Icon name="swap" size={14} color={colors.textMuted} />
            <Text style={[type.body, styles.flex, { color: colors.textMuted }]}>
              {t('pa.linkUntil', { date: formatDateTime(l.expires_at) })}
              {l.response
                ? ` · ${
                    l.response === 'confirmed'
                      ? t('pa.respAgreed')
                      : t('pa.respNotAgreed')
                  }`
                : ''}
            </Text>
            <Button
              label={t('pa.stopLink')}
              size="sm"
              variant="outline"
              onPress={() =>
                mutate(a => a.revokeShareLink(l.id), {
                  success: t('pa.linkStopped'),
                })
              }
              accessibilityHint={t('pa.stopLinkHint')}
            />
          </View>
        ))}
      </Card>
    </>
  );
}

/** "📄 PDF report" button + the sheet with what to include. */
export function PersonReportButton({
  person,
  range,
}: {
  person: Person;
  range: { from?: string; to?: string };
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        label={t('pa.pdfBtn')}
        variant="outline"
        onPress={() => setOpen(true)}
        accessibilityHint={t('pa.pdfHint')}
        testID="person-pdf"
      />
      <ReportSheet
        visible={open}
        onClose={() => setOpen(false)}
        person={person}
        range={range}
      />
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
  const t = useT();
  const api = useApi();
  const { show } = useToast();
  const { colors } = useTheme();
  const [hideNotes, setHideNotes] = useState(false);
  const [hideGifts, setHideGifts] = useState(false);
  const [busy, setBusy] = useState<'open' | 'share' | null>(null);
  const [made, setMade] = useState<ExportLink | null>(null);

  const includes = [
    t('pa.inc.1'),
    t('pa.inc.2'),
    t('pa.inc.3'),
    t('pa.inc.4'),
    hideNotes ? t('pa.inc.notesHidden') : t('pa.inc.notesShown'),
    hideGifts ? t('pa.inc.giftsHidden') : t('pa.inc.giftsShown'),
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
          message: t('pa.pdfShareMessage', { name: person.display_name, url }),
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
      title={t('pa.pdfTitle')}
      subtitle={person.display_name}
      footer={
        <View style={styles.row}>
          <BigActionButton
            glyph="receipt"
            label={t('pa.pdfOpen')}
            style={styles.flex}
            loading={busy === 'open'}
            onPress={() => go('open')}
            testID="pdf-open"
          />
          <View style={styles.gap} />
          <BigActionButton
            glyph="upload"
            label={t('pa.pdfShare')}
            variant="secondary"
            style={styles.flex}
            loading={busy === 'share'}
            onPress={() => go('share')}
            testID="pdf-share"
          />
        </View>
      }
    >
      <SwitchRow
        title={t('pa.hideNotes')}
        subtitle={t('pa.hideNotesSub')}
        value={hideNotes}
        onValueChange={setHideNotes}
      />
      <SwitchRow
        title={t('pa.hideGifts')}
        subtitle={t('pa.hideGiftsSub')}
        value={hideGifts}
        onValueChange={setHideGifts}
      />
      <Text style={[type.bodyStrong, styles.mtL, { color: colors.gold }]}>
        {t('pa.included')}
      </Text>
      {includes.map(line => (
        <View key={line} style={styles.incRow}>
          <Icon name="check" size={14} color={colors.gold} />
          <Text style={[type.body, styles.flex, { color: colors.text }]}>
            {line}
          </Text>
        </View>
      ))}
      {made && !made.path ? (
        <View style={styles.mtSm}>
          <InfoNote tone="warning" text={t('pa.pdfDemo')} />
        </View>
      ) : (
        <Text style={[type.caption, styles.mtSm, { color: colors.textFaint }]}>
          {t('pa.pdfLinkNote')}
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
