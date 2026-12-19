/**
 * Pass 2 — People: plain words, first-visit guide, "Add a person" in steps, and rare
 * person options behind "More options".
 */
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

test('People has a small ⓘ (not an auto-open guide) and one big "Add a person" button', async () => {
  const h = await renderApp();
  await h.go('people', 'People');
  expect(h.text()).toContain('See who owes you money and whom you owe.');
  expect(h.text()).not.toContain('How does this work?');
  await h.press('guide-open-people');
  expect(h.text()).toContain('Tap a name to see what you gave and got.');
  expect(h.text()).toContain('They owe me');
  expect(h.text()).toContain('Money to receive and pay');
  expect(h.has('people-add')).toBe(true);
  await h.unmount();
}, 30000);

test('Add a person: name → phone / UPI → note → check → saved', async () => {
  const h = await renderApp({ seenGuides: ['people'] });
  await h.go('people', 'People');
  await h.press('people-add');
  expect(h.text()).toContain('Step 1 of 4');
  expect(h.text()).toContain('What is their name?');
  await h.type('person-new-name', 'Lakshmi Amma');
  await h.press('person-new-next');
  expect(h.text()).toContain('Step 2 of 4');
  await h.type('person-new-upi', 'not-a-upi');
  expect(h.text()).toContain('A UPI ID looks like name@bank');
  await h.type('person-new-upi', 'lakshmi@okaxis');
  await h.press('person-new-next');
  expect(h.text()).toContain('Step 3 of 4');
  await h.type('person-new-note', 'Neighbour');
  await h.press('person-new-next');
  expect(h.text()).toContain('Check and save');
  expect(h.text()).toContain('lakshmi@okaxis');
  expect(h.text()).toContain('Neighbour');
  await h.press('person-new-save');
  expect(h.text()).toContain('Lakshmi Amma was added');
  const found = (await h.settle(h.api.listPersons('Lakshmi'))).find(
    x => x.display_name === 'Lakshmi Amma',
  );
  expect(found?.aliases.map(a => a.value)).toContain('lakshmi@okaxis');
  await h.unmount();
}, 30000);

test('Person page: plain "who owes whom", big main action, rare options behind More options', async () => {
  const h = await renderApp({ seenGuides: ['people'] });
  const p = (await h.settle(h.api.listPersons('Sagar K')))[0];
  await h.go('people', 'PersonDetail', { id: p.id });
  expect(h.text()).toContain('Everything between you and Sagar K.');
  expect(h.has('person-main-action')).toBe(true);
  expect(h.text()).toContain('Mark as paid back');
  expect(h.text()).not.toContain('Send a “paid back” page');
  expect(h.text()).not.toContain('Money lent or borrowed');
  await h.press('person-details');
  expect(h.text()).toContain('Money lent or borrowed');
  expect(h.text()).toContain('Send a “paid back” page');
  expect(h.has('person-export')).toBe(true);
  expect(h.has('person-merge')).toBe(true);
  await h.unmount();
}, 30000);
