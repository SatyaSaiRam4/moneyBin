/**
 * Pass 2 — Import: plain words, first-visit guide, and the step-by-step flow
 * pick a file (or paste) → check the columns → check the payments → save → done.
 */
import { documentPicker } from '../src/native/documentPicker';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const CSV = `Date,Narration,Ref No,Debit,Credit
02/12/2025,UPI/TEA STALL,UTR900001,40.00,
03/12/2025,NEFT SALARY,NEFT900002,,50000.00
04/12/2025,UPI/MEDICAL STORE,UTR900003,320.00,
`;

afterEach(() => jest.restoreAllMocks());

test('Import starts at step 1 with one big button; its ⓘ explains the file', async () => {
  const h = await renderApp();
  await h.go('plan', 'Import');
  expect(h.text()).not.toContain('Download the statement from your bank');
  await h.press('guide-open-import');
  expect(h.text()).toContain('Download your bank statement');
  expect(h.text()).toContain('Step 1 of 3');
  expect(h.text()).toContain('Pick your bank statement file');
  expect(h.has('import-choose-file')).toBe(true);
  // pasting is a rare option, tucked away
  expect(h.has('import-sample')).toBe(false);
  await h.press('import-paste-more');
  expect(h.has('import-sample')).toBe(true);
  await h.unmount();
}, 30000);

test('Pick file → check columns → check payments → save → done', async () => {
  jest.spyOn(documentPicker, 'pick').mockResolvedValue({
    uri: 'content://statement.csv',
    name: 'statement.csv',
    mimeType: 'text/csv',
    size: CSV.length,
    base64: '',
    text: CSV,
  });
  const h = await renderApp({ seenGuides: ['import'] });
  await h.go('plan', 'Import');
  await h.press('import-choose-file');
  expect(h.text()).toContain('Step 2 of 3');
  expect(h.text()).toContain('Check which column is which');
  expect(h.text()).toContain('✓ Found');
  await h.press('import-check');
  expect(h.text()).toContain('Step 3 of 3');
  expect(h.text()).toContain('Check the payments');
  expect(h.text()).toContain('TEA STALL');
  // leave one payment out, then save the rest
  await h.press('import-row-2');
  expect(h.text()).toContain('Save 2 payments');
  await h.press('import-save');
  expect(h.text()).toContain('Payments saved');
  expect(h.text()).toContain('2 payments were added. 1 were left out.');
  expect(h.has('import-done-review')).toBe(true);
  expect(h.has('import-done-compare')).toBe(true);
  const medical = await h.settle(h.api.listTransactions({ q: 'MEDICAL' }));
  expect(medical.items.length).toBe(1);
  const tea = await h.settle(h.api.listTransactions({ q: 'TEA STALL' }));
  expect(tea.items.length).toBe(0);
  await h.unmount();
}, 30000);

test('Paste text instead: sample → use this text → back returns to step 1', async () => {
  const h = await renderApp({ seenGuides: ['import'] });
  await h.go('plan', 'Import');
  await h.press('import-paste-more');
  await h.press('import-sample');
  expect(h.text()).toContain('Found 5 columns and 6 payments.');
  await h.press('import-paste-next');
  expect(h.text()).toContain('Step 2 of 3');
  await h.press('screen-back');
  expect(h.text()).toContain('Step 1 of 3');
  await h.press('import-paste-next');
  await h.press('import-check');
  expect(h.text()).toContain('Step 3 of 3');
  await h.press('screen-back');
  expect(h.text()).toContain('Step 2 of 3');
  await h.unmount();
}, 30000);

test('Picking files where the phone cannot shows a plain message', async () => {
  const h = await renderApp({ seenGuides: ['import'] });
  await h.go('plan', 'Import');
  await h.press('import-choose-file');
  expect(h.text()).toContain('Picking files does not work on this phone.');
  await h.unmount();
}, 30000);
