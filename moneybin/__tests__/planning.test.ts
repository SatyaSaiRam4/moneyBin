import { createMockApi } from '../src/api/mock/mockApi';
import {
  addMonthsKey,
  detectSeries,
  normalizeCounterparty,
  salaryCycleBounds,
  suggestionConfidence,
} from '../src/api/mock/planning';

const NOW = new Date('2026-12-11T06:30:00.000Z'); // 11 Dec 2026, 12:00 IST
const setup = () => createMockApi({ latencyMs: 0, now: () => NOW });

describe('planning rules (shared with backend)', () => {
  test('helpers', () => {
    expect(normalizeCounterparty('swiggy@icici')).toBe('swiggy');
    expect(normalizeCounterparty('SWIGGY Order 98765432')).toBe('swiggy order');
    expect(suggestionConfidence(3, 3)).toBe(0.75);
    expect(salaryCycleBounds('2026-12-11', 25)).toEqual([
      '2026-11-25',
      '2026-12-25',
    ]);
    expect(salaryCycleBounds('2027-03-05', 31)).toEqual([
      '2027-02-28',
      '2027-03-31',
    ]);
    expect(addMonthsKey('2026-01-31', 1)).toBe('2026-02-28');
    const s = detectSeries(
      [8, 9, 10, 11, 12].map(m => [`2026-${m < 10 ? '0' : ''}${m}-05`, 64900]),
      '2026-12-11',
    );
    expect(s?.cadence).toBe('monthly');
    expect(s?.next).toBe('2027-01-05');
  });
});

describe('mock planning API (demo mode)', () => {
  test('category learning suggests from past confirmations', async () => {
    const api = setup();
    const food = (await api.listCategories()).find(
      c => c.name === 'Food & Dining',
    )!;
    const t = await api.createTransaction({
      amount_paise: 30000,
      direction: 'out',
      kind: 'purchase',
      occurred_at: NOW.toISOString(),
    });
    // a fresh uncategorised payment to a learned counterparty
    api.db.transactions.find(x => x.id === t.id)!.counterparty_raw = 'SWIGGY';
    const s = await api.getCategorySuggestion(t.id);
    expect(s.category_id).toBe(food.id);
    expect(s.confirmations).toBeGreaterThanOrEqual(2);
    expect(s.basis).toContain('past confirmation');
    const list = await api.listCategorySuggestions();
    expect(list.some(x => x.transaction.id === t.id)).toBe(true);
    await api.updateTransaction(t.id, { category_id: food.id });
    const after = await api.getCategorySuggestion(t.id);
    expect(after.confirmations).toBe(s.confirmations + 1);
    const rules = await api.listCategoryRules();
    await api.deleteCategoryRule(rules[0].id);
    expect((await api.listCategoryRules()).length).toBe(rules.length - 1);
  });

  test('salary detection, settings and forecast', async () => {
    const api = setup();
    const st = await api.getPlanningSettings();
    expect(st.detected_salary?.typical_amount_paise).toBe(8500000);
    expect(st.detected_salary?.note).toContain('not confirmed');
    await expect(
      api.updatePlanningSettings({ salary_day: null, use_salary_cycle: true }),
    ).rejects.toThrow();
    const cyc = await api.updatePlanningSettings({
      salary_day: 1,
      use_salary_cycle: true,
    });
    expect(cyc.period_type).toBe('salary_cycle');
    const f = await api.getForecast({ available_paise: 5000000 });
    expect(f.is_estimate).toBe(true);
    expect(f.days[0].date).toBe('2026-12-11');
    expect(f.days[f.days.length - 1].date).toBe('2026-12-31');
    expect(f.assumptions.join(' ')).toContain('estimate');
    const tight = await api.getForecast({ available_paise: 100 });
    expect(tight.runout_date).not.toBeNull();
    expect(tight.lasts_period).toBe(false);
  });

  test('leaks, subscriptions, dues, compare, net worth, annual, alerts', async () => {
    const api = setup();
    const leaks = await api.getLeaks();
    const chai = leaks.items.find(i => i.merchant === 'Chai Point');
    expect(chai?.reason).toBe('frequent_small');
    expect(leaks.items.some(i => i.reason === 'subscription')).toBe(true);
    await api.markLeak(chai!.key, 'avoidable');
    expect((await api.getLeaks()).avoidable_yearly_paise).toBe(
      chai!.yearly_cost_paise,
    );

    const sugg = await api.listRecurringSuggestions();
    const names = sugg.map(s => s.name);
    expect(names).toEqual(expect.arrayContaining(['Spotify India', 'Cultfit']));
    expect(names).not.toContain('Netflix.com'); // already a recurring bill
    const spot = sugg.find(s => s.name === 'Spotify India')!;
    expect(spot.cadence).toBe('monthly');
    expect(spot.type).toBe('subscription');
    const r = await api.confirmRecurringSuggestion({ key: spot.key });
    expect(r.counterparty_key).toBe(spot.key);
    await api.dismissRecurringSuggestion(
      sugg.find(s => s.name === 'Cultfit')!.key,
    );
    expect(await api.listRecurringSuggestions()).toHaveLength(0);

    const dues = await api.getUpcomingDues(30);
    expect(dues.items.some(d => d.type === 'emi')).toBe(true);
    expect(dues.total_paise).toBe(
      dues.items.reduce((s, d) => s + d.amount_paise, 0),
    );

    const cmp = await api.comparePeriods({ month: '2026-12' });
    expect(cmp.previous.from).toBe('2026-11-01');
    expect(cmp.in_progress).toBe(true);
    expect(cmp.sentences[0]).toContain('You spent');

    const nw = await api.getNetWorth();
    expect(nw.net_worth_paise).toBe(
      nw.total_assets_paise - nw.total_liabilities_paise,
    );
    expect(nw.assets.find(a => a.label === 'HDFC Savings')?.basis).toBe(
      'manual',
    );

    const ann = await api.getAnnualSummary(2026);
    expect(ann.months).toHaveLength(12);
    expect(ann.income_paise).toBeGreaterThan(0);
    expect(ann.highlights.length).toBeGreaterThan(0);

    const alerts = await api.getBudgetAlerts();
    alerts.forEach(a => expect(['near', 'exceeded']).toContain(a.level));

    const ef = await api.setEmergencyFund({ months: 3 });
    expect(ef.months).toBe(3);
    expect(ef.goal_id).not.toBeNull();
    const base = await api.getIncomeBaseline();
    expect(base.months).toHaveLength(3);
  });

  test('budget rollover and new goal/recurring fields persist', async () => {
    const api = setup();
    const b = await api.createBudget({
      name: 'Travel',
      period: 'monthly',
      limit_paise: 100000,
      rollover: true,
    });
    expect(b.rollover).toBe(true);
    expect(b.carried_over_paise).toBe(0);
    const g = await api.createGoal({
      name: 'Diwali',
      target_paise: 2400000,
      goal_type: 'sinking_fund',
      monthly_contribution_paise: 200000,
    });
    expect((await api.listGoals()).find(x => x.id === g.id)?.goal_type).toBe(
      'sinking_fund',
    );
    const r = await api.createRecurring({
      name: 'Home loan',
      amount_paise: 2500000,
      cadence: 'monthly',
      next_due: '2026-12-20',
      type: 'emi',
      tenure_months: 240,
      start_date: '2025-01-20',
    });
    expect(
      (await api.listRecurring()).find(x => x.id === r.id)?.tenure_months,
    ).toBe(240);
  });
});
