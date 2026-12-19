import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AccountFilter } from '../../api/reportsApi';
import {
  ListRow,
  Screen,
  SegmentedControl,
  Sheet,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import type { RouteName } from '../../navigation/routes';
import { useT } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { spacing } from '../../theme';
import { DownloadSheet } from './DownloadSheet';
import { FilterBar } from './ReportFilters';
import { SavingsTab } from './SavingsTab';
import { SpendingTab } from './SpendingTab';
import { THIS_MONTH, type RangeSel } from './logic';

type Tab = 'save' | 'spent';

/** Less-used things, hidden from the main screens but still one tap away (see FEATURE_INVENTORY_V3_REPORTS.md). */
export const MORE_TOOLS: { route: RouteName; glyph: string; title: StringKey; sub?: StringKey }[] = [
  { route: 'Refunds', glyph: '↩️', title: 'rep.more.refunds', sub: 'plan.tile.refundsNone' },
  { route: 'PlanningSettings', glyph: '🏷️', title: 'rep.more.rules', sub: 'rep.more.rulesSub' },
  { route: 'SafeToSpend', glyph: '🧮', title: 'rep.more.safe', sub: 'rep.more.safeSub' },
  { route: 'EmergencyFund', glyph: '🛟', title: 'rep.more.fund' },
  { route: 'NetWorth', glyph: '🏠', title: 'rep.more.worth' },
  { route: 'Forecast', glyph: '🔮', title: 'rep.more.last' },
  { route: 'ComparePeriods', glyph: '⚖️', title: 'rep.more.compare' },
  { route: 'AnnualSummary', glyph: '🗓', title: 'rep.more.year' },
  { route: 'MoneyLeaks', glyph: '☕', title: 'rep.more.leaks' },
];

export function ReportsScreen() {
  const t = useT();
  const nav = useNav();
  const [tab, setTab] = useState<Tab>('save');
  const [range, setRange] = useState<RangeSel>(THIS_MONTH);
  const [account, setAccount] = useState<AccountFilter>('all');
  const [download, setDownload] = useState(false);
  const [more, setMore] = useState(false);
  const accounts = useQuery(api => api.listAccounts(), []);

  return (
    <Screen
      title={t('rep.title')}
      refreshing={accounts.refreshing}
      onRefresh={accounts.refetch}
      right={
        <View style={styles.headBtns}>
          <Pressable
            onPress={() => setDownload(true)}
            accessibilityRole="button"
            accessibilityLabel={t('rep.dl.button')}
            style={styles.headBtn}
            testID="rep-download"
          >
            <Text style={styles.headGlyph} allowFontScaling={false}>
              ⬇
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMore(true)}
            accessibilityRole="button"
            accessibilityLabel={t('rep.more')}
            style={styles.headBtn}
            testID="rep-more"
          >
            <Text style={styles.headGlyph} allowFontScaling={false}>
              ⋯
            </Text>
          </Pressable>
        </View>
      }
    >
      <SegmentedControl
        options={[
          { value: 'save', label: t('rep.tab.save') },
          { value: 'spent', label: t('rep.tab.spent') },
        ]}
        value={tab}
        onChange={setTab}
        accessibilityLabel={t('rep.tabA11y')}
      />
      <View style={styles.filters}>
        <FilterBar
          range={range}
          onRange={setRange}
          account={account}
          onAccount={setAccount}
          accounts={accounts.data ?? []}
        />
      </View>

      {tab === 'save' ? (
        <SavingsTab range={range} account={account} />
      ) : (
        <SpendingTab range={range} onRange={setRange} account={account} />
      )}

      <DownloadSheet
        visible={download}
        onClose={() => setDownload(false)}
        initialRange={range}
      />
      <Sheet
        visible={more}
        onClose={() => setMore(false)}
        title={t('rep.more')}
        tall
      >
        {MORE_TOOLS.map(m => (
          <ListRow
            key={m.route}
            title={`${m.glyph} ${t(m.title)}`}
            chevron
            onPress={() => {
              setMore(false);
              (nav.push as (n: RouteName) => void)(m.route);
            }}
            accessibilityLabel={t(m.title)}
          />
        ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { marginVertical: spacing.md },
  headBtns: { flexDirection: 'row' },
  headBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headGlyph: { fontSize: 22, lineHeight: 26 },
});
