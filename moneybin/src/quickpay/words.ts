import type { StringKey } from '../i18n';

type T = (k: StringKey, vars?: Record<string, string | number>) => string;

/** The notification's words in the app language (native keeps {label} / {n} and fills them in). */
export function quickPayWords(t: T): Record<string, string> {
  return {
    paid: t('qp.n.paid'),
    got: t('qp.n.got'),
    ask_in: t('qp.n.askIn'),
    ask_out: t('qp.n.askOut'),
    ask_purpose: t('qp.n.askPurpose'),
    name_in: t('qp.n.nameIn', { name: '{name}', amount: '{amount}' }),
    name_out: t('qp.n.nameOut', { name: '{name}', amount: '{amount}' }),
    ask_person: t('qp.n.askPerson', { name: '{name}' }),
    add_note: t('qp.n.addNote'),
    note_hint: t('qp.n.askPurpose'),
    public: t('qp.n.public'),
    add_name: t('qp.n.addName'),
    contact: t('qp.n.contact'),
    maya: t('qp.n.maya'),
    hint: t('qp.n.hint'),
    noted: t('qp.n.noted', { label: '{label}' }),
    saved: t('qp.n.saved'),
    summary: t('qp.n.summary', { n: '{n}' }),
  };
}
