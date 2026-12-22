import { createAccountPeopleClient, type AccountPeopleClient } from './account-people-client.ts'
import type { ApiClient } from './api-client.ts'
import { createProjectPeopleClient, type ProjectPeopleClient } from './project-people-client.ts'

/** Both people pages, as App hands them out; each page asks only for its own half. */
export interface PeopleClient extends ProjectPeopleClient, AccountPeopleClient {}

export const createPeopleClient = (api: ApiClient): PeopleClient => ({
  ...createProjectPeopleClient(api),
  ...createAccountPeopleClient(api),
})
