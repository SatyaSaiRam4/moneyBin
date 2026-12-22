/**
 * Feature string "parts": extra dictionaries merged ON TOP of the base en/te/hi tables
 * (src/i18n/index.ts). Add a part here; keys may also override base keys. Each part is its own file so
 * features can add strings without touching en.ts / te.ts / hi.ts. te / hi are typed against the part's
 * English keys, so tsc catches a missing translation; the parity tests check {placeholders}.
 */
import { capture2, type Capture2Key } from './capture2';
import { maya, type MayaKey } from './maya';
import { quickpay, type QuickPayKey } from './quickpay';
import {
  peopleEn,
  peopleHi,
  peopleTe,
  type PeopleKey,
} from './people';
import { mayaVoice, type MayaVoiceKey } from './maya-voice';
import { uiPeopleEn, uiPeopleHi, uiPeopleTe, type UiPeopleKey } from './ui-people';
import { uiReports, type ReportsKey } from './ui-reports';
import { uiShell, type UiShellKey } from './ui-shell';
import { uiV4Screens, type UiV4ScreensKey } from './ui-v4-screens';
import { uiV4, type UiV4Key } from './ui-v4';
import { uiV5Accounts, type UiV5AccountsKey } from './ui-v5-accounts';
import { uiV5People, type UiV5PeopleKey } from './ui-v5-people';
import { uiV5Ui, type UiV5UiKey } from './ui-v5-ui';
import { uiV6Capture, type UiV6CaptureKey } from './ui-v6-capture';
import { uiV6Coverage, type UiV6CoverageKey } from './ui-v6-coverage';
import { uiV6Flow, type UiV6FlowKey } from './ui-v6-flow';
import { uiV6Design, type UiV6DesignKey } from './ui-v6-design';
import { uiV6Screens, type UiV6ScreensKey } from './ui-v6-screens';
import { uiV6Notify, type UiV6NotifyKey } from './ui-v6-notify';
import { uiV6Detail, type UiV6DetailKey } from './ui-v6-detail';
import { uiV6Dues, type UiV6DuesKey } from './ui-v6-dues';
import { uiV6Polish, type UiV6PolishKey } from './ui-v6-polish';
<<<<<<< HEAD
import { uiV6Lock, type UiV6LockKey } from './ui-v6-lock';
=======
import { uiV6Similar, type UiV6SimilarKey } from './ui-v6-similar';
>>>>>>> worktree-agent-a39410711408eff9a

export type PartKey =
  | MayaKey
  | PeopleKey
  | UiShellKey
  | ReportsKey
  | UiPeopleKey
  | Capture2Key
  | MayaVoiceKey
  | UiV4ScreensKey
  | UiV4Key
  | QuickPayKey
  | UiV5AccountsKey
  | UiV5PeopleKey
  | UiV5UiKey
  | UiV6CaptureKey
  | UiV6CoverageKey
  | UiV6FlowKey
  | UiV6DesignKey
  | UiV6ScreensKey
  | UiV6NotifyKey
  | UiV6DetailKey
  | UiV6DuesKey
  | UiV6PolishKey
<<<<<<< HEAD
  | UiV6LockKey;
=======
  | UiV6SimilarKey;
>>>>>>> worktree-agent-a39410711408eff9a

const people = { en: peopleEn, te: peopleTe, hi: peopleHi };
const uiPeople = { en: uiPeopleEn, te: uiPeopleTe, hi: uiPeopleHi };

export interface Part<K extends string> {
  en: Record<K, string>;
  te: Record<K, string>;
  hi: Record<K, string>;
}

export const PARTS: {
  en: Record<string, string>;
  te: Record<string, string>;
  hi: Record<string, string>;
<<<<<<< HEAD
}[] = [maya, people, uiShell, uiReports, uiPeople, capture2, mayaVoice, uiV4Screens, uiV4, quickpay, uiV5Accounts, uiV5People, uiV5Ui, uiV6Capture, uiV6Coverage, uiV6Flow, uiV6Design, uiV6Screens, uiV6Notify, uiV6Detail, uiV6Dues, uiV6Polish, uiV6Lock];
=======
}[] = [maya, people, uiShell, uiReports, uiPeople, capture2, mayaVoice, uiV4Screens, uiV4, quickpay, uiV5Accounts, uiV5People, uiV5Ui, uiV6Capture, uiV6Coverage, uiV6Flow, uiV6Design, uiV6Screens, uiV6Notify, uiV6Detail, uiV6Dues, uiV6Polish, uiV6Similar];
>>>>>>> worktree-agent-a39410711408eff9a

/** Merged tables per language (used by the parity tests). */
export const PART_TABLES = {
  en: Object.assign({}, ...PARTS.map(p => p.en)) as Record<string, string>,
  te: Object.assign({}, ...PARTS.map(p => p.te)) as Record<string, string>,
  hi: Object.assign({}, ...PARTS.map(p => p.hi)) as Record<string, string>,
};
