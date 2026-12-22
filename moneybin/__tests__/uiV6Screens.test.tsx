/** Design builder D2: To get / To give explainer, people tags, settings tones, Dues "Add due". */
import { en } from '../src/i18n/en';
import { PART_TABLES } from '../src/i18n/parts';
import { translate } from '../src/i18n';
import { dueSourceKey } from '../src/screens/people/DuesExplainer';
import { maskContact } from '../src/screens/settings/SettingsScreen';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const has = (h: { tree: { root: { findAllByProps: (p: object) => unknown[] } } }, id: string) =>
  h.tree.root.findAllByProps({ testID: id }).length > 0;

describe('To get / To give explainer', () => {
  test.each(['en', 'te', 'hi'] as const)('%s has every explainer line', lang => {
    for (const k of ['v6s.due.get', 'v6s.due.give', 'v6s.due.auto', 'v6s.due.how', 'v6s.due.add', 'v6s.due.line'] as const) {
      expect(PART_TABLES[lang][k].trim().length).toBeGreaterThan(10 - 6);
    }
    // the Telugu / Hindi copy is really translated, not the English line
    if (lang !== 'en') {
      expect(PART_TABLES[lang]['v6s.due.auto']).not.toBe(PART_TABLES.en['v6s.due.auto']);
    }
  });

  test('says SMS payments never become dues by themselves, and how to add one', () => {
    const auto = translate('en', 'v6s.due.auto' as never);
    expect(auto).toContain('SMS');
    expect(auto).toContain('NOT');
    expect(translate('en', 'v6s.due.how' as never)).toContain('Ravi borrowed 500');
    expect(translate('en', 'v6s.due.how' as never)).toContain('Paid back');
    expect(en).toBeDefined();
  });

  test('due source line', () => {
    expect(dueSourceKey({ category: null, origin_transaction_id: null })).toBe('v6s.src.you');
    expect(dueSourceKey({ category: null, origin_transaction_id: 'x' })).toBe('v6s.src.maya');
    expect(dueSourceKey({ category: 'loan', origin_transaction_id: null })).toBe('v6s.src.loan');
  });

  test('Dues screen: compact — ONE segmented To get ₹ / To give ₹ control, one info line, list, ONE Add due', async () => {
    const h = await renderApp({}, 'light');
    await h.go('people', 'Money');
    expect(has(h, 'dues-explainer')).toBe(false);
    expect(has(h, 'due-chips')).toBe(false); // the old summary strip is gone (it duplicated the tabs)
    expect(has(h, 'dues-tab-receive')).toBe(true);
    expect(has(h, 'dues-tab-pay')).toBe(true);
    expect(h.text()).toMatch(/To get\s*\S*\s*₹/);
    expect(h.text()).toMatch(/To give\s*\S*\s*₹/);
    expect(h.text()).toContain("You or Maya add these. SMS payments don't create them.");
    expect(h.text()).not.toContain('They do NOT become To get or To give by themselves');
    expect(has(h, 'dues-list')).toBe(true);
    expect(has(h, 'money-add-receive')).toBe(true); // header button
    expect(has(h, 'money-add-row')).toBe(false); // no second Add at the list end
    expect(h.text()).toContain('Add due');
    // the "i" opens the details sheet
    await h.press('dues-how');
    expect(h.text()).toContain('To get = money someone has to give you.');
    await h.unmount();
  }, 30000);
});

describe('People tab', () => {
  test('ONE combined filter with the totals, coloured To get / To give tags on rows, with the source hint', async () => {
    const h = await renderApp({}, 'light');
    await h.go('people', 'People');
    expect(has(h, 'people-money-row')).toBe(true);
    expect(has(h, 'people-filter-owe')).toBe(true);
    expect(has(h, 'people-filter-iowe')).toBe(true);
    expect(has(h, 'people-to-give')).toBe(false);
    expect(has(h, 'people-due-hint')).toBe(true);
    expect(h.text()).toMatch(/To get ₹|To give ₹/);
    await h.unmount();
  }, 30000);

  test('person page: two tones and Add due', async () => {
    const h = await renderApp({}, 'light');
    const p = (await h.settle(h.api.listPersons('Sagar K')))[0];
    await h.go('people', 'PersonDetail', { id: p.id });
    expect(has(h, 'person-to-get')).toBe(true);
    expect(has(h, 'person-to-give')).toBe(true);
    await h.press('person-add-due');
    expect(has(h, 'person-due-get')).toBe(true);
    expect(has(h, 'person-due-give')).toBe(true);
    await h.unmount();
  }, 30000);
});

describe('Settings', () => {
  test('rows carry different tones by meaning, profile card masks the contact', async () => {
    const h = await renderApp({}, 'light');
    await h.go('settings', 'Settings');
    const tone = (id: string) =>
      h.tree.root.findAllByProps({ testID: id }).map((n: any) => n.props.tone).find(Boolean);
    expect(tone('settings-tracking')).toBe('accent');
    expect(tone('settings-bank')).toBe('slate');
    expect(tone('settings-alerts')).toBe('warn');
    expect(tone('settings-maya')).toBe('teal'); // Maya is teal everywhere
    expect(tone('settings-appearance')).toBe('violet');
    expect(tone('settings-privacy')).toBe('rose');
    expect(tone('settings-account')).toBe('info');
    expect(tone('settings-help')).toBe('gold');
    expect(h.text()).toContain('Primary account');
    expect(h.text()).not.toContain('MoneyTrack');
    await h.unmount();
  }, 30000);

  test('maskContact', () => {
    expect(maskContact('ravi.kumar@gmail.com')).toBe('r•••••@gmail.com');
    expect(maskContact('+919876543210')).toBe('•••••• 10');
    expect(maskContact(null)).toBe('—');
  });

  test('Tracking: one status card', async () => {
    const h = await renderApp({ seenGuides: ['tracking'] });
    await h.go('settings', 'SetupTracking');
    expect(has(h, 'tracking-status')).toBe(true);
    expect(h.text()).toContain('Working');
    await h.unmount();
  }, 30000);
});
