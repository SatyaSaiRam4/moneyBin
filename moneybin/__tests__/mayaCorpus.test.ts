/**
 * The phone's local router against the shared regression corpus (Backend/tests/fixtures/maya_corpus.json).
 * Rows marked `local: true` must be understood ON THE PHONE (no network). Rows without it must never be
 * answered locally with a WRONG command (null = "send to the backend" is always safe).
 */
// Node helpers (the tsconfig has no node types; jest runs in node)
declare const require: (m: string) => any;
declare const __dirname: string;
const fs = require('fs');
const path = require('path');
import { routeIntent, type MayaIntent } from '../src/maya/router';

type Row = {
  id: string;
  lang: string;
  text: string;
  local?: boolean;
  expect: {
    intent: string;
    tool: string | null;
    args: Record<string, unknown>;
  };
};
const corpus = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '../../Backend/tests/fixtures/maya_corpus.json'),
    'utf8',
  ),
) as { today: string; rows: Row[] };
const holdout = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '../../Backend/tests/fixtures/maya_holdout.json'),
    'utf8',
  ),
) as { today: string; rows: Row[] };

const TODAY = corpus.today;
const YESTERDAY = '2026-12-18';
const MONTH_START = '2026-12-01';

/** The TS intent the backend-style expectation corresponds to. null = no local equivalent. */
function expected(row: Row): MayaIntent | null {
  const { intent, args } = row.expect;
  switch (intent) {
    case 'navigate':
    case 'open_report':
    case 'generate_report':
    case 'download_report':
      return { type: 'navigate', screen: args.screen as never };
    case 'language':
      return { type: 'language', lang: args.lang as never };
    case 'privacy':
      return { type: 'privacy', on: args.on as boolean };
    case 'stop':
      return { type: 'stop' };
    case 'greeting':
      return { type: 'greeting' };
    case 'needs_review':
      return { type: 'needsReview' };
    case 'spend_total': {
      const from = args.from as string;
      const to = args.to as string;
      const period =
        from === TODAY && to === TODAY
          ? 'today'
          : from === YESTERDAY && to === YESTERDAY
          ? 'yesterday'
          : from === MONTH_START && to === TODAY
          ? 'month'
          : null;
      return period ? { type: 'spend', period } : null;
    }
    case 'add_cash': {
      const r: Record<string, unknown> = {
        type: 'addCash',
        direction: args.direction,
        amountPaise: Math.round((args.amount_rupees as number) * 100),
      };
      if (args.person_name) {
        r.person = args.person_name;
      }
      return r as MayaIntent;
    }
    default:
      return null;
  }
}

function sameFamily(got: MayaIntent, want: MayaIntent | null): boolean {
  if (!want || !got) {
    return false;
  }
  if (got.type !== want.type) {
    return false;
  }
  if (got.type === 'addCash' && want.type === 'addCash') {
    return (
      got.amountPaise === want.amountPaise &&
      got.direction === want.direction &&
      // the phone does not know the user's people: native-script names are matched to "Sagar" on the backend
      (want.person === undefined ||
        !/^[ -~]+$/.test(got.person ?? '') ||
        got.person === want.person)
    );
  }
  const g: Record<string, unknown> = { ...got };
  delete g.purpose;
  return JSON.stringify(g) === JSON.stringify(want);
}

describe('local router vs shared corpus', () => {
  const local = corpus.rows.filter(r => r.local);

  test('there are local rows in all three languages', () => {
    for (const l of ['en', 'te', 'hi']) {
      expect(
        local.filter(r => r.lang === l || (l !== 'en' && r.lang === 'mix'))
          .length,
      ).toBeGreaterThan(5);
    }
  });

  test('every row marked local is understood on the phone', () => {
    const bad = local
      .filter(r => !sameFamily(routeIntent(r.text) as MayaIntent, expected(r)))
      .map(
        r =>
          `${r.id} "${r.text}" -> ${JSON.stringify(
            routeIntent(r.text),
          )} (want ${JSON.stringify(expected(r))})`,
      );
    expect(bad).toEqual([]);
  });

  test('no row is answered locally with a wrong command', () => {
    const wrong: string[] = [];
    for (const r of [...corpus.rows, ...holdout.rows]) {
      if (r.local) {
        continue;
      }
      const got = routeIntent(r.text);
      if (got && !sameFamily(got, expected(r))) {
        wrong.push(
          `${r.id} "${r.text}" -> ${JSON.stringify(got)} (backend says ${
            r.expect.intent
          })`,
        );
      }
    }
    expect(wrong).toEqual([]);
  });

  test('local routing takes well under 300 ms for the whole corpus', () => {
    const t0 = Date.now();
    for (const r of corpus.rows) {
      routeIntent(r.text);
    }
    expect(Date.now() - t0).toBeLessThan(300);
  });
});
