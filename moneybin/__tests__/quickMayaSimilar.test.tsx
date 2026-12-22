/**
 * "Is it Gangadhar?": the alert printed a name that is only SIMILAR to one of the user's people. The small Maya
 * card asks first (Yes / No, or a spoken yes / no). A name the user says that is only similar to someone ("shekar"
 * vs "Shekar Ad") gets one button per person + "Someone new".
 */
declare const require: (m: string) => any;
declare const __dirname: string;
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

const mockPostName = jest.fn(async (..._a: unknown[]) => ({ person_id: 'p1', person_name: 'Gangadhar', kept: false }));
const mockNameResult = jest.fn(async (..._a: unknown[]) => undefined);
const mockQueueName = jest.fn(async (..._a: unknown[]) => true);
const mockAddAlias = jest.fn(async (..._a: unknown[]) => undefined);
const mockConfirm = jest.fn(async (..._a: unknown[]) => ({ id: 'a1', status: 'done' }));
const mockPaymentNote = jest.fn();
const mockListen = jest.fn(async (..._a: unknown[]) => ({ text: '' }));
let mockRequest: Record<string, unknown> = {};
let mockSpeak = false;

jest.mock('../src/native/quickPay', () => ({
  quickPay: {
    isSupported: () => true,
    getRequest: async () => mockRequest,
    nameResult: (...a: unknown[]) => mockNameResult(...a),
    queueName: (...a: unknown[]) => mockQueueName(...a),
    addPersonAlias: (...a: unknown[]) => mockAddAlias(...a),
    queueNote: async () => true,
    noteResult: async () => undefined,
    openApp: async () => undefined,
    closeCard: async () => undefined,
  },
}));
jest.mock('../src/native/contactPicker', () => ({
  contactPicker: { isSupported: () => false, pick: async () => null },
}));
jest.mock('../src/quickpay/prefsLite', () => ({
  readPrefsLite: async () => ({
    language: 'en',
    maya: { enabled: mockSpeak, onlineListening: false, speak: mockSpeak },
  }),
}));
jest.mock('../src/quickpay/liveApi', () => ({
  getBackgroundApi: async () => ({
    postPaymentName: (...a: unknown[]) => mockPostName(...a),
    mayaPaymentNote: (...a: unknown[]) => mockPaymentNote(...a),
    mayaConfirm: (...a: unknown[]) => mockConfirm(...a),
    mayaCancel: async () => undefined,
  }),
  isSignedOutError: () => false,
}));
jest.mock('../src/native/speechToText', () => ({
  speechToText: {
    cancel: async () => undefined,
    listen: (...a: unknown[]) => mockListen(...a),
    onPartial: () => ({ remove() {} }),
  },
}));
jest.mock('../src/native/textToSpeech', () => ({
  textToSpeech: { stop: async () => undefined, speak: async () => undefined },
}));

import { personChoices, QuickMaya } from '../src/quickpay/QuickMaya';
import { quickPayWords } from '../src/quickpay/words';
import { translate } from '../src/i18n';

const flush = async () => {
  for (let i = 0; i < 10; i++) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};

const textOf = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root
    .findAll(n => typeof n.type === 'string' && n.type === 'Text')
    .map(n => n.children.filter(c => typeof c === 'string').join(''))
    .join(' | ');

const byId = (tree: ReactTestRenderer.ReactTestRenderer, id: string) =>
  tree.root.findAll(n => n.props.testID === id && n.props.onPress)[0];

async function open() {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<QuickMaya />);
  });
  await flush();
  return tree;
}

const GANGA = {
  eventKey: 'evt-1',
  line: 'Got ₹1',
  hidden: false,
  locked: false,
  named: true,
  who: 'BOSETTI GANGADHAR',
  printed: 'BOSETTI GANGADHAR',
  candidate: { id: 'p1', name: 'Gangadhar' },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockSpeak = false;
  mockRequest = GANGA;
});

describe('the alert name is similar to one person: "Is it Gangadhar?"', () => {
  it('asks first, with Yes / No', async () => {
    const tree = await open();
    expect(textOf(tree)).toContain('Is it Gangadhar?');
    expect(textOf(tree)).toContain('On the alert: BOSETTI GANGADHAR');
    expect(byId(tree, 'qm-person-yes')).toBeDefined();
    expect(byId(tree, 'qm-person-no')).toBeDefined();
    expect(mockPostName).not.toHaveBeenCalled();
  });

  it('Yes attaches the payment to that person, remembers the printed name, then asks what for', async () => {
    const tree = await open();
    await ReactTestRenderer.act(async () => {
      await byId(tree, 'qm-person-yes').props.onPress();
    });
    await flush();
    expect(mockPostName).toHaveBeenCalledWith({ event_key: 'evt-1', name: 'BOSETTI GANGADHAR', person_id: 'p1' });
    expect(mockNameResult).toHaveBeenCalledWith('evt-1', 'sent', 'Gangadhar', 'purpose');
    expect(mockAddAlias).toHaveBeenCalledWith('p1', 'BOSETTI GANGADHAR');
    expect(byId(tree, 'qm-person-yes')).toBeUndefined();
    expect(textOf(tree)).toContain('Gangadhar');
  });

  it('No keeps the name as printed (a new person), then asks what for', async () => {
    const tree = await open();
    await ReactTestRenderer.act(async () => {
      await byId(tree, 'qm-person-no').props.onPress();
    });
    await flush();
    expect(mockPostName).toHaveBeenCalledWith({ event_key: 'evt-1', name: 'BOSETTI GANGADHAR' });
    expect(mockNameResult).toHaveBeenCalledWith('evt-1', 'sent', 'BOSETTI GANGADHAR', 'purpose');
    expect(mockAddAlias).not.toHaveBeenCalled();
  });

  it('not uploaded yet (404): the chosen person waits on the phone', async () => {
    const { ApiError } = require('../src/api/client');
    mockPostName.mockImplementationOnce(async () => {
      throw new ApiError('not_found', 'payment not found', 404);
    });
    const tree = await open();
    await ReactTestRenderer.act(async () => {
      await byId(tree, 'qm-person-yes').props.onPress();
    });
    await flush();
    expect(mockQueueName).toHaveBeenCalledWith('evt-1', 'Gangadhar');
    expect(mockAddAlias).toHaveBeenCalledWith('p1', 'BOSETTI GANGADHAR');
  });

  it('a spoken "yes" answers it', async () => {
    mockSpeak = true;
    mockListen.mockImplementationOnce(async () => ({ text: 'yes' }));
    await open();
    await flush();
    expect(mockPostName).toHaveBeenCalledWith({ event_key: 'evt-1', name: 'BOSETTI GANGADHAR', person_id: 'p1' });
  });

  it('no candidate: the card asks what for, as before', async () => {
    mockRequest = { ...GANGA, candidate: null };
    const tree = await open();
    expect(textOf(tree)).not.toContain('Is it');
    expect(byId(tree, 'qm-person-yes')).toBeUndefined();
  });
});

describe('the user says a name that is only similar: "Is it Shekar Ad?"', () => {
  const action = {
    id: 'a1',
    kind: 'correct_transaction',
    summary: 'Is it Shekar Ad?',
    status: 'proposed',
    expires_at: '2030-01-01T00:00:00Z',
    fields: {
      transaction_id: 't1',
      person_name: 'Shekar',
      set_person: true,
      person_choices: [{ person_id: 'p2', person_name: 'Shekar Ad' }],
    },
  };

  async function typeName(tree: ReactTestRenderer.ReactTestRenderer, words: string) {
    const input = tree.root.findAll(n => n.props.onChangeText && n.props.onSubmitEditing)[0];
    await ReactTestRenderer.act(async () => {
      input.props.onChangeText(words);
    });
    await ReactTestRenderer.act(async () => {
      await input.props.onSubmitEditing();
    });
    await flush();
  }

  beforeEach(() => {
    mockRequest = { eventKey: 'evt-2', line: 'Paid ₹250', hidden: false, locked: false };
    mockPaymentNote.mockImplementation(async () => action);
  });

  it('shows one button per similar person and "Someone new"', async () => {
    const tree = await open();
    await typeName(tree, 'shekar');
    expect(textOf(tree)).toContain('Is it Shekar Ad?');
    expect(textOf(tree)).toContain('Yes, Shekar Ad');
    expect(byId(tree, 'qm-someone-new')).toBeDefined();
  });

  it('a person button confirms with that person', async () => {
    const tree = await open();
    await typeName(tree, 'shekar');
    await ReactTestRenderer.act(async () => {
      await byId(tree, 'qm-choice-p2').props.onPress();
    });
    await flush();
    expect(mockConfirm).toHaveBeenCalledWith('a1', expect.any(String), { person_id: 'p2' }, expect.anything());
    expect(mockNameResult).toHaveBeenCalledWith('evt-2', 'sent', 'Shekar Ad', 'purpose');
  });

  it('"Someone new" asks the plain question, and Yes saves the name as said', async () => {
    const tree = await open();
    await typeName(tree, 'shekar');
    await ReactTestRenderer.act(async () => {
      byId(tree, 'qm-someone-new').props.onPress();
    });
    await flush();
    expect(textOf(tree)).toContain('Shekar');
    expect(textOf(tree)).not.toContain('Is it');
    const yes = tree.root.findAll(
      n => n.props.accessibilityRole === 'button' && n.props.onPress &&
        n.findAll(c => c.children?.includes?.('Yes')).length > 0,
    )[0];
    await ReactTestRenderer.act(async () => {
      await yes.props.onPress();
    });
    await flush();
    expect(mockConfirm).toHaveBeenCalledWith('a1', expect.any(String), undefined, expect.anything());
  });

  it('personChoices keeps at most three well-formed choices', () => {
    const many = {
      ...action,
      fields: {
        person_choices: [
          { person_id: 'a', person_name: 'A' },
          { person_id: 'b' },
          { person_id: 'c', person_name: 'C' },
          { person_id: 'd', person_name: 'D' },
          { person_id: 'e', person_name: 'E' },
        ],
      },
    };
    expect(personChoices(many as never).map(c => c.person_id)).toEqual(['a', 'c', 'd']);
    expect(personChoices(null)).toEqual([]);
  });
});

describe('notification words', () => {
  it('carry the one-line "Is it {name}?" title to the phone, in every language', () => {
    for (const lang of ['en', 'te', 'hi'] as const) {
      const w = quickPayWords((k, v) => translate(lang, k, v));
      expect(w.ask_person).toContain('{name}');
    }
    expect(quickPayWords((k, v) => translate('en', k, v)).ask_person).toBe('Is it {name}?');
  });
});

describe('shared matcher corpus', () => {
  it('the three copies are byte-identical (server, app, phone)', () => {
    const fs = require('fs');
    const path = require('path');
    const root = path.join(__dirname, '..', '..');
    const files = [
      path.join(root, 'Backend', 'tests', 'data', 'person_match_corpus.json'),
      path.join(__dirname, 'data', 'person_match_corpus.json'),
      path.join(root, 'moneybin', 'android', 'app', 'src', 'test', 'resources', 'person_match_corpus.json'),
    ].map((f: string) => fs.readFileSync(f));
    expect(files[1].equals(files[0])).toBe(true);
    expect(files[2].equals(files[0])).toBe(true);
    const corpus = JSON.parse(files[0].toString('utf8'));
    const kinds = new Set(corpus.map((c: { kind: string }) => c.kind));
    expect([...kinds].sort()).toEqual(['exact', 'none', 'similar']);
  });
});
