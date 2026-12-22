import { sendPendingNames } from '../src/quickpay/noteSender';

function nameNative(names: { key: string; name: string; phone: string | null }[]) {
  const calls: unknown[][] = [];
  return {
    calls,
    pendingNames: async () => names,
    nameResult: async (...a: unknown[]) => {
      calls.push(['nameResult', ...a]);
    },
    answered: async (k: string) => {
      calls.push(['answered', k]);
    },
  };
}

describe('names are sent as the person only', () => {
  test('a stored sentence is reduced to the name', async () => {
    const n = nameNative([{ key: 'k1', name: 'I paid to Munawar for the books purchase', phone: null }]);
    const api = { postPaymentName: jest.fn(async () => ({ person_id: 'p', person_name: 'Munawar', kept: false })) };
    await sendPendingNames(api as never, n);
    expect(api.postPaymentName).toHaveBeenCalledWith({ event_key: 'k1', name: 'Munawar', phone: null });
  });

  test('a sentence that is not a name is never sent', async () => {
    const n = nameNative([{ key: 'k1', name: 'I think it was something that I bought yesterday at the shop', phone: null }]);
    const api = { postPaymentName: jest.fn() };
    const r = await sendPendingNames(api as never, n);
    expect(r).toEqual({ sent: 0, kept: 0, dropped: 1 });
    expect(api.postPaymentName).not.toHaveBeenCalled();
    expect(n.calls).toEqual([['answered', 'k1']]);
  });

  test('a contact pick keeps its name as it is', async () => {
    const n = nameNative([{ key: 'k1', name: 'Mom (home)', phone: '9876543210' }]);
    const api = { postPaymentName: jest.fn(async () => ({ person_id: 'p', person_name: 'Mom (home)', kept: false })) };
    await sendPendingNames(api as never, n);
    expect(api.postPaymentName).toHaveBeenCalledWith({ event_key: 'k1', name: 'Mom (home)', phone: '9876543210' });
  });
});
