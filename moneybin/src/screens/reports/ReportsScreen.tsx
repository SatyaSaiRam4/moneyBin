import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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
import { spacing, useTheme } from '../../theme';
import { Icon, type IconName } from '../../components';
import { DownloadSheet } from './DownloadSheet';
import { FilterBar } from './ReportFilters';
import { SavingsTab } from './SavingsTab';
import { SpendingTab } from './SpendingTab';
import { THIS_MONTH, type RangeSel } from './logic';

type Tab = 'save' | 'spent';

/** Less-used things, hidden from the main screens but still one tap away (see FEATURE_INVENTORY_V3_REPORTS.md). */
export const MORE_TOOLS: {
  route: RouteName;
  tone: 'warn' | 'teal' | 'slate' | 'in' | 'rose' | 'info' | 'violet' | 'gold' | 'out';
  icon: IconName;
  title: StringKey;
}[] = [
  { route: 'Regular', tone: 'warn', icon: 'calendar', title: 'v5.r.title' },
  { route: 'Refunds', tone: 'teal', icon: 'swap', title: 'rep.more.refunds' },
  { route: 'PlanningSettings', tone: 'slate', icon: 'filter', title: 'rep.more.rules' },
  { route: 'SafeToSpend', tone: 'in', icon: 'goal', title: 'rep.more.safe' },
  { route: 'EmergencyFund', tone: 'rose', icon: 'shield', title: 'rep.more.fund' },
  { route: 'NetWorth', tone: 'info', icon: 'wallet', title: 'rep.more.worth' },
  { route: 'Forecast', tone: 'violet', icon: 'clock', title: 'rep.more.last' },
  { route: 'ComparePeriods', tone: 'teal', icon: 'chart', title: 'rep.more.compare' },
  { route: 'AnnualSummary', tone: 'gold', icon: 'calendar', title: 'rep.more.year' },
  { route: 'MoneyLeaks', tone: 'out', icon: 'search', title: 'rep.more.leaks' },
];

export function ReportsScreen() {
  const t = useT();
  const { colors } = useTheme();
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
            <Icon name="download" size={24} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={() => setMore(true)}
            accessibilityRole="button"
            accessibilityLabel={t('rep.more')}
            style={styles.headBtn}
            testID="rep-more"
          >
            <Icon name="dots" size={24} color={colors.text} />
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
              tone={m.tone}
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
