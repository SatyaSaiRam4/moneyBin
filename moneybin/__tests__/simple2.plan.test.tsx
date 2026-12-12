/**
 * Pass 2 — Plan: plain words, first-visit guide, spending limit / savings goal / regular bill /
 * daily spending money as one-question-per-step flows ending in a check step and a done screen.
 */
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

test('Plan opens its guide on the first visit, with plain tiles and rare tools behind More options', async () => {
  const h = await renderApp();
  await h.go('plan', 'Plan');
  expect(h.text()).toContain(
    'Set a spending limit so we can warn you before you spend too much.',
  );
  expect(h.has('plan-safe')).toBe(true);
  expect(h.text()).toContain('Where did my money go?');
  expect(h.has('plan-tile-worth')).toBe(false);
  await h.press('plan-more');
  expect(h.has('plan-tile-worth')).toBe(true);
  await h.unmount();
}, 30000);

test('New spending limit: what for → name → amount → month → warn → check → saved', async () => {
  const h = await renderApp({ seenGuides: ['plan', 'budgets'] });
  await h.go('plan', 'Budgets');
  await h.press('budget-new');
  expect(h.text()).toContain('Step 1 of 6');
  await h.press('budget-all');
  expect(h.text()).toContain('Step 2 of 6');
  await h.type('budget-name', 'Everything');
  await h.press('budget-next');
  await h.type('budget-limit', '20000');
  await h.press('budget-next');
  await h.press('budget-monthly');
  expect(h.text()).toContain('When should we warn you?');
  await h.press('budget-next');
  expect(h.text()).toContain('Check your spending limit');
  expect(h.text()).toContain('All my spending');
  await h.press('budget-save');
  expect(h.text()).toContain('Limit saved');
  const list = await h.settle(h.api.listBudgets());
  expect(
    list.some(b => b.name === 'Everything' && b.limit_paise === 2000000),
  ).toBe(true);
  await h.unmount();
}, 30000);

test('New savings goal: kind → name → amount → date → check → made', async () => {
  const h = await renderApp({ seenGuides: ['plan', 'goals'] });
  await h.go('plan', 'Goals');
  await h.press('goal-new');
  await h.press('goal-type-savings');
  expect(h.text()).toContain('Step 2 of 5');
  await h.type('goal-name', 'New spectacles');
  await h.press('goal-next');
  await h.type('goal-target', '6000');
  await h.press('goal-next');
  expect(h.text()).toContain('By when?');
  await h.press('goal-next');
  expect(h.text()).toContain('Check your goal');
  await h.press('goal-save');
  expect(h.text()).toContain('Goal made');
  const goals = await h.settle(h.api.listGoals());
  expect(goals.some(g => g.name === 'New spectacles')).toBe(true);
  await h.unmount();
}, 30000);

test('Regular bill and daily spending money are step flows', async () => {
  const h = await renderApp({ seenGuides: ['plan', 'recurring', 'safe'] });
  await h.go('plan', 'Recurring');
  await h.press('recurring-new');
  await h.type('recurring-name', 'Milk');
  await h.press('recurring-next');
  await h.press('recurring-type-bill');
  await h.type('recurring-amount', '900');
  await h.press('recurring-next');
  await h.press('recurring-cad-monthly');
  await h.press('recurring-next');
  expect(h.text()).toContain('Check your bill');
  await h.press('recurring-save');
  expect(h.text()).toContain('Bill saved');

  await h.go('plan', 'SafeToSpend');
  expect(h.text()).toContain('Step 1 of 5');
  await h.type('safe-available', '30000');
  for (let i = 0; i < 4; i++) {
    await h.press('safe-next');
  }
  expect(h.text()).toContain('Check your numbers');
  await h.press('safe-calc');
  expect(h.text()).toContain('You can spend each day');
  await h.unmount();
}, 30000);
