/** TEMPORARY: merges pass-2 area string files. Folded back into en/te/hi.ts at the end. */
import * as people from './people';
import * as plan from './plan';
import * as insights from './insights';
import * as settings from './settings';
import * as auth from './auth';
import * as groups from './groups';
import * as ai from './ai';
import * as review from './review';
import * as attachments from './attachments';
import * as importArea from './import';
import * as shared from './shared';

export const p2en = {
  ...people.en,
  ...plan.en,
  ...insights.en,
  ...settings.en,
  ...auth.en,
  ...groups.en,
  ...ai.en,
  ...review.en,
  ...attachments.en,
  ...importArea.en,
  ...shared.en,
};
export const p2te = {
  ...people.te,
  ...plan.te,
  ...insights.te,
  ...settings.te,
  ...auth.te,
  ...groups.te,
  ...ai.te,
  ...review.te,
  ...attachments.te,
  ...importArea.te,
  ...shared.te,
};
export const p2hi = {
  ...people.hi,
  ...plan.hi,
  ...insights.hi,
  ...settings.hi,
  ...auth.hi,
  ...groups.hi,
  ...ai.hi,
  ...review.hi,
  ...attachments.hi,
  ...importArea.hi,
  ...shared.hi,
};
