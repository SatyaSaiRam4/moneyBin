import type { Api } from './Api';
import { HttpClient, type ClientDeps } from './client';
import { meResource } from './resources/me';
import { accountsResource, categoriesResource } from './resources/accounts';
import { transactionsResource } from './resources/transactions';
import { personsResource } from './resources/persons';
import { obligationsResource } from './resources/obligations';
import { importsResource } from './resources/imports';
import { importFilesResource } from './resources/importFiles';
import { insightsResource } from './resources/insights';
import { planningResource } from './resources/planning';
import { miscResource } from './resources/misc';
import { aiResource } from './resources/ai';
import { groupsResource } from './groups/realGroups';
import { planningPlusResource } from './resources/planningPlus';
import { accuracyResource } from './resources/accuracy';
import { attachmentsResource } from './resources/attachments';
import { captureResource } from './resources/capture';
import { banksResource } from './resources/banks';
import { devicesResource } from './resources/devices';
import { mayaResource } from './resources/maya';
import { quickpayResource } from './resources/quickpay';
import { peopleResource } from './resources/people';
import { reportsResource } from './resources/reports';

/** HTTP implementation of the Api interface against Backend/API_CONTRACT.md. */
export function createRealApi(deps: ClientDeps): Api {
  const http = new HttpClient(deps);
  return {
    mode: 'real',
    ...meResource(http),
    ...accountsResource(http),
    ...categoriesResource(http),
    ...transactionsResource(http),
    ...personsResource(http),
    ...obligationsResource(http),
    ...importsResource(http),
    ...importFilesResource(http),
    ...insightsResource(http),
    ...planningResource(http),
    ...miscResource(http),
    ...aiResource(http),
    groups: groupsResource(http),
    ...planningPlusResource(http),
    ...accuracyResource(http, deps.baseUrl),
    ...attachmentsResource(http, deps.baseUrl),
    ...captureResource(http),
    ...devicesResource(http),
    ...banksResource(http),
    ...mayaResource(http),
    ...quickpayResource(http),
    ...peopleResource(http),
    ...reportsResource(http),
  };
}
