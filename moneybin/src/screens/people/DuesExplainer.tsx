/**
 * To get / To give, explained once and everywhere the same way:
 *  - To get = money someone owes you (green, arrow in)   - To give = money you owe someone (red, arrow out)
 *  - SMS / app payments are saved as Got / Paid by themselves, but never become a due by themselves.
 *  - A due comes from you ("Add due"), from Maya ("Ravi borrowed 500") or from a loan payment.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Obligation } from '../../api/types';
import { Card, Icon, IconTile, Sheet, Tag } from '../../components';
import type { StringKey } from '../../i18n';
import { usePrefs } from '../../state/PrefsContext';
import { spacing, type, useTheme } from '../../theme';

export const DUES_GUIDE_KEY = 'dues-explainer';

/** Where a due came from, in the user's words: "added by you" / "from Maya" / "from a loan payment". */
export function dueSourceKey(
  o: Pick<Obligation, 'category' | 'origin_transaction_id'>,
): StringKey {
  const cat = (o.category ?? '').toLowerCase();
  if (cat.includes('loan') || cat.includes('emi')) {
    return 'v6s.src.loan';
  }
  return o.origin_transaction_id ? 'v6s.src.maya' : 'v6s.src.you';
}

/** The four plain lines: two definitions, what is automatic, and how a due is made. */
export function DuesExplainerBody() {
  const { t } = usePrefs();
  const { colors } = useTheme();
  return (
    <View testID="dues-explainer-body">
      <View style={styles.def}>
        <IconTile icon="arrowIn" tone="in" />
        <Text style={[type.bodyStrong, styles.defText, { color: colors.text }]}>
          {t('v6s.due.get')}
        </Text>
      </View>
      <View style={styles.def}>
        <IconTile icon="arrowOut" tone="out" />
        <Text style={[type.bodyStrong, styles.defText, { color: colors.text }]}>
          {t('v6s.due.give')}
        </Text>
      </View>
      <Text style={[type.body, styles.para, { color: colors.textMuted }]}>
        {t('v6s.due.auto')}
      </Text>
      <Text style={[type.body, styles.para, { color: colors.text }]}>
        {t('v6s.due.how')}
      </Text>
    </View>
  );
}

/** A tiny labelled "How this works" row that opens the same text in a sheet. */
export function HowThisWorks({ testID = 'dues-how' }: { testID?: string }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t('v6s.due.link')}
        style={styles.how}
        testID={testID}
      >
        <Icon name="info" size={16} color={colors.accent} />
        <Text style={[type.caption, styles.howText, { color: colors.accent }]}>
          {t('v6s.due.link')}
        </Text>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('v6s.due.title')}>
        <DuesExplainerBody />
      </Sheet>
    </>
  );
}

/** Compact card at the top of Dues; "Got it" hides it for good (the row above stays). */
export function DuesExplainerCard() {
  const { t, prefs, update } = usePrefs();
  const { colors } = useTheme();
  if (prefs.seenGuides.includes(DUES_GUIDE_KEY)) {
    return null;
  }
  return (
    <View testID="dues-explainer">
    <Card style={styles.card}>
      <View style={styles.head}>
        <IconTile icon="info" tone="info" />
        <Text style={[type.bodyStrong, styles.defText, { color: colors.text }]}>
          {t('v6s.due.title')}
        </Text>
      </View>
      <DuesExplainerBody />
      <Pressable
        onPress={() =>
          update({ seenGuides: [...prefs.seenGuides, DUES_GUIDE_KEY] })
        }
        accessibilityRole="button"
        accessibilityLabel={t('v6s.due.gotIt')}
        style={styles.gotIt}
        testID="dues-explainer-ok"
      >
        <Text style={[type.button, { color: colors.accent }]}>
          {t('v6s.due.gotIt')}
        </Text>
      </Pressable>
    </Card>
    </View>
  );
}

/** One quiet line saying where a due can come from (Home quick action, People tab). */
export function DueSourceHint({ testID = 'due-hint' }: { testID?: string }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  return (
    <View style={styles.hint} testID={testID}>
      <Icon name="info" size={14} color={colors.textMuted} />
      <Text style={[type.caption, styles.howText, { color: colors.textMuted }]}>
        {t('v6s.due.line')}
      </Text>
    </View>
  );
}

/** Small tinted source chip under a due: "added by you". */
export function DueSourceTag({
  o,
}: {
  o: Pick<Obligation, 'category' | 'origin_transaction_id'>;
}) {
  const { t } = usePrefs();
  return <Tag tone="neutral" label={t(dueSourceKey(o))} />;
}

const styles = StyleSheet.create({
  card: { marginTop: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  def: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  defText: { flex: 1, marginLeft: spacing.md },
  para: { marginTop: spacing.sm },
  gotIt: { alignSelf: 'flex-end', paddingVertical: spacing.sm, marginTop: spacing.sm },
  how: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md },
  howText: { marginLeft: spacing.xs, flexShrink: 1 },
  hint: { flexDirection: 'row', alignItems: 'center', marginVertical: spacing.sm },
});
