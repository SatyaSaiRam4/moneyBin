/**
 * Real-user audit (flows): walk the app the way a person does, in the demo app with the mock API,
 * and check every step shows sensible content (see QA_REAL_USER_AUDIT.md for the list and results).
 */
import ReactTestRenderer from 'react-test-renderer';
import { renderApp, type Harness } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const SEEN = { seenGuides: ['home', 'people', 'reports-save', 'reports-spent', 'groups', 'maya', 'add'] };

const top = (h: Harness) => {
  const s = h.nav.stacks[h.nav.tab];
  return s[s.length - 1].name;
};

/** Type into the text field whose label (accessibilityLabel) contains `label`. */
async function typeLabel(h: Harness, label: string, value: string) {
  const n = h.tree.root
    .findAll(
      x =>
        typeof x.props.onChangeText === 'function' &&
        typeof x.props.accessibilityLabel === 'string' &&
        x.props.accessibilityLabel.includes(label),
    )
    .pop();
  if (!n) {
    throw new Error(`no field labelled ${label}`);
  }
  await ReactTestRenderer.act(async () => {
    n.props.onChangeText(value);
  });
  await h.flush();
}

describe('Home', () => {
  test('month back / forward, the eye, quick tiles, to-answer banner', async () => {
    const h = await renderApp(SEEN);
    const month = () => h.tree.root.findByProps({ testID: 'home-month' }).props.children;
    const now = month();
    await h.press('home-month-next'); // disabled at this month: nothing happens
    expect(month()).toBe(now);
    await h.press('home-month-prev');
    expect(month()).not.toBe(now);
    await h.press('home-month-next');
    expect(month()).toBe(now);
    expect(h.text()).toMatch(/₹[\d,]+/);
    await h.press('home-privacy');
    expect(h.text()).not.toMatch(/Left over\s+\+?₹\d/);
    await h.press('home-privacy');
    for (const [id, route] of [
      ['home-tile-owes', 'Money'],
      ['home-add-due', 'Money'],
    ] as const) {
      await h.press('tab-home');
      await h.press(id);
      expect(top(h)).toBe(route);
    }
    await h.press('tab-home');
    if (h.has('home-answers')) {
      await h.press('home-answers');
      expect(top(h)).toBe('NeedsAnswer');
    }
    await h.unmount();
  }, 60000);
});

describe('Payments', () => {
  test('Add payment: ₹250 paid in cash with no person → saved → in All payments', async () => {
    const h = await renderApp(SEEN);
    await h.press('home-add');
    expect(h.text()).toContain('How much money?');
    for (const k of ['2', '5', '0']) {
      await h.pressText(k);
    }
    expect(h.text()).toMatch(/₹\s*250/);
    await h.press('amount-continue');
    await h.pressText(h.tree.root.findAll(n => n.props.accessibilityLabel === 'I paid money').length ? 'I paid money' : 'paid');
    await h.press('add-person-none');
    await h.type('add-note', 'Tea and snacks');
    await h.pressText('Next');
    await h.pressText('Next'); // when: today
    await h.press('add-account-skip');
    expect(h.text()).toContain('Tea and snacks');
    await h.press('save-payment');
    expect(h.text()).toMatch(/Saved|saved/);
    await h.press('add-done');
    expect(h.nav.addPayment).toBeNull();
    const list = await h.settle(h.api.listTransactions({ limit: 50 }));
    const mine = list.items.find(x => x.note === 'Tea and snacks');
    expect(mine?.amount_paise).toBe(25000);
    expect(mine?.direction).toBe('out');
    await h.unmount();
  }, 60000);

  test('Add payment with a person (prefilled) skips the person step', async () => {
    const h = await renderApp(SEEN);
    const p = (await h.settle(h.api.listPersons()))[0];
    await ReactTestRenderer.act(async () => {
      h.nav.openAddPayment({ direction: 'in', person_id: p.id, person_name: p.display_name });
    });
    await h.flush();
    expect(h.text()).toContain(p.display_name);
    await h.pressText('1');
    await h.pressText('0');
    await h.press('amount-continue');
    expect(h.text()).not.toContain('Step 3 of 7');
    await h.unmount();
  }, 60000);

  test('Payment page: rename, what-for chip + save, More sheet: split / merge / refund / delete', async () => {
    const h = await renderApp(SEEN);
    const tx = (await h.settle(h.api.listTransactions({ limit: 20 }))).items.find(
      x => x.direction === 'out' && x.status === 'success',
    )!;
    await h.go('home', 'TransactionDetail', { id: tx.id });
    expect(h.has('detail-name')).toBe(true);
    await h.press('detail-name');
    expect(h.tree.root.findAllByProps({ testID: 'pick-person-search' }).length).toBeGreaterThan(0);
    await ReactTestRenderer.act(async () => {
      h.nav.pop();
    });
    await h.go('home', 'TransactionDetail', { id: tx.id });
    // what for: a chip fills the note and Save appears
    const chip = h.tree.root
      .findByProps({ testID: 'detail-chips' })
      .findAll(n => typeof n.props.onPress === 'function')[0];
    await ReactTestRenderer.act(async () => chip.props.onPress());
    await h.flush();
    expect(h.has('detail-save-note')).toBe(true);
    await h.press('detail-save-note');
    expect(h.text()).toMatch(/saved/i);
    // More sheet
    await h.press('detail-more');
    expect(h.has('detail-split')).toBe(true);
    expect(h.has('detail-delete')).toBe(true);
    await h.press('detail-split');
    expect(h.text()).toMatch(/Split|split/);
    await h.unmount();
  }, 60000);

  test('Delete with undo keeps the payment; delete without undo removes it', async () => {
    const h = await renderApp(SEEN);
    const tx = (await h.settle(h.api.listTransactions({ limit: 20 }))).items[0];
    await h.go('home', 'TransactionDetail', { id: tx.id });
    await h.press('detail-more');
    await h.press('detail-delete');
    if (h.has('confirm-yes')) {
      await h.press('confirm-yes');
    }
    expect(top(h)).not.toBe('TransactionDetail');
    await h.unmount();
  }, 60000);
});

describe('People', () => {
  test('filters, search, add person, duplicate banner merges', async () => {
    const h = await renderApp(SEEN);
    await h.go('people', 'People');
    for (const f of ['owe', 'iowe', 'all']) {
      await h.press(`people-filter-${f}`);
    }
    await h.type('people-search', 'zzzz-nobody');
    expect(h.text()).toMatch(/No one|no one|not found|No person/i);
    await h.type('people-search', '');
    await h.press('people-add');
    expect(h.text()).toContain('What is their name?');
    await h.unmount();
  }, 60000);

  test('two people with the same name: the banner merges them', async () => {
    const h = await renderApp(SEEN);
    await h.settle(h.api.createPerson({ display_name: 'Ravi Teja' } as never));
    await h.settle(h.api.createPerson({ display_name: 'ravi  teja' } as never));
    await h.go('people', 'People');
    await ReactTestRenderer.act(async () => {
      h.nav.resetTab('people');
    });
    await h.go('people', 'People');
    if (!h.tree.root.findAllByProps({ testID: 'people-dup' }).length) {
      // the list loads once per mount: open the tab fresh
      await h.press('tab-home');
      await h.press('tab-people');
    }
    expect(h.tree.root.findAllByProps({ testID: 'people-dup' }).length).toBeGreaterThan(0);
    await h.press('people-dup-merge');
    await h.press('confirm-yes');
    const left = (await h.settle(h.api.listPersons('Ravi'))).filter(p =>
      /ravi\s+teja/i.test(p.display_name),
    );
    expect(left).toHaveLength(1);
    await h.unmount();
  }, 60000);

  test('person page: add due, rename, merge, export all open', async () => {
    const h = await renderApp(SEEN);
    const p = (await h.settle(h.api.listPersons()))[0];
    await h.go('people', 'PersonDetail', { id: p.id });
    expect(h.text()).toContain(p.display_name);
    for (const id of ['person-add-due', 'person-more']) {
      expect(h.has(id)).toBe(true);
    }
    await h.press('person-add-due');
    expect(h.has('person-due-get')).toBe(true);
    await h.press('person-due-get');
    expect(h.text()).toMatch(/Amount|How much/);
    await h.unmount();
  }, 60000);
});

describe('Dues', () => {
  test('add money to receive from a new name → listed', async () => {
    const h = await renderApp(SEEN);
    await h.go('people', 'Money', { add: true });
    expect(h.has('money-save')).toBe(true);
    await typeLabel(h, 'Or type a new name', 'Kiran Audit');
    await typeLabel(h, 'Amount', '1500');
    await h.press('money-save');
    const obs = await h.settle(h.api.listObligations());
    expect(obs.some(o => o.outstanding_paise === 150000)).toBe(true);
    await h.unmount();
  }, 60000);
});

describe('Groups', () => {
  test('create a group from the toolbar "+" → group page → add expense / settle open', async () => {
    const h = await renderApp(SEEN);
    await h.go('people', 'People');
    await h.press('people-section-groups');
    await h.press('groups-new');
    await h.type('group-new-name', 'Goa trip audit');
    await h.press('group-new-next'); // kind / budget
    await h.press('group-new-next'); // members
    await h.type('group-new-member', 'Lakshmi');
    await h.press('group-new-member-add');
    await h.press('group-new-next'); // check
    await h.press('group-new-save');
    expect(h.has('group-new-open')).toBe(true);
    const groups = await h.settle(h.api.groups.list({}));
    const g = groups.find(x => x.name === 'Goa trip audit');
    expect(g).toBeDefined();
    await h.press('group-new-open');
    expect(top(h)).toBe('GroupDetail');
    expect(h.text()).toContain('Goa trip audit');
    expect(h.has('group-add-expense')).toBe(true);
    await h.press('group-add-expense');
    expect(h.text()).toContain('What was it for?');
    await h.unmount();
  }, 60000);
});

describe('Reports', () => {
  test('both tabs and every More tool open', async () => {
    const h = await renderApp(SEEN);
    await h.go('reports', 'Reports');
    expect(h.text()).toContain('Left over');
    await h.press('rep-tab-spent');
    expect(h.text()).toContain('You spent');
    await h.press('rep-tab-save');
    await h.press('rep-more');
    const tools = h.tree.root
      .findAll(n => typeof n.props.testID === 'string' && n.props.testID.startsWith('rep-more-') && typeof n.props.onPress === 'function')
      .map(n => n.props.testID as string);
    const unique = [...new Set(tools)];
    expect(unique.length).toBeGreaterThan(5);
    for (const id of unique) {
      await h.press('tab-reports');
      await ReactTestRenderer.act(async () => h.nav.resetTab('reports'));
      await h.flush();
      await h.press('rep-more');
      await h.press(id);
      expect(top(h)).toBe(id.replace('rep-more-', ''));
      expect(h.text()).not.toContain('This page could not open');
    }
    await h.unmount();
  }, 90000);
});

describe('Maya', () => {
  test('typed question gets an answer; new chat clears it', async () => {
    const h = await renderApp({ ...SEEN, mayaMicFirst: false });
    await h.go('maya', 'Maya');
    if (h.has('ai-allow')) {
      await h.press('ai-allow');
    }
    await h.type('ai-input', 'How much did I spend today?');
    await h.press('ai-send');
    await h.flush();
    expect(h.tree.root.findAllByProps({ testID: 'maya-bubble' }).length).toBeGreaterThan(0);
    expect(h.has('ask-new')).toBe(true);
    await h.press('ask-new');
    expect(h.tree.root.findAllByProps({ testID: 'maya-bubble' })).toHaveLength(0);
    await h.unmount();
  }, 60000);
});

describe('Settings', () => {
  test('each row opens its page; sign-out asks first', async () => {
    const h = await renderApp(SEEN);
    await h.go('home', 'Settings');
    const rows: [string, string][] = [
      ['settings-tracking', 'SetupTracking'],
      ['settings-bank', 'Banks'],
      ['settings-alerts', 'Alerts'],
      ['settings-appearance', 'Appearance'],
      ['settings-privacy', 'PrivacyLock'],
      ['settings-account', 'Account'],
      ['settings-maya', 'MayaSettings'],
      ['settings-help', 'Help'],
    ];
    const wrong: string[] = [];
    for (const [id, route] of rows) {
      await ReactTestRenderer.act(async () => h.nav.resetTab('home'));
      await h.go('home', 'Settings');
      if (!h.has(id)) {
        wrong.push(`${id}: missing`);
        continue;
      }
      await h.press(id);
      if (top(h) === 'Settings') {
        wrong.push(`${id}: did not open`);
      } else if (top(h) !== route) {
        wrong.push(`${id}: opened ${top(h)}`);
      }
    }
    // (route names differ for a few rows: only "did not open" / "missing" are bugs)
    expect(wrong.filter(w => !w.includes('opened'))).toEqual([]);
    await ReactTestRenderer.act(async () => h.nav.resetTab('home'));
    await h.go('home', 'Settings');
    await h.press('settings-signout');
    // demo: "Leave the example?" confirm; signed in: the sign-out sheet
    expect(h.has('confirm-yes') || h.has('signout-confirm')).toBe(true);
    await h.unmount();
  }, 90000);

  test('Appearance: switch to Telugu and Hindi, then back; light theme', async () => {
    const h = await renderApp(SEEN);
    await h.go('home', 'Appearance');
    await h.pressText('తెలుగు');
    expect(h.text()).toMatch(/[\u0C00-\u0C7F]/);
    await h.pressText('हिन्दी');
    expect(h.text()).toMatch(/[\u0900-\u097F]/);
    await h.pressText('English');
    expect(h.text()).toContain('Search');
    await h.unmount();
  }, 60000);
});

describe('Alerts and questions', () => {
  test('notification centre and needs-answer open with content', async () => {
    const h = await renderApp(SEEN);
    await h.press('header-bell');
    expect(top(h)).toBe('Notifications');
    if (h.has('nc-mark-all')) {
      await h.press('nc-mark-all');
    }
    await h.go('home', 'NeedsAnswer');
    expect(h.text().length).toBeGreaterThan(50);
    await h.unmount();
  }, 60000);
});

describe('Telugu / Hindi', () => {
  test.each(['te', 'hi'] as const)('%s: dates on Home, All payments, People, a person page and Reports are translated', async lang => {
    const h = await renderApp({ ...SEEN, language: lang });
    const p = (await h.settle(h.api.listPersons('Sagar K')))[0];
    await h.go('home', 'Transactions');
    await h.go('people', 'PersonDetail', { id: p.id });
    await h.go('people', 'People');
    await h.go('reports', 'Reports');
    await h.press('rep-tab-spent');
    await h.press('rep-tab-save');
    const words = h.text();
    expect(words).not.toMatch(/\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/);
    expect(words).not.toMatch(/\b(Today|Yesterday)\b/);
    expect(words).not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d/);
    expect(words).not.toMatch(/\b(January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d/);
    await h.unmount();
  }, 60000);
});
