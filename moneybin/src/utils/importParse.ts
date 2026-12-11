import type { Direction, ImportMapping, ImportRowData } from '../api/types';
import { parseCsv } from './csv';
import { istToUtcISO } from './date';
import { parseRupeesToPaise } from './money';

export const MAPPING_FIELDS: {
  key: keyof ImportMapping;
  label: string;
  hint: string;
}[] = [
  { key: 'date', label: 'Date', hint: 'Transaction date' },
  {
    key: 'amount',
    label: 'Amount',
    hint: 'Signed amount (negative = money out)',
  },
  { key: 'debit', label: 'Debit', hint: 'Money out column (if split)' },
  { key: 'credit', label: 'Credit', hint: 'Money in column (if split)' },
  { key: 'description', label: 'Description', hint: 'Narration / payee' },
  { key: 'reference', label: 'Reference', hint: 'UTR / Ref no.' },
];

/** Guess a column mapping from header names. */
export function guessMapping(headers: string[]): ImportMapping {
  const find = (re: RegExp) => headers.find(h => re.test(h.toLowerCase()));
  const m: ImportMapping = {
    date: find(/date/),
    debit: find(/debit|withdraw|dr\b/),
    credit: find(/credit|deposit|cr\b/),
    description: find(/desc|narration|particular|remark|payee|details/),
    reference: find(/ref|utr|cheque|txn ?id/),
  };
  if (!m.debit && !m.credit) {
    m.amount = find(/amount|amt|value/);
  }
  (Object.keys(m) as (keyof ImportMapping)[]).forEach(k => {
    if (!m[k]) {
      delete m[k];
    }
  });
  return m;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/** Parse common Indian bank date formats into an ISO UTC instant (noon IST). */
export function parseImportDate(raw: string): string | null {
  const s = raw.trim();
  let y: number;
  let m: number;
  let d: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (r) {
    y = +r[1];
    m = +r[2];
    d = +r[3];
  } else if ((r = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(s))) {
    d = +r[1];
    m = +r[2];
    y = +r[3] < 100 ? 2000 + +r[3] : +r[3];
  } else if (
    (r = /^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-](\d{2,4})$/.exec(s))
  ) {
    d = +r[1];
    m = MONTHS[r[2].toLowerCase()] ?? 0;
    y = +r[3] < 100 ? 2000 + +r[3] : +r[3];
  } else {
    return null;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) {
    return null;
  }
  return istToUtcISO(y, m, d, 12, 0);
}

export interface ParsedImport {
  headers: string[];
  rows: { row_number: number; data: ImportRowData; error: string | null }[];
}

export function parseImport(
  csvText: string,
  mapping?: ImportMapping,
): ParsedImport {
  const table = parseCsv(csvText);
  if (!table.length) {
    return { headers: [], rows: [] };
  }
  const headers = table[0];
  const map =
    mapping && Object.keys(mapping).length ? mapping : guessMapping(headers);
  const col = (name?: string) => (name ? headers.indexOf(name) : -1);
  const iDate = col(map.date);
  const iAmt = col(map.amount);
  const iDr = col(map.debit);
  const iCr = col(map.credit);
  const iDesc = col(map.description);
  const iRef = col(map.reference);

  const rows = table.slice(1).map((cells, idx) => {
    const get = (i: number) => (i >= 0 ? cells[i] ?? '' : '');
    const errors: string[] = [];
    const occurred_at = iDate >= 0 ? parseImportDate(get(iDate)) : null;
    if (!occurred_at) {
      errors.push(
        iDate < 0 ? 'No date column mapped' : `Unreadable date "${get(iDate)}"`,
      );
    }
    let amount_paise: number | null = null;
    let direction: Direction | null = null;
    if (iDr >= 0 || iCr >= 0) {
      const dr = get(iDr) ? parseRupeesToPaise(get(iDr)) : null;
      const cr = get(iCr) ? parseRupeesToPaise(get(iCr)) : null;
      if (dr && dr !== 0) {
        amount_paise = Math.abs(dr);
        direction = 'out';
      } else if (cr && cr !== 0) {
        amount_paise = Math.abs(cr);
        direction = 'in';
      }
    } else if (iAmt >= 0) {
      const raw = get(iAmt);
      const v = parseRupeesToPaise(raw.replace(/\s*(dr|cr)$/i, ''));
      if (v !== null && v !== 0) {
        amount_paise = Math.abs(v);
        direction = v < 0 || /dr$/i.test(raw) ? 'out' : 'in';
      }
    }
    if (amount_paise === null) {
      errors.push('Missing or invalid amount');
    }
    return {
      row_number: idx + 2,
      data: {
        occurred_at,
        amount_paise,
        direction,
        counterparty_raw: get(iDesc) || null,
        reference: get(iRef) || null,
        note: null,
      },
      error: errors.length ? errors.join('; ') : null,
    };
  });
  return { headers, rows };
}
