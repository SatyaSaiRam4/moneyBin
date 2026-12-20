import { personsResource } from '../src/api/resources/persons';

describe('person timeline against an older server', () => {
  it('fills in labels, months and totals so the page still opens', async () => {
    const http = {
      request: jest.fn().mockResolvedValue({
        items: [
          {
            id: 'a',
            direction: 'in',
            amount_paise: 500,
            occurred_at: '2026-05-03T10:00:00Z',
          },
          {
            id: 'b',
            direction: 'out',
            amount_paise: 200,
            occurred_at: '2026-04-01T10:00:00Z',
          },
        ],
        total: 2,
        limit: 40,
        offset: 0,
      }),
    };
    const api = personsResource(http as never);
    const r = await api.getPersonTimeline('p1', {});
    expect(r.items[0].source_labels).toEqual([]);
    expect(r.totals).toMatchObject({
      got_paise: 500,
      paid_paise: 200,
      count: 2,
    });
    expect(r.months.map(m => m.month)).toEqual(['2026-05', '2026-04']);
    expect(r.next_cursor).toBeNull();
  });
});
