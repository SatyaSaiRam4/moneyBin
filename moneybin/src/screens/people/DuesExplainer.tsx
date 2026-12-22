/**
 * To get / To give, explained once and everywhere the same way:
 *  - To get = money someone owes you (green, arrow in)   - To give = money you owe someone (red, arrow out)
 *  - SMS / app payments are saved as Got / Paid by themselves, but never become a due by themselves.
 *  - A due comes from you ("Add due"), from Maya ("Ravi borrowed 500") or from a loan payment.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Obligation } from '../../api/types';
import { Icon, IconTile, Sheet, Tag } from '../../components';
import type { StringKey } from '../../i18n';
import { usePrefs } from '../../state/PrefsContext';
import { spacing, type, useTheme } from '../../theme';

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

/** The short grey-line version: "from you" / "from Maya" / "loan payment". */
export function dueFromKey(
  o: Pick<Obligation, 'category' | 'origin_transaction_id'>,
): StringKey {
  const k = dueSourceKey(o);
  return k === 'v6s.src.loan' ? 'dd.src.loan' : k === 'v6s.src.maya' ? 'dd.src.maya' : 'dd.src.you';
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

/**
 * ONE compact strip with two small tone chips side by side: "To get ₹X" (green) and "To give ₹Y"
 * (red). Used on Dues, the People tab and a person's page (height 48, never a big card).
 */
export function DueChips({
  get,
  give,
  money,
  onGet,
  onGive,
  ids = ['dues-chip-get', 'dues-chip-give'],
}: {
  get: number;
  give: number;
  money: (paise: number) => string;
  onGet?: () => void;
  onGive?: () => void;
  ids?: [string, string];
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const chip = (
    side: 'in' | 'out',
    amount: number,
    onPress: (() => void) | undefined,
    id: string,
  ) => {
    const c = side === 'in' ? colors.moneyIn : colors.moneyOut;
    return (
      <Pressable
        key={id}
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : 'text'}
        accessibilityLabel={`${t(side === 'in' ? 'v6s.tag.get.a' : 'v6s.tag.give.a')} ${money(amount)}`}
        testID={id}
        style={[
          styles.chip,
          { backgroundColor: side === 'in' ? colors.moneyInBg : colors.moneyOutBg },
        ]}
      >
        <Icon name={side === 'in' ? 'arrowIn' : 'arrowOut'} size={16} color={c} />
        <Text style={[type.caption, styles.chipLabel, { color: c }]} numberOfLines={1}>
          {t(side === 'in' ? 'v6s.tag.get.a' : 'v6s.tag.give.a')}
        </Text>
        <Text style={[type.bodyStrong, { color: c }]} numberOfLines={1}>
          {money(amount)}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={styles.chips} testID="due-chips">
      {chip('in', get, onGet, ids[0])}
      {chip('out', give, onGive, ids[1])}
    </View>
  );
}

/** One muted line + a small "i" that opens the full "How this works" sheet. */
export function DueInfoLine({
  line = 'dd.line',
  testID = 'dues-how',
}: {
  line?: StringKey;
  testID?: string;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t('v6s.due.link')}
        style={styles.infoLine}
        testID={testID}
      >
        <Text style={[type.caption, styles.howText, { color: colors.textMuted }]} numberOfLines={2}>
          {t(line)}
        </Text>
        <Icon name="info" size={16} color={colors.accent} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={t('v6s.due.title')}>
        <DuesExplainerBody />
      </Sheet>
    </>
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
  chips: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  chipLabel: { flex: 1, fontWeight: '700' },
  infoLine: { flexDirection: 'row', alignItems: 'center', minHeight: 32, marginTop: spacing.xs },
  def: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  defText: { flex: 1, marginLeft: spacing.md },
  para: { marginTop: spacing.sm },
  how: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md },
  howText: { marginLeft: spacing.xs, flexShrink: 1 },
  hint: { flexDirection: 'row', alignItems: 'center', marginVertical: spacing.xs },
});
