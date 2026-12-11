import { ApiError } from '../src/api/client';
import { monthFromQuestion, recordedPurpose } from '../src/api/mock/mockAi';
import { createMockApi } from '../src/api/mock/mockApi';
import { maskAmounts } from '../src/screens/ai/aiShared';

const NOW = new Date('2026-12-11T06:30:00.000Z'); // 11 Dec 2026, 12:00 IST

function setup() {
  return createMockApi({ latencyMs: 0, now: () => NOW });
}

async function allow(api: ReturnType<typeof setup>) {
  await api.setConsent({ scope: 'ai', granted: true, version: 'ai-gemini-1' });
}

describe('mock AI assistant (demo mode)', () => {
  test('asking requires the ai consent', async () => {
    const api = setup();
    await expect(api.askAi('How much did I spend?')).rejects.toBeInstanceOf(
      ApiError,
    );
    await expect(api.askAi('x')).rejects.toMatchObject({ status: 403 });
    const s = await api.getAiSuggestions();
    expect(s.consent_granted).toBe(false);
    expect(s.items.length).toBeGreaterThan(2);
  });

  test('Sagar K owes ₹2,000; plain "Sagar" is ambiguous', async () => {
    const api = setup();
    await allow(api);
    const r = await api.askAi('How much does Sagar K owe me?');
    expect(r.answer).toContain('Sagar K owes you ₹2,000');
    expect(r.citations[0]).toMatchObject({ type: 'person', label: 'Sagar K' });
    expect(r.disclaimer).toMatch(/Not financial advice/);
    const amb = await api.askAi('How much does Sagar owe me?');
    expect(amb.answer).toMatch(/Which one did you mean/);
    expect(amb.citations.map(c => c.label).sort()).toEqual([
      'Sagar K',
      'Sagar M',
    ]);
  });

  test('category spend is computed from records with transaction citations', async () => {
    const api = setup();
    await allow(api);
    const r = await api.askAi('How much did I spend on food this month?');
    expect(r.answer).toMatch(/on Food & Dining in December 2026/);
    expect(r.tools_used).toEqual(['get_category_spend']);
    expect(r.citations.some(c => c.type === 'transaction')).toBe(true);
  });

  test('unknown purposes are stated, never guessed', async () => {
    const api = setup();
    await allow(api);
    const kiran = (await api.listPersons('Kiran'))[0];
    await api.createTransaction({
      amount_paise: 120000,
      direction: 'out',
      occurred_at: '2026-11-14T05:00:00.000Z',
      person_id: kiran.id,
    });
    const r = await api.askAi('What did I pay Kiran for in November?');
    expect(r.answer).toContain('₹1,200');
    expect(r.answer).toMatch(/purpose not recorded \(unknown\)/);
    expect(r.answer).toMatch(/won’t guess/);
  });

  test('history is kept and can be cleared; insights are evidence-based', async () => {
    const api = setup();
    await allow(api);
    const a = await api.askAi('Who owes me money right now?');
    await api.askAi('Am I over any budget?', a.conversation_id);
    const h = await api.getAiHistory(a.conversation_id);
    expect(h.map(m => m.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
    expect(await api.clearAiHistory()).toEqual({ deleted: 4 });
    expect(await api.getAiHistory()).toEqual([]);
    const ins = await api.getAiInsights();
    expect(ins.length).toBeGreaterThanOrEqual(3);
    expect(ins.length).toBeLessThanOrEqual(5);
    expect(ins.find(i => i.kind === 'owed_to_you')?.body).toContain('₹');
  });

  test('helpers', () => {
    expect(monthFromQuestion('in November', NOW)).toBe('2026-11');
    expect(monthFromQuestion('last month', NOW)).toBe('2026-11');
    expect(monthFromQuestion('in March', NOW)).toBe('2026-03');
    expect(monthFromQuestion('this month', NOW)).toBe('2026-12');
    expect(
      recordedPurpose({
        note: null,
        category_name: null,
        kind: 'unclassified',
      } as never),
    ).toBeNull();
    expect(maskAmounts('You spent ₹1,23,456.50 and Rs. 200', true)).toBe(
      'You spent ₹ •••• and ₹ ••••',
    );
    expect(maskAmounts('₹500', false)).toBe('₹500');
  });
});
