import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AccountFilter } from '../../api/reportsApi';
import {
  Row,
  Section,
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
import type { IconName } from '../../components';
import { DownloadSheet } from './DownloadSheet';
import { FilterBar } from './ReportFilters';
import { SavingsTab } from './SavingsTab';
import { SpendingTab } from './SpendingTab';
import { THIS_MONTH, type RangeSel } from './logic';

type Tab = 'save' | 'spent';

/** Less-used things, hidden from the main screens but still one tap away (see FEATURE_INVENTORY_V3_REPORTS.md). */
export const MORE_TOOLS: {
  route: RouteName;
  icon: IconName;
  title: StringKey;
}[] = [
  { route: 'Regular', icon: 'calendar', title: 'v5.r.title' },
  { route: 'Refunds', icon: 'swap', title: 'rep.more.refunds' },
  { route: 'PlanningSettings', icon: 'filter', title: 'rep.more.rules' },
  { route: 'SafeToSpend', icon: 'plan', title: 'rep.more.safe' },
  { route: 'EmergencyFund', icon: 'alert', title: 'rep.more.fund' },
  { route: 'NetWorth', icon: 'bank', title: 'rep.more.worth' },
  { route: 'Forecast', icon: 'calendar', title: 'rep.more.last' },
  { route: 'ComparePeriods', icon: 'swap', title: 'rep.more.compare' },
  { route: 'AnnualSummary', icon: 'calendar', title: 'rep.more.year' },
  { route: 'MoneyLeaks', icon: 'receipt', title: 'rep.more.leaks' },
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
        <Section>
          {MORE_TOOLS.map(m => (
            <Row
              key={m.route}
              icon={m.icon}
              title={t(m.title)}
              onPress={() => {
                setMore(false);
                (nav.push as (n: RouteName) => void)(m.route);
              }}
              testID={`rep-more-${m.route}`}
            />
          ))}
        </Section>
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
