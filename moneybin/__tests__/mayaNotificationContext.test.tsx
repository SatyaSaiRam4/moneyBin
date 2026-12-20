/** Maya opened from a "who was it?" notification knows which payment it is about; a missing payment is harmless. */
import { renderApp } from '../testUtils/appHarness';
import { parseDeepLink } from '../src/services/deepLinks';
import type { Api } from '../src/api/Api';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.useFakeTimers();

test('the notification link carries the payment key, amount and time (never a name or text)', () => {
  const link = parseDeepLink(
    'moneytrack://maya?payment=evt-123&a=45000&t=1797229800000&listen=1&src=notification',
  );
  expect(link).toMatchObject({
    type: 'maya',
    paymentKey: 'evt-123',
    amountPaise: 45000,
    at: 1797229800000,
    listen: true,
    source: 'notification',
  });
});

test('opened with a payment, Maya loads that payment and sends it as the conversation context', async () => {
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  const api = h.api as Api;
  const tx = (await h.settle(api.listTransactions({ limit: 1 }))).items[0];
  const get = jest.spyOn(api, 'getTransaction');
  const chat = jest.spyOn(api, 'mayaChat');
  await h.go('home', 'Maya', {
    transactionId: tx.id,
    utterance: 'what was this payment for',
  });
  expect(get).toHaveBeenCalledWith(tx.id);
  expect(chat.mock.calls.length).toBeGreaterThan(0);
  expect(chat.mock.calls[0][0].context).toEqual({ transaction_id: tx.id });
  await h.unmount();
}, 30000);

test('if the payment cannot be loaded (offline / not synced) no context is sent and Maya still answers', async () => {
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  const api = h.api as Api;
  jest.spyOn(api, 'getTransaction').mockRejectedValue(new Error('offline'));
  const chat = jest.spyOn(api, 'mayaChat');
  await h.go('home', 'Maya', {
    transactionId: 'does-not-exist',
    utterance: 'who owes me money',
  });
  for (const call of chat.mock.calls) {
    expect(call[0].context).toBeUndefined();
  }
  expect(h.text()).not.toContain('Something went wrong');
  await h.unmount();
}, 30000);
