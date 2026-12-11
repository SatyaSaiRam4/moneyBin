import { createMockApi } from '../src/api/mock/mockApi';
import { sagarYear } from '../src/api/mock/seed';
import { istToUtcISO } from '../src/utils/date';

const NOW = new Date('2026-12-11T06:30:00.000Z'); // 11 Dec 2026, 12:00 IST

function setup() {
  return createMockApi({ latencyMs: 0, now: () => NOW });
}

async function sagarK(api: ReturnType<typeof setup>) {
  const people = await api.listPersons('Sagar K');
  const p = people.find(x => x.display_name === 'Sagar K');
  if (!p) {
    throw new Error('Sagar K missing from seed');
  }
  return p;
}

describe('mock API — blueprint Sagar example', () => {
  test('uses this December once Dec 9 has passed', () => {
    expect(sagarYear(NOW)).toBe(2026);
    expect(sagarYear(new Date('2026-06-01T00:00:00Z'))).toBe(2025);
  });

  test('person summary: sent 8,500 / received 6,000 / net 2,500 / outstanding loan 2,000', async () => {
    const api = setup();
    const p = await sagarK(api);
    const s = await api.getPersonSummary(p.id);
    expect(s.total_sent_paise).toBe(850000);
    expect(s.total_received_paise).toBe(600000);
    expect(s.net_outgoing_paise).toBe(250000);
    expect(s.receivable_outstanding_paise).toBe(200000);
    expect(s.payable_outstanding_paise).toBe(0);
    expect(s.transaction_count).toBe(5);
    expect(s.obligations).toHaveLength(1);
    expect(s.obligations[0]).toMatchObject({
      direction: 'receivable',
      principal_paise: 500000,
      allocated_paise: 300000,
      outstanding_paise: 200000,
      state: 'open',
    });
    // gifts never create obligations
    const kinds = s.by_kind.map(k => k.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        'loan_given',
        'repayment_received',
        'gift_given',
        'gift_received',
      ]),
    );
  });

  test('a further repayment allocates FIFO and settles the loan', async () => {
    const api = setup();
    const p = await sagarK(api);
    await api.createTransaction({
      amount_paise: 200000,
      direction: 'in',
      kind: 'repayment_received',
      occurred_at: istToUtcISO(2026, 12, 10, 10),
      person_id: p.id,
    });
    const s = await api.getPersonSummary(p.id);
    expect(s.receivable_outstanding_paise).toBe(0);
    expect(s.obligations[0].state).toBe('settled');
    expect(s.net_outgoing_paise).toBe(50000);
  });

  test('pending and failed payments do not count; a new loan creates an obligation', async () => {
    const api = setup();
    const p = await sagarK(api);
    await api.createTransaction({
      amount_paise: 100000,
      direction: 'out',
      kind: 'loan_given',
      status: 'pending',
      occurred_at: istToUtcISO(2026, 12, 10, 11),
      person_id: p.id,
    });
    let s = await api.getPersonSummary(p.id);
    expect(s.total_sent_paise).toBe(850000);
    expect(s.receivable_outstanding_paise).toBe(200000);

    const t = await api.createTransaction({
      amount_paise: 100000,
      direction: 'out',
      kind: 'loan_given',
      occurred_at: istToUtcISO(2026, 12, 10, 12),
      person_id: p.id,
    });
    s = await api.getPersonSummary(p.id);
    expect(s.receivable_outstanding_paise).toBe(300000);
    expect(s.obligations).toHaveLength(2);

    await api.updateTransaction(t.id, { status: 'failed' });
    s = await api.getPersonSummary(p.id);
    expect(s.receivable_outstanding_paise).toBe(200000);
  });

  test('range filter restricts totals', async () => {
    const api = setup();
    const p = await sagarK(api);
    const s = await api.getPersonSummary(p.id, {
      from: '2026-12-04',
      to: '2026-12-08',
    });
    expect(s.total_sent_paise).toBe(150000);
    expect(s.total_received_paise).toBe(300000);
  });

  test('review inbox has duplicates, missing purpose, pending and refunds', async () => {
    const api = setup();
    const inbox = await api.getReconciliation();
    expect(inbox.duplicate_candidates.length).toBeGreaterThan(0);
    expect(inbox.missing_purpose.length).toBeGreaterThan(0);
    expect(inbox.pending_too_long.length).toBeGreaterThan(0);
    expect(inbox.unmatched_refunds.length).toBeGreaterThan(0);
    expect(
      inbox.uncertain_person.some(t => t.counterparty_raw === 'SAGAR'),
    ).toBe(true);
  });

  test('seed volume and dashboard math', async () => {
    const api = setup();
    const page = await api.listTransactions({ limit: 500 });
    expect(page.total).toBeGreaterThanOrEqual(55);
    const d = await api.getDashboard('2026-12');
    expect(d.cash_flow_paise).toBe(d.income_paise - d.expense_paise);
    expect(d.receivable_paise).toBeGreaterThanOrEqual(200000);
    expect(d.daily_spend).toHaveLength(11);
  });

  test('safe to spend follows the contract formula', async () => {
    const api = setup();
    const r = await api.getSafeToSpend({
      available_paise: 5000000,
      essentials_paise: 1000000,
      savings_paise: 500000,
      buffer_paise: 200000,
    });
    const expected = Math.floor(
      Math.max(0, 5000000 - 1000000 - r.obligations_paise - 500000 - 200000) /
        Math.max(1, r.remaining_days),
    );
    expect(r.remaining_days).toBe(21);
    expect(r.safe_daily_paise).toBe(expected);
  });

  test('CSV import preview flags errors and confirms rows', async () => {
    const api = setup();
    const csv =
      'Date,Narration,Debit,Credit\n02/12/2026,UPI/TEST,100.00,\n31/13/2026,BAD,5,\n03/12/2026,SALARY,,5000\n';
    const job = await api.createImport(csv);
    expect(job.row_count).toBe(3);
    expect(job.error_count).toBe(1);
    const before = (await api.listTransactions({ limit: 1000 })).total;
    await api.confirmImport(job.id, []);
    const after = (await api.listTransactions({ limit: 1000 })).total;
    expect(after - before).toBe(2);
  });
});
