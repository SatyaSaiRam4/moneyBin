import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AccountFilter } from '../../api/reportsApi';
import {
  BigActionButton,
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

  const guide =
    tab === 'save'
      ? {
          key: 'reports-save',
          steps: [
            { glyph: '💰', text: t('rep.s.guide.1') },
            { glyph: '📅', text: t('rep.s.guide.2') },
            { glyph: '🐷', text: t('rep.s.guide.3') },
          ],
        }
      : {
          key: 'reports-spent',
          steps: [
            { glyph: '📅', text: t('rep.w.guide.1') },
            { glyph: '🧭', text: t('rep.w.guide.2') },
            { glyph: '👆', text: t('rep.w.guide.3') },
          ],
        };

  return (
    <Screen
      title={t('rep.title')}
      subtitle={t('rep.sub')}
      guide={guide}
      refreshing={accounts.refreshing}
      onRefresh={accounts.refetch}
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

      <View style={styles.actions}>
        <BigActionButton
          glyph="⬇️"
          label={t('rep.dl.button')}
          hint={t('rep.dl.hint')}
          onPress={() => setDownload(true)}
          testID="rep-download"
        />
        <ListRow
          title={`🧰 ${t('rep.more')}`}
          subtitle={t('rep.moreSub')}
          chevron
          onPress={() => setMore(true)}
          accessibilityLabel={t('rep.more')}
        />
      </View>

      <DownloadSheet
        visible={download}
        onClose={() => setDownload(false)}
        initialRange={range}
      />
      <Sheet
        visible={more}
        onClose={() => setMore(false)}
        title={t('rep.more')}
        subtitle={t('rep.moreSub')}
        tall
      >
        {MORE_TOOLS.map(m => (
          <ListRow
            key={m.route}
            title={`${m.glyph} ${t(m.title)}`}
            subtitle={m.sub ? t(m.sub) : undefined}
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
  actions: { marginTop: spacing.xl, gap: spacing.md },
});
