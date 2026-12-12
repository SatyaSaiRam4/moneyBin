/**
 * Pass 2 — Review and accuracy: plain words, rare checks behind "More to check", joining two
 * payments asks first, "Is everything written down?" with one main button, plain "Your data"
 * with the instant delete tucked behind More options.
 */
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

test('Check my payments: plain tabs, rare checks behind "More to check"', async () => {
  const h = await renderApp();
  await h.go('home', 'Review');
  const text = h.text();
  expect(text).toContain('Check my payments');
  expect(text).toContain('No purpose yet');
  expect(text).toContain('Who is this?');
  expect(text).toContain('Came twice?');
  expect(text).not.toContain('Not done yet');
  expect(text).not.toContain('Review inbox');
  await h.pressText('More to check');
  expect(h.text()).toContain('What do you want to check?');
  await h.pressText('Not done yet');
  expect(h.text()).toContain('Not done yet');
  await h.unmount();
}, 30000);

test('Came twice? Joining two payments asks first, Cancel keeps both', async () => {
  const h = await renderApp();
  await h.go('home', 'Review', { tab: 'duplicates' });
  expect(h.has('review-join')).toBe(true);
  const before = (await h.settle(h.api.getReconciliation())).duplicate_candidates
    .length;
  await h.press('review-join');
  expect(h.text()).toContain('Join these two payments?');
  await h.press('confirm-cancel');
  const still = (await h.settle(h.api.getReconciliation())).duplicate_candidates
    .length;
  expect(still).toBe(before);
  await h.press('review-join');
  await h.press('confirm-yes');
  const after = (await h.settle(h.api.getReconciliation())).duplicate_candidates
    .length;
  expect(after).toBeLessThan(before);
  await h.unmount();
}, 30000);

test('Is everything written down? shows the score in words and one main button', async () => {
  const h = await renderApp();
  await h.go('home', 'Health');
  expect(h.text()).toContain('Is everything written down?');
  expect(h.text()).toMatch(/Records \d+\/100 complete/);
  await h.press('health-fix');
  expect(h.text()).toContain('Check my payments');
  await h.unmount();
}, 30000);

test('Your data: save a copy is the main button; delete right now is behind More options', async () => {
  const h = await renderApp();
  await h.go('settings', 'DataPrivacy');
  expect(h.text()).toContain('Save a copy of all my data');
  expect(h.has('data-schedule-delete')).toBe(true);
  expect(h.has('data-delete-now-open')).toBe(false);
  await h.press('data-delete-more');
  expect(h.has('data-delete-now-open')).toBe(true);
  await h.press('data-schedule-delete');
  expect(h.text()).toContain('Delete your account in 7 days?');
  await h.press('confirm-cancel');
  await h.unmount();
}, 30000);

test('Check the bank statement: add all missing lines with one big button', async () => {
  const h = await renderApp();
  const job = await h.settle(
    h.api.createImport(
      'Date,Narration,Debit,Credit\n01/12/2026,FRUIT SHOP,60.00,\n02/12/2026,BOOK SHOP,90.00,\n',
      {
        date: 'Date',
        description: 'Narration',
        debit: 'Debit',
        credit: 'Credit',
      },
    ),
  );
  // leave both lines out of the app, so the statement check finds them missing
  await h.settle(h.api.confirmImport(job.id, job.rows.map(r => r.row_number)));
  await h.go('home', 'StatementRecon', { importId: job.id });
  expect(h.text()).toContain('Check the bank statement');
  expect(h.text()).toContain('On the statement, not in the app');
  await h.press('recon-add-all');
  expect(h.text()).toContain('2 payments added');
  await h.unmount();
}, 30000);
