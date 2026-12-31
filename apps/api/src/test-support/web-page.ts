// The page's own clients (apps/web/src/api) on an app: what a signed-in browser would send, and only
// what its schemas can read back. Imported by path, for tests only, as revert.db.test.ts does with
// the database tests' lists: neither app depends on the other.
import type { Env, Hono } from 'hono'
import { createApiClient } from '../../../web/src/api/api-client.ts'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import {
  createInvitationsClient,
  type InvitationsClient,
} from '../../../web/src/api/invitations-client.ts'
import {
  createOperationsClient,
  type OperationsClient,
} from '../../../web/src/api/operations-client.ts'
import { createPeopleClient, type PeopleClient } from '../../../web/src/api/people-client.ts'
import { createRolesClient, type RolesClient } from '../../../web/src/api/roles-client.ts'
import { createViewsClient, type ViewsClient } from '../../../web/src/api/views-client.ts'
import { createRecordsClient, type RecordsClient } from '../../../web/src/api/records-client.ts'
import {
  createProjectsClient,
  type ProjectsClient,
  type ProjectView,
} from '../../../web/src/api/projects-client.ts'
import { call } from './fakes.ts'

type ProjectCalls = Pick<ProjectsClient, 'list' | 'deleteProject' | 'restoreProject'>

export interface Page
  extends
    PeopleClient,
    InvitationsClient,
    RolesClient,
    ViewsClient,
    RecordsClient,
    OperationsClient,
    ProjectCalls {
  readonly project: (projectId: string) => Promise<ApiResult<ProjectView>>
}

export function pageOf<E extends Env>(app: Hono<E>, cookie: string): Page {
  const fetchFn: typeof fetch = (path, init) =>
    call(app, path as string, {
      method: init?.method ?? 'GET',
      cookie,
      ...(init?.body === undefined ? {} : { body: init.body as string }),
    })
  const api = createApiClient({ fetchFn })
  const projects = createProjectsClient(api)
  return {
    list: () => projects.list(),
    deleteProject: (...args) => projects.deleteProject(...args),
    restoreProject: (...args) => projects.restoreProject(...args),
    ...createPeopleClient(api),
    ...createInvitationsClient(api),
    ...createRolesClient(api),
    ...createViewsClient(api),
    ...createRecordsClient(api),
    ...createOperationsClient(api),
    project: (projectId) => projects.get(projectId),
  }
}
