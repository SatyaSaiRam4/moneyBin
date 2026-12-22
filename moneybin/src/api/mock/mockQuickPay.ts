import { ApiError } from '../client';
import type { QuickPayApi } from '../quickpayTypes';
import type { MockDb } from './db';

type Respond = <T>(fn: () => T) => Promise<T>;

/** Demo mode has no captured events, so a payment note never finds a payment. */
export function createMockQuickPay(_db: MockDb, respond: Respond): QuickPayApi {
  const none = () =>
    respond<never>(() => {
      throw new ApiError('not_found', 'payment not found', 404);
    });
  return {
    postPaymentName: none,
    postPaymentNote: none,
    mayaPaymentNote: none,
    personNames: () => respond(() => ({ items: [] })),
  };
}
