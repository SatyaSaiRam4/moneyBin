/**
 * Pass 2 — Groups: plain words, first-visit guides, "Start a new group" and "Add a shared cost"
 * as small steps, and rare group options behind "More options".
 */
import ReactTestRenderer from 'react-test-renderer';
import { renderApp, type Harness } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

async function openGroups(h: Harness) {
  await h.go('people', 'People');
  const tab = h.tree.root.find(
    n =>
      n.props.accessibilityRole === 'tab' &&
      n.props.accessibilityLabel === 'Groups',
  );
  await ReactTestRenderer.act(async () => {
    tab.props.onPress();
  });
  await h.flush();
}

/** True when the big button with this testID is shown but switched off (greyed out). */
function isOff(h: Harness, testID: string) {
  return h.tree.root
    .findAllByProps({ testID })
    .some(n => n.props.accessibilityState?.disabled === true);
}

async function goa(h: Harness) {
  const list = await h.settle(h.api.groups.list());
  return list.find(g => g.name === 'Goa trip')!;
}

test('Groups opens its own guide on the first visit and has one big "Start a new group" button', async () => {
  const h = await renderApp({ seenGuides: ['people'] });
  await openGroups(h);
  expect(h.text()).toContain('How do groups work?');
  expect(h.text()).toContain(
    'Tap “Start a new group” for a trip, your flat or your family.',
  );
  expect(h.text()).toContain('You will get back');
  expect(h.text()).toContain('You need to pay');
  expect(h.text()).toContain('1 to check');
  expect(h.has('groups-new')).toBe(true);
  expect(h.has('groups-join')).toBe(true);
  await h.unmount();
}, 30000);

test('Start a new group: name → kind (+ home budget) → people → check → ready', async () => {
  const h = await renderApp({ seenGuides: ['people', 'groups'] });
  await openGroups(h);
  await h.press('groups-new');
  expect(h.text()).toContain('Step 1 of 4');
  expect(h.text()).toContain('What is the group called?');
  expect(isOff(h, 'group-new-next')).toBe(true); // no name yet
  await h.type('group-new-name', 'Amma house');
  await h.press('group-new-next');
  expect(h.text()).toContain('Step 2 of 4');
  await h.pressText('Family / home');
  await h.type('group-new-budget', 'abc');
  expect(h.text()).toContain('Type an amount like 40000');
  await h.type('group-new-budget', '50000');
  await h.press('group-new-next');
  expect(h.text()).toContain('Step 3 of 4');
  expect(h.text()).toContain('Who is in the group?');
  await h.type('group-new-member', 'Lakshmi');
  await h.press('group-new-member-add');
  await h.press('group-new-next');
  expect(h.text()).toContain('Check and save');
  expect(h.text()).toContain('You, Lakshmi');
  expect(h.text()).toContain('₹50,000');
  await h.press('group-new-save');
  expect(h.text()).toContain('Amma house is ready');
  expect(h.has('group-new-open')).toBe(true);
  const made = (await h.settle(h.api.groups.list())).find(
    g => g.name === 'Amma house',
  )!;
  expect(made.type).toBe('family');
  expect(made.monthly_budget_paise).toBe(5000000);
  expect(made.member_count).toBe(2);
  await h.unmount();
}, 30000);

test('Add a shared cost: what for → how much → who paid → who for → check → added', async () => {
  const h = await renderApp({ seenGuides: ['people', 'groups', 'group'] });
  const g = await goa(h);
  await h.go('people', 'GroupDetail', { id: g.id });
  expect(h.text()).toContain(
    'Shared costs in this group, and who needs to pay whom.',
  );
  await h.press('group-add-expense');
  expect(h.text()).toContain('Step 1 of 5');
  expect(h.text()).toContain('What was it for?');
  expect(isOff(h, 'group-expense-next')).toBe(true);
  await h.type('group-expense-description', 'Taxi to airport');
  await h.press('group-expense-next');
  expect(h.text()).toContain('How much was it?');
  await h.type('group-expense-amount', '900');
  await h.press('group-expense-next');
  expect(h.text()).toContain('Who paid?');
  await h.press('group-expense-next');
  expect(h.text()).toContain('Who is it for?');
  expect(h.text()).toContain('✓ Adds up to ₹900');
  // other ways to divide stay tucked away
  expect(h.text()).not.toContain('By parts');
  await h.press('group-expense-how');
  expect(h.text()).toContain('By parts');
  await h.press('group-expense-next');
  expect(h.text()).toContain('Check and save');
  expect(h.text()).toContain('Taxi to airport');
  expect(h.text()).toContain('Each person’s part');
  await h.press('group-expense-save');
  expect(h.text()).toContain('The cost was added');
  const page = await h.settle(h.api.groups.listExpenses(g.id));
  const e = page.items.find(x => x.description === 'Taxi to airport')!;
  expect(e.amount_paise).toBe(90000);
  expect(e.split_method).toBe('equal');
  await h.unmount();
}, 30000);

test('Group page: guide opens by itself; a cost to check asks "Is that right?"', async () => {
  const h = await renderApp({ seenGuides: ['people', 'groups'] });
  const g = await goa(h);
  await h.go('people', 'GroupDetail', { id: g.id });
  expect(h.text()).toContain(
    'Tap “Add a shared cost” each time someone pays for the group.',
  );
  await h.press('guide-got-it');
  expect(h.text()).toContain('needs your OK');
  await h.pressText('Check this');
  expect(h.text()).toContain('Is that right?');
  expect(h.has('expense-confirm')).toBe(true);
  await h.press('expense-dispute');
  expect(h.text()).toContain('What is wrong?');
  await h.unmount();
}, 30000);

test('Group settings: rare options (fewer payments, report, close) are behind More options', async () => {
  const h = await renderApp({ seenGuides: ['people', 'groups', 'group'] });
  const g = await goa(h);
  await h.go('people', 'GroupDetail', { id: g.id });
  await h.press('group-settings');
  expect(h.text()).toContain('People in this group');
  expect(h.has('group-export')).toBe(false);
  await h.press('group-set-more');
  expect(h.has('group-export')).toBe(true);
  expect(h.text()).toContain('Make fewer payments');
  await h.press('group-archive');
  expect(h.text()).toContain('Close this group?');
  await h.unmount();
}, 30000);

test('Join with a link: a wrong link says so in plain words', async () => {
  const h = await renderApp({ seenGuides: ['people', 'groups'] });
  await openGroups(h);
  await h.press('groups-join');
  expect(h.text()).toContain('Paste the invite link someone sent you.');
  await h.type('join-paste', 'hello');
  expect(h.text()).toContain('This doesn’t look like an invite link');
  expect(isOff(h, 'join-paste-next')).toBe(true);
  await h.unmount();
}, 30000);
