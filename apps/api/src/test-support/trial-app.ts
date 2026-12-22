// The application with one route that writes records, on a real scratch database: no such route
// exists yet (İş 5), and this one is registered as the first will be. Its writes and the changes of
// the people routes use one pool and one set of slots, as in the server (decision 0018).
import { createKysely, runInProjectScope, type ProjectWait } from '@qualitek/db/query'
import { Hono } from 'hono'
import type pg from 'pg'
import type { AuthEnv } from '../auth/routes.ts'
import { cookieSettings } from '../auth/session-token.ts'
import { createChangeSlots, type ChangeSlots } from '../projects/change-slots.ts'
import {
  projectRoute,
  replyOk,
  type RecordRouteSpec,
  type ScopeRunner,
} from '../projects/project-route.ts'
import type { DbHarness } from './db-harness.ts'
import { TEST_ORIGIN, call, testReader } from './fakes.ts'
import { peoplePackages } from './people-db.ts'
import type { TestUser } from './projects.ts'
import { SAMPLE_TYPE } from './sample-definition.ts'
import { trialRecords, type TrialRecords } from './trial-records.ts'

export interface TrialOptions {
  /** All project scopes run on it; the harness's own unless given. */
  readonly pool?: pg.Pool
  /** How a write waits for its turn; as decided unless given. */
  readonly wait?: Partial<ProjectWait>
  readonly changes?: ChangeSlots
  /** Awaited after the record is written, inside the transaction. */
  readonly whileOpen?: () => Promise<void>
}

export function trialApp(harness: DbHarness, options: TrialOptions = {}): Hono {
  const { pool = harness.pool, wait = {}, changes = createChangeSlots(), whileOpen } = options
  const kysely = createKysely(pool)
  const runScope: ScopeRunner = (request, fn) => runInProjectScope(kysely, request, fn, wait)
  const { app } = harness.app({ packages: peoplePackages(), projects: { runScope }, changes })
  /** Writes one record under the definition the gate read with the project locked. */
  const trial: RecordRouteSpec<TrialRecords, undefined, undefined, undefined, 'create'> = {
    method: 'post',
    path: '/test/records',
    mode: 'write',
    access: { kind: 'record', action: 'create', type: () => SAMPLE_TYPE },
    validate: () => ({ ok: true, value: undefined }),
    handler: async ({ records, grant, scope }) => {
      await records.insert(grant)
      await whileOpen?.()
      return replyOk({ roleKeys: scope.roleKeys }, 201)
    },
  }
  const extra = new Hono<AuthEnv>()
  const cookie = cookieSettings(TEST_ORIGIN)
  const deps = { sessions: harness.store, cookie, runScope, changes, reader: testReader() }
  projectRoute(extra, { ...deps, records: trialRecords }, trial)
  app.route('/', extra)
  return app
}

/** Sends one write. */
export const writeTo = (app: Hono, projectId: string, user: TestUser): Promise<Response> =>
  call(app, `/api/projects/${projectId}/test/records`, { body: {}, cookie: user.cookie })
