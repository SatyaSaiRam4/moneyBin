/** The phone's names-only list of people ("Is it Gangadhar?"): sent when the app opens, at most every 10 minutes. */
import { PEOPLE_SYNC_GAP_MS, resetPeopleSync, syncPeopleNames, toPhoneList } from '../src/quickpay/peopleSync';

const rows = [
  { id: 'p1', name: ' Gangadhar ', aliases: ['bosetti gangadhar', ''] },
  { id: '', name: 'No id', aliases: [] },
  { id: 'p2', name: '  ', aliases: [] },
  { id: 'p3', name: 'Shekar Ad', aliases: undefined as unknown as string[] },
];

beforeEach(() => resetPeopleSync());

test('keeps id + name + other names only, drops blanks', () => {
  expect(toPhoneList(rows)).toEqual([
    { id: 'p1', name: 'Gangadhar', aliases: ['bosetti gangadhar'] },
    { id: 'p3', name: 'Shekar Ad', aliases: [] },
  ]);
});

test('sends the list to the phone, then waits before asking the server again', async () => {
  const api = { personNames: jest.fn(async () => ({ items: rows })) };
  const native = { isSupported: () => true, setPeople: jest.fn(async () => undefined) };
  expect(await syncPeopleNames(api, native, { now: 1_000 })).toBe(2);
  expect(native.setPeople).toHaveBeenCalledWith(toPhoneList(rows));
  expect(await syncPeopleNames(api, native, { now: 1_000 + PEOPLE_SYNC_GAP_MS - 1 })).toBeNull();
  expect(api.personNames).toHaveBeenCalledTimes(1);
  expect(await syncPeopleNames(api, native, { now: 1_000 + PEOPLE_SYNC_GAP_MS })).toBe(2);
  expect(await syncPeopleNames(api, native, { now: 1_000 + PEOPLE_SYNC_GAP_MS + 1, force: true })).toBe(2);
});

test('offline keeps the old list and tries again next time; no native side does nothing', async () => {
  const native = { isSupported: () => true, setPeople: jest.fn(async () => undefined) };
  const down = { personNames: jest.fn(async () => { throw new Error('offline'); }) };
  expect(await syncPeopleNames(down, native, { now: 5 })).toBeNull();
  expect(native.setPeople).not.toHaveBeenCalled();
  const up = { personNames: jest.fn(async () => ({ items: [] })) };
  expect(await syncPeopleNames(up, native, { now: 6 })).toBe(0);
  const none = { isSupported: () => false, setPeople: jest.fn(async () => undefined) };
  resetPeopleSync();
  expect(await syncPeopleNames(up, none, { now: 7 })).toBeNull();
});
