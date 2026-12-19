/**
 * Demo mode: a scripted Maya over the in-memory mock db. No network, no AI.
 * Questions are answered by the same deterministic engine as demo "Ask" (answerQuestion); money
 * commands become proposals that must be confirmed, exactly like the real server.
 */
import type { Api } from '../Api';
import { ApiError } from '../client';
import type {
  MayaAction,
  MayaApi,
  MayaChatResponse,
  MayaProposalFields,
} from '../mayaTypes';
import type { UUID } from '../types';
import { routeIntent } from '../../maya/router';
import { uuid } from '../../utils/id';
import { formatPaise } from '../../utils/money';
import type { MockDb } from './db';
import { AI_DISCLAIMER } from './mockAi';

type Respond = <T>(fn: () => T) => Promise<T>;

const TTL_MS = 30 * 60 * 1000;

type Stored = MayaAction & { key?: string; created: number };

/** The public view of a stored action (without the demo's bookkeeping fields). */
function view(a: Stored): MayaAction {
  return {
    id: a.id,
    kind: a.kind,
    summary: a.summary,
    fields: a.fields,
    expires_at: a.expires_at,
    status: a.status,
    result: a.result,
  };
}

function summaryFor(kind: MayaAction['kind'], f: MayaProposalFields): string {
  const amt = f.amount_paise ? formatPaise(f.amount_paise) : '';
  if (kind === 'create_cash_transaction') {
    const verb = f.direction === 'in' ? 'received from' : 'paid to';
    const base = f.person_name
      ? `Record ${amt} as ${verb} ${f.person_name}`
      : `Record ${amt} as ${
          f.direction === 'in' ? 'money received' : 'money paid'
        }`;
    return `${base}${f.purpose ? ` for ${f.purpose}` : ''}?`;
  }
  if (kind === 'add_due') {
    return f.direction === 'receivable'
      ? `Note that ${f.person_name} will give you ${amt}?`
      : `Note that you will give ${f.person_name} ${amt}?`;
  }
  return `Add ${f.person_name} to people?`;
}

export function createMockMaya(
  db: MockDb,
  respond: Respond,
  getApi: () => Api,
): MayaApi {
  const actions = new Map<UUID, Stored>();
  const consented = () => db.consents.some(c => c.scope === 'ai' && c.granted);

  const propose = (
    kind: MayaAction['kind'],
    fields: MayaProposalFields,
  ): MayaAction => {
    const created = db.now().getTime();
    const a = {
      id: uuid(),
      kind,
      summary: summaryFor(kind, fields),
      fields,
      expires_at: new Date(created + TTL_MS).toISOString(),
      status: 'proposed' as const,
      result: null,
      created,
    };
    actions.set(a.id, a);
    return view(a);
  };

  const personHint = (name?: string | null) => {
    if (!name) {
      return {};
    }
    const p = db.persons.find(
      x => x.display_name.toLowerCase() === name.toLowerCase(),
    );
    return p
      ? { person_id: p.id, person_name: p.display_name, new_person: false }
      : { person_id: null, person_name: name, new_person: true };
  };

  return {
    mayaWarmup: () =>
      respond(() => ({
        status: 'ok',
        ai_available: true,
        provider: 'demo',
        model: null,
        db_ms: 0,
      })),

    mayaUsage: () =>
      respond(() => ({
        requests_today: 0,
        request_limit: 50,
        tokens_today: 0,
        token_limit: 200000,
        plan: 'free' as const,
        requests_remaining: 50,
        tokens_remaining: 200000,
      })),

    mayaChat: async body => {
      const local = await respond<MayaChatResponse | null>(() => {
        if (!consented()) {
          throw new ApiError('forbidden', 'Allow Maya first', 403, {
            scope: 'ai',
          });
        }
        const text = body.text.trim();
        if (!text) {
          throw new ApiError('validation_error', 'Say something', 422);
        }
        const base = {
          conversation_id: body.conversation_id ?? uuid(),
          message_id: uuid(),
          lang: body.lang,
          tools_used: [] as string[],
          fallback: null,
          session_reset: false,
          timings: { backend_ms: 5, tool_ms: 1, llm_ms: 0, llm_calls: 0 },
          usage: {
            requests_today: 0,
            request_limit: 50,
            tokens_today: 0,
            token_limit: 200000,
          },
          disclaimer: AI_DISCLAIMER,
        };
        const intent = routeIntent(text, { withPeople: true });
        if (intent?.type === 'addCash') {
          const fields: MayaProposalFields = {
            amount_paise: intent.amountPaise,
            direction: intent.direction,
            purpose: intent.purpose ?? null,
            date: db.now().toISOString().slice(0, 10),
            app: 'cash',
            ...personHint(intent.person),
          };
          const p = propose('create_cash_transaction', fields);
          return {
            ...base,
            reply: 'Please check the card below and tap Yes if it is right.',
            citations: [],
            proposals: [p],
            navigate: null,
            tools_used: ['propose_cash_transaction'],
          };
        }
        return null;
      });
      if (local) {
        return local;
      }
      // questions: the demo "Ask" engine (also keeps the short, deletable history)
      const r = await getApi().askAi(body.text.trim(), body.conversation_id);
      return {
        conversation_id: r.conversation_id,
        message_id: r.message_id,
        lang: body.lang,
        reply: r.answer,
        citations: r.citations,
        proposals: [],
        navigate: null,
        tools_used: r.tools_used,
        fallback: null,
        session_reset: false,
        timings: { backend_ms: 5, tool_ms: 1, llm_ms: 0, llm_calls: 0 },
        usage: {
          requests_today: 0,
          request_limit: 50,
          tokens_today: 0,
          token_limit: 200000,
        },
        disclaimer: AI_DISCLAIMER,
      };
    },

    mayaPropose: body =>
      respond(() => {
        const a = body.args as Record<string, unknown>;
        const rupees = Number(a.amount_rupees);
        if (body.kind === 'create_person') {
          return propose('create_person', personHint(String(a.name ?? '')));
        }
        if (!(rupees > 0)) {
          throw new ApiError(
            'validation_error',
            'Amount must be positive',
            422,
          );
        }
        if (body.kind === 'add_due') {
          return propose('add_due', {
            amount_paise: Math.round(rupees * 100),
            direction: a.direction as 'receivable' | 'payable',
            due_date: (a.due_date as string) ?? null,
            ...personHint(a.person_name as string),
          });
        }
        return propose('create_cash_transaction', {
          amount_paise: Math.round(rupees * 100),
          direction: a.direction as 'in' | 'out',
          purpose: (a.purpose as string) ?? null,
          date: (a.date as string) ?? db.now().toISOString().slice(0, 10),
          app: 'cash',
          ...personHint(a.person_name as string),
        });
      }),

    mayaConfirm: async (id, key, changes) => {
      const a = actions.get(id);
      if (!a) {
        throw new ApiError('not_found', 'Action not found', 404);
      }
      if (a.status === 'done') {
        if (a.key !== key) {
          throw new ApiError('conflict', 'This was already done', 409);
        }
        return view(a);
      }
      if (a.status !== 'proposed') {
        throw new ApiError('conflict', `This was ${a.status}`, 409);
      }
      if (db.now().getTime() > a.created + TTL_MS) {
        throw new ApiError('gone', 'This suggestion expired', 410);
      }
      const f: MayaProposalFields = { ...a.fields, ...(changes ?? {}) };
      if (changes?.person_name) {
        f.person_id = null;
      }
      const api = getApi();
      let result: MayaAction['result'] = null;
      if (a.kind === 'create_cash_transaction') {
        const tx = await api.createTransaction({
          amount_paise: f.amount_paise as number,
          direction: f.direction as 'in' | 'out',
          kind: f.person_name
            ? 'unclassified'
            : f.direction === 'in'
            ? 'income'
            : 'expense',
          occurred_at: new Date(`${f.date ?? ''}T06:30:00Z`).toISOString(),
          person_id: f.person_id ?? undefined,
          person_name: f.person_id ? undefined : f.person_name ?? undefined,
          note: f.purpose ?? null,
          app_source: 'cash',
          client_id: `maya:${a.id}`,
        });
        result = { transaction_id: tx.id, person_id: tx.person_id };
      } else if (a.kind === 'add_due') {
        let pid = f.person_id ?? null;
        if (!pid) {
          pid = (
            await api.createPerson({ display_name: String(f.person_name) })
          ).id;
        }
        const ob = await api.createObligation({
          person_id: pid,
          direction: f.direction as 'receivable' | 'payable',
          principal_paise: f.amount_paise as number,
          due_date: f.due_date ?? null,
        });
        result = { obligation_id: ob.id, person_id: pid };
      } else if (a.kind === 'create_person') {
        const p = await api.createPerson({
          display_name: String(f.person_name),
        });
        result = { person_id: p.id };
      }
      Object.assign(a, { status: 'done', result, key, fields: f });
      return view(a);
    },

    mayaCancel: id =>
      respond(() => {
        const a = actions.get(id);
        if (!a) {
          throw new ApiError('not_found', 'Action not found', 404);
        }
        if (a.status === 'proposed') {
          a.status = 'cancelled';
        }
        return view(a);
      }),
  };
}
