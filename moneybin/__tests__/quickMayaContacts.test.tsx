/** The Maya card's "Contacts" chip: one contact (name + number) is saved as the name, then Maya asks what it was for. */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

const mockPostName = jest.fn(async () => ({ person_id: 'p1', person_name: 'Munawar Khan', kept: false }));
const mockNameResult = jest.fn(async () => undefined);
const mockQueueName = jest.fn(async () => true);
const mockPick = jest.fn(async () => ({ name: 'Munawar Khan', phone: '9876543210' }));

jest.mock('../src/native/quickPay', () => ({
  quickPay: {
    isSupported: () => true,
    getRequest: async () => ({ eventKey: 'evt-1', line: 'Paid ₹250', hidden: false, locked: false }),
    nameResult: (...a: unknown[]) => (mockNameResult as any)(...a),
    queueName: (...a: unknown[]) => (mockQueueName as any)(...a),
    queueNote: async () => true,
    noteResult: async () => undefined,
    openApp: async () => undefined,
    closeCard: async () => undefined,
  },
}));
jest.mock('../src/native/contactPicker', () => ({
  contactPicker: { isSupported: () => true, pick: (...a: unknown[]) => (mockPick as any)(...a) },
}));
jest.mock('../src/quickpay/prefsLite', () => ({
  readPrefsLite: async () => ({ language: 'en', maya: { enabled: false, onlineListening: false, speak: false } }),
}));
jest.mock('../src/quickpay/liveApi', () => ({
  getBackgroundApi: async () => ({ postPaymentName: (...a: unknown[]) => (mockPostName as any)(...a) }),
  isSignedOutError: () => false,
}));
jest.mock('../src/native/speechToText', () => ({
  speechToText: { cancel: async () => undefined, listen: async () => ({ text: '' }), onPartial: () => ({ remove() {} }) },
}));
jest.mock('../src/native/textToSpeech', () => ({
  textToSpeech: { stop: async () => undefined, speak: async () => undefined },
}));

import { QuickMaya } from '../src/quickpay/QuickMaya';

const flush = async () => {
  for (let i = 0; i < 6; i++) {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
  }
};

test('Contacts chip saves the picked contact as the name (with the number) and asks what it was for', async () => {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<QuickMaya />);
  });
  await flush();
  const chip = tree.root.findAll(n => n.props.testID === 'qm-contacts' && n.props.onPress)[0];
  expect(chip).toBeDefined();
  await ReactTestRenderer.act(async () => {
    await chip.props.onPress();
  });
  await flush();
  expect(mockPick).toHaveBeenCalled();
  expect(mockPostName).toHaveBeenCalledWith({ event_key: 'evt-1', name: 'Munawar Khan', phone: '9876543210' });
  expect(mockNameResult).toHaveBeenCalledWith('evt-1', 'sent', 'Munawar Khan', 'purpose');
  // the next stage: the chip is gone (the name is known) and the purpose is asked
  expect(tree.root.findAll(n => n.props.testID === 'qm-contacts').length).toBe(0);
});
